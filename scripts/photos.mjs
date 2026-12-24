// Builds the published photos from your originals.
//
//   npm run photos
//
//   originals/<name>.jpg|jpeg|png|webp
//     -> public/photos/thumb/<name>.jpg   400x400, the cards on the tree
//     -> public/photos/full/<name>.jpg    up to 1200x1200, the enlarged card
//
// Photos are never scaled up, and all metadata (including location) is dropped.
// Each entry in src/constants/milestones.ts refers to an output name, e.g. p00.jpg.
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

// Photos are cropped to a square around the centre. List exceptions here by
// original file name, with the side to keep: 'top', 'bottom', 'left' or 'right'.
const CROPS = {
  // 'p03.jpg': 'top',
};

const SIZES = { thumb: 400, full: 1200 };

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const inputDir = path.join(root, 'originals');
const outputDir = path.join(root, 'public', 'photos');

function fail(message) {
  console.error(message);
  process.exit(1);
}

const entries = await readdir(inputDir, { withFileTypes: true }).catch(() => []);
const files = entries.filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => e.name).sort();
const photos = files.filter((name) => /\.(jpe?g|png|webp)$/i.test(name));

for (const name of files) {
  if (!photos.includes(name)) console.warn(`Skipped ${name}: use JPG, PNG or WebP.`);
}
if (photos.length === 0) fail('No photos found in originals/. Nothing was changed.');

const outputNames = photos.map((name) => `${path.parse(name).name}.jpg`);
const clash = outputNames.find((name, i) => outputNames.indexOf(name) !== i);
if (clash) fail(`Two originals would both become ${clash}. Rename one of them.`);

for (const [name, side] of Object.entries(CROPS)) {
  if (!photos.includes(name)) fail(`CROPS lists ${name}, which is not in originals/.`);
  if (!['top', 'bottom', 'left', 'right'].includes(side)) fail(`CROPS: unknown side "${side}" for ${name}.`);
}

for (const dir of Object.keys(SIZES)) await mkdir(path.join(outputDir, dir), { recursive: true });

for (const [i, name] of photos.entries()) {
  const input = path.join(inputDir, name);
  const { width, height } = await sharp(input).metadata();
  for (const [dir, maxSize] of Object.entries(SIZES)) {
    const size = Math.min(maxSize, width, height);
    await sharp(input)
      .rotate() // apply the camera's orientation before cropping
      .resize(size, size, { fit: 'cover', position: CROPS[name] ?? 'centre' })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 82, mozjpeg: true })
      .toFile(path.join(outputDir, dir, outputNames[i]));
  }
}

console.log(`Built ${photos.length} photos into public/photos/thumb and public/photos/full.`);

// Outputs are never deleted here: on a computer without all the originals that would lose photos.
for (const dir of Object.keys(SIZES)) {
  const extra = (await readdir(path.join(outputDir, dir))).filter(
    (name) => name.endsWith('.jpg') && !outputNames.includes(name)
  );
  if (extra.length > 0) {
    console.warn(`No original for these in public/photos/${dir}, delete them if unwanted: ${extra.join(', ')}`);
  }
}
