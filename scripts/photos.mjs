// Builds the published, encrypted photos from your originals.
//
//   npm run photos
//
//   originals/<name>.jpg|jpeg|png|webp
//     -> public/data/index.bin    every thumbnail (400x400), for the cards on the tree
//     -> public/data/<code>.bin   one per photo, up to 1200x1200, for the enlarged card
//
// Everything is encrypted with the key in photo-key.local, which is made on the first
// run and never committed. Keep a copy of it. To show the photos, send people the
// site address followed by #key=<the text in that file>.
//
// Photos are never scaled up, and all metadata (including location) is dropped.
// Each entry in src/constants/milestones.ts refers to an original by name, e.g. p00.jpg.
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

// Photos are cropped to a square around the centre. List exceptions here by
// original file name, with the side to keep: 'top', 'bottom', 'left' or 'right'.
const CROPS = {
  // 'p03.jpg': 'top',
};

const SIZES = { thumb: 400, full: 1200 };
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const inputDir = path.join(root, 'originals');
const outputDir = path.join(root, 'public', 'data');
const keyFile = path.join(root, 'photo-key.local');
const indexFile = path.join(outputDir, 'index.bin');

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** The file's contents, or null if there is no such file. */
const readIfPresent = (file) =>
  readFile(file).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });

// ---- Originals -------------------------------------------------------------

const entries = await readdir(inputDir, { withFileTypes: true }).catch(() => []);
const files = entries.filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => e.name).sort();
const photos = files.filter((name) => /\.(jpe?g|png|webp)$/i.test(name));

for (const name of files) {
  if (!photos.includes(name)) console.warn(`Skipped ${name}: use JPG, PNG or WebP.`);
}
if (photos.length === 0) fail('No photos found in originals/. Nothing was changed.');

const outputNames = photos.map((name) => `${path.parse(name).name}.jpg`);
const clash = outputNames.find((name, i) => outputNames.indexOf(name) !== i);
if (clash) fail(`Two originals would both be called ${clash}. Rename one of them.`);

for (const [name, side] of Object.entries(CROPS)) {
  if (!photos.includes(name)) fail(`CROPS lists ${name}, which is not in originals/.`);
  if (!['top', 'bottom', 'left', 'right'].includes(side)) fail(`CROPS: unknown side "${side}" for ${name}.`);
}

// ---- Key -------------------------------------------------------------------

const keyText = (await readIfPresent(keyFile))?.toString('utf8').trim();
const oldIndex = await readIfPresent(indexFile);
const wrongKey =
  'public/data was encrypted with a different key, so your shared link would stop working.\n' +
  'Put the original photo-key.local back, or delete public/data to start again with a new link.';

if (!keyText && oldIndex) fail(wrongKey);
const key = keyText ? Buffer.from(keyText, 'base64url') : randomBytes(32);
if (key.length !== 32) fail('photo-key.local does not hold a valid key. Nothing was changed.');

if (oldIndex) {
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, oldIndex.subarray(0, IV_LENGTH));
    decipher.setAuthTag(oldIndex.subarray(-TAG_LENGTH));
    decipher.update(oldIndex.subarray(IV_LENGTH, -TAG_LENGTH));
    decipher.final();
  } catch {
    fail(wrongKey);
  }
}

// The IV and file names come from the contents, so an unchanged photo gives an
// identical file and Git sees no change.
const ivKey = createHmac('sha256', key).update('iv').digest();
const nameKey = createHmac('sha256', key).update('name').digest();

/** IV, then the encrypted bytes, then the authentication tag, as the browser expects. */
function encrypt(plain) {
  const iv = createHmac('sha256', ivKey).update(plain).digest().subarray(0, IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  return Buffer.concat([iv, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
}

// ---- Photos ----------------------------------------------------------------

async function shrink(name, maxSize) {
  const input = path.join(inputDir, name);
  const { width, height } = await sharp(input).metadata();
  const size = Math.min(maxSize, width, height);
  return sharp(input)
    .rotate() // apply the camera's orientation before cropping
    .resize(size, size, { fit: 'cover', position: CROPS[name] ?? 'centre' })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
}

const listed = [];
const thumbs = [];
const fulls = new Map();
let offset = 0;

for (const [i, name] of photos.entries()) {
  const thumb = await shrink(name, SIZES.thumb);
  const full = await shrink(name, SIZES.full);
  const fullFile = `${createHmac('sha256', nameKey).update(full).digest('hex').slice(0, 24)}.bin`;
  fulls.set(fullFile, encrypt(full));
  listed.push({ name: outputNames[i], thumb: [offset, thumb.length], full: fullFile });
  thumbs.push(thumb);
  offset += thumb.length;
}

// index.bin, before encryption: header length (4 bytes), JSON header, then the thumbnails.
const header = Buffer.from(JSON.stringify({ photos: listed }));
const headerLength = Buffer.alloc(4);
headerLength.writeUInt32LE(header.length);
const index = encrypt(Buffer.concat([headerLength, header, ...thumbs]));

// Everything is ready, so write it. The key goes first: without it the rest is useless.
if (!keyText) {
  await writeFile(keyFile, `${key.toString('base64url')}\n`, { flag: 'wx', mode: 0o600 });
  console.log('Made a new key in photo-key.local. Keep a copy: it is not in Git.');
}
await mkdir(outputDir, { recursive: true });
for (const [file, data] of fulls) await writeFile(path.join(outputDir, file), data);
await writeFile(indexFile, index);

const unused = (await readdir(outputDir)).filter(
  (file) => file.endsWith('.bin') && file !== 'index.bin' && !fulls.has(file)
);
for (const file of unused) await rm(path.join(outputDir, file));

console.log(`Encrypted ${photos.length} photos into public/data.`);
if (unused.length > 0) console.log(`Removed ${unused.length} files that are no longer used.`);
console.log('To see them, open the site with #key=<the text in photo-key.local> at the end of the address.');

if (await stat(path.join(root, 'public', 'photos')).catch(() => null)) {
  console.warn('Warning: public/photos still exists and would be published unencrypted. Delete it.');
}
