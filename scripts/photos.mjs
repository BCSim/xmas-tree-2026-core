// Builds the published, encrypted photos from your originals.
//
//   npm run photos
//
//   originals/<name>.jpg|jpeg|png|webp   a photo
//   originals/<name>.mp4|mov|m4v|gif     a clip, played on the enlarged card (needs ffmpeg)
//   originals/<name>.mp3|m4a             the background music (one file, optional)
//     -> public/data/index.bin    every thumbnail (400x400), for the cards on the tree
//     -> public/data/<code>.bin   per card, the photo up to 1200x1200, and its clip if any;
//                                 and the music, as it is
//     -> src/constants/cards.json the number of cards (commit it together with public/data)
//
// One card per name, 1 to 50 of them, hung in file-name order.
//
// Captions are optional, in originals/captions.txt, one card per line:
//
//   file name | caption | date
//   holiday   | 第一次旅行 | 2024年12月
//   p03       |            | 2025
//
// A clip on its own shows its first frame on the tree. With a photo of the same name,
// the photo is shown and the clip plays when the card is enlarged.
//
// Everything is encrypted with the key in photo-key.local, which is made on the first
// run and never committed. Keep a copy of it. To show the photos and play the music,
// send people the site address followed by #key=<the text in that file>.
//
// Photos are never scaled up, and all metadata (including location) is dropped. File
// names are not published; captions are encrypted along with the photos.
import { execFile } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';

// Photos are cropped to a square around the centre. List exceptions here by
// original file name (photo or clip), with the side to keep: 'top', 'bottom', 'left' or 'right'.
const CROPS = {
  // 'p03.jpg': 'top',
};

const MAX_CARDS = 50;
const CAPTIONS_FILE = 'captions.txt';
const LONG_CAPTION = 24; // about what fits on one line, in Chinese characters
const SIZES = { thumb: 400, full: 1200 };
const CLIP_SIZE = 720;
const MAX_CLIP_SECONDS = 15;
const run = promisify(execFile);
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const inputDir = path.join(root, 'originals');
const outputDir = path.join(root, 'public', 'data');
const keyFile = path.join(root, 'photo-key.local');
const indexFile = path.join(outputDir, 'index.bin');
const countFile = path.join(root, 'src', 'constants', 'cards.json');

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
const cards = new Map(); // name without extension -> { photo, clip }
let musicFile = null;
for (const name of files) {
  if (name === CAPTIONS_FILE) continue;
  if (/\.(mp3|m4a)$/i.test(name)) {
    if (musicFile) fail(`${musicFile} and ${name} are both music. Keep one of them.`);
    musicFile = name;
    continue;
  }
  const kind = /\.(jpe?g|png|webp)$/i.test(name) ? 'photo' : /\.(mp4|mov|m4v|gif)$/i.test(name) ? 'clip' : null;
  if (!kind) {
    console.warn(`Skipped ${name}: use JPG, PNG, WebP, GIF, MP4, MOV, MP3 or M4A.`);
    continue;
  }
  const base = path.parse(name).name;
  const card = cards.get(base) ?? {};
  if (card[kind]) fail(`${card[kind]} and ${name} are both ${kind}s for ${base}. Keep one of them.`);
  cards.set(base, { ...card, [kind]: name });
}
if (cards.size === 0) fail('No photos found in originals/. Nothing was changed.');
if (cards.size > MAX_CARDS) {
  fail(`originals/ has ${cards.size} cards, and the tree takes ${MAX_CARDS}. Nothing was changed.`);
}

for (const [name, side] of Object.entries(CROPS)) {
  if (!files.includes(name)) fail(`CROPS lists ${name}, which is not in originals/.`);
  if (!['top', 'bottom', 'left', 'right'].includes(side)) fail(`CROPS: unknown side "${side}" for ${name}.`);
}

const clipCount = [...cards.values()].filter((card) => card.clip).length;
if (clipCount > 0) {
  await Promise.all([run('ffmpeg', ['-version']), run('ffprobe', ['-version'])]).catch(() =>
    fail('Clips need ffmpeg. Install it with "brew install ffmpeg" and run this again.')
  );
}

// ---- Captions --------------------------------------------------------------

const captions = new Map(); // name without extension -> { caption, date }
const nameOf = new Map([...cards.keys()].map((base) => [base.normalize('NFC'), base]));
const captionText = (await readIfPresent(path.join(inputDir, CAPTIONS_FILE)))?.toString('utf8') ?? '';
for (const [number, line] of captionText.replace(/^\uFEFF/, '').split(/\r?\n/).entries()) {
  if (!line.trim() || line.trim().startsWith('#')) continue;
  const where = `${CAPTIONS_FILE} line ${number + 1}`;
  const parts = line.split(/[|｜]/).map((part) => part.trim()); // either width of bar
  if (parts.length < 2 || parts.length > 3) fail(`${where}: write it as "file name | caption | date".`);
  const [name, caption, date = ''] = parts;
  const normal = name.normalize('NFC');
  const base = nameOf.get(normal) ?? nameOf.get(path.parse(normal).name);
  if (base === undefined) fail(`${where}: there is no photo called "${name}" in originals/.`);
  if (captions.has(base)) fail(`${where}: "${name}" is already listed.`);
  // Latin letters and digits take about half the width of a Chinese character
  const width = [...caption].reduce((sum, char) => sum + (char.codePointAt(0) < 0x2e80 ? 0.55 : 1), 0);
  if (width > LONG_CAPTION) console.warn(`${where}: the caption is long and may run off the card.`);
  captions.set(base, { caption, date });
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

// ---- Photos and clips ------------------------------------------------------

/** The first frame of a clip, as a PNG. */
async function firstFrame(input) {
  const args = ['-v', 'error', '-i', input, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', 'pipe:1'];
  const { stdout } = await run('ffmpeg', args, { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024 });
  return stdout;
}

async function shrink(source, crop, maxSize) {
  const { width, height } = await sharp(source).metadata();
  const size = Math.min(maxSize, width, height);
  return sharp(source)
    .rotate() // apply the camera's orientation before cropping
    .resize(size, size, { fit: 'cover', position: crop ?? 'centre' })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
}

async function warnAboutClip(name) {
  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=color_transfer:format=duration', '-of', 'json', path.join(inputDir, name),
  ]);
  const { streams, format } = JSON.parse(stdout);
  if (Number(format?.duration) > MAX_CLIP_SECONDS + 0.5) {
    console.warn(`${name} is longer than ${MAX_CLIP_SECONDS} s: only the first ${MAX_CLIP_SECONDS} are used.`);
  }
  if (['arib-std-b67', 'smpte2084'].includes(streams?.[0]?.color_transfer)) {
    console.warn(`${name} is an HDR video, so its colours may look washed out. Export it as SDR if they do.`);
  }
}

/** A square H.264 MP4 without metadata, which every current browser plays. */
async function convertClip(name, workDir) {
  const x = { left: '0', right: 'iw-ow' }[CROPS[name]] ?? '(iw-ow)/2';
  const y = { top: '0', bottom: 'ih-oh' }[CROPS[name]] ?? '(ih-oh)/2';
  const side = `'trunc(min(${CLIP_SIZE},iw)/2)*2'`; // H.264 needs even sizes
  const filter = `crop='min(iw,ih)':'min(iw,ih)':${x}:${y},scale=${side}:${side},format=yuv420p`;
  const output = path.join(workDir, `${path.parse(name).name}.mp4`);
  await run('ffmpeg', [
    '-v', 'error', '-y', '-i', path.join(inputDir, name), '-t', String(MAX_CLIP_SECONDS),
    '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn', // picture and sound only
    '-vf', filter, '-fpsmax', '30',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-profile:v', 'high',
    '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
    '-map_metadata', '-1', '-map_chapters', '-1',
    '-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact',
    '-movflags', '+faststart', output,
  ]);
  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', output,
  ]);
  return { video: await readFile(output), sound: stdout.trim() !== '' };
}

const listed = [];
const thumbs = [];
const outputs = new Map(); // file name in public/data -> encrypted bytes
let offset = 0;

/** Encrypts one file for public/data and returns its name there. */
function addFile(plain) {
  const file = `${createHmac('sha256', nameKey).update(plain).digest('hex').slice(0, 24)}.bin`;
  outputs.set(file, encrypt(plain));
  return file;
}

const workDir = await mkdtemp(path.join(os.tmpdir(), 'clips-'));
try {
  const inOrder = [...cards.keys()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  for (const [position, base] of inOrder.entries()) {
    const { photo, clip } = cards.get(base);
    const source = photo ? path.join(inputDir, photo) : await firstFrame(path.join(inputDir, clip));
    const crop = CROPS[photo ?? clip];
    const thumb = await shrink(source, crop, SIZES.thumb);
    // The page knows cards by position, so file names stay private
    const entry = { name: `p${String(position).padStart(2, '0')}.jpg`, thumb: [offset, thumb.length], full: addFile(await shrink(source, crop, SIZES.full)) };
    if (clip) {
      await warnAboutClip(clip);
      const { video, sound } = await convertClip(clip, workDir);
      if (video.length > 8 * 1024 * 1024) {
        console.warn(`${clip} is ${(video.length / 1024 / 1024).toFixed(1)} MB. It has to download fully before it plays.`);
      }
      entry.video = addFile(video);
      entry.sound = sound;
    }
    const { caption, date } = captions.get(base) ?? {};
    if (caption) entry.caption = caption;
    if (date) entry.date = date;
    listed.push(entry);
    thumbs.push(thumb);
    offset += thumb.length;
  }
} finally {
  await rm(workDir, { recursive: true, force: true });
}

let music; // stays undefined, and so out of the index, without a music file
if (musicFile) {
  const type = /\.m4a$/i.test(musicFile) ? 'audio/mp4' : 'audio/mpeg';
  music = { file: addFile(await readFile(path.join(inputDir, musicFile))), type };
}

// index.bin, before encryption: header length (4 bytes), JSON header, then the thumbnails.
const header = Buffer.from(JSON.stringify({ photos: listed, music }));
const headerLength = Buffer.alloc(4);
headerLength.writeUInt32LE(header.length);
const index = encrypt(Buffer.concat([headerLength, header, ...thumbs]));

// Everything is ready, so write it. The key goes first: without it the rest is useless.
if (!keyText) {
  await writeFile(keyFile, `${key.toString('base64url')}\n`, { flag: 'wx', mode: 0o600 });
  console.log('Made a new key in photo-key.local. Keep a copy: it is not in Git.');
}
await mkdir(outputDir, { recursive: true });
for (const [file, data] of outputs) await writeFile(path.join(outputDir, file), data);
await writeFile(indexFile, index);
await writeFile(countFile, `${JSON.stringify({ count: listed.length })}\n`);

const unused = (await readdir(outputDir)).filter(
  (file) => file.endsWith('.bin') && file !== 'index.bin' && !outputs.has(file)
);
for (const file of unused) await rm(path.join(outputDir, file));

console.log(`Encrypted ${cards.size} cards (${clipCount} with a clip, ${captions.size} with words) into public/data.`);
console.log(music ? `Background music: ${musicFile}.` : 'No background music: put an MP3 or M4A in originals/ to add it.');
console.log('Commit public/data and src/constants/cards.json together.');
if (unused.length > 0) console.log(`Removed ${unused.length} files that are no longer used.`);
console.log('To see them, open the site with #key=<the text in photo-key.local> at the end of the address.');

if (await stat(path.join(root, 'public', 'photos')).catch(() => null)) {
  console.warn('Warning: public/photos still exists and would be published unencrypted. Delete it.');
}
