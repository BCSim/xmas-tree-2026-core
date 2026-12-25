// Reads the encrypted photos and music made by scripts/photos.mjs. The key is the part of the
// address after "#key=", which the browser never sends to a server.
const DATA_URL = `${import.meta.env.BASE_URL}data/`;
const IV_LENGTH = 12;

interface PhotoEntry {
  name: string;
  thumb: [offset: number, length: number];
  full: string;
  video?: string;
  sound?: boolean;
  caption?: string;
  date?: string;
}

interface MusicEntry {
  file: string;
  type: string;
}

interface Vault {
  key: CryptoKey;
  music?: MusicEntry;
  photos: Map<string, PhotoEntry>;
  thumbs: Uint8Array<ArrayBuffer>;
}

function readKey() {
  const value = new URLSearchParams(window.location.hash.slice(1)).get('key');
  if (!value) throw new Error('No key in the address');
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function fetchDecrypted(file: string, key: CryptoKey): Promise<ArrayBuffer> {
  const response = await fetch(DATA_URL + file);
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  const data = await response.arrayBuffer();
  const iv = data.slice(0, IV_LENGTH);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data.slice(IV_LENGTH));
}

async function openVault(): Promise<Vault> {
  const key = await crypto.subtle.importKey('raw', readKey(), 'AES-GCM', false, ['decrypt']);
  const data = await fetchDecrypted('index.bin', key);
  const headerLength = new DataView(data).getUint32(0, true);
  const header = new TextDecoder().decode(new Uint8Array(data, 4, headerLength));
  const { photos, music } = JSON.parse(header) as { photos: PhotoEntry[]; music?: MusicEntry };
  return {
    key,
    music,
    photos: new Map(photos.map((photo) => [photo.name, photo])),
    thumbs: new Uint8Array(data, 4 + headerLength),
  };
}

let vault: Promise<Vault> | null = null;

/** Opened once and shared. A failure is not remembered, so a later call tries again. */
function getVault(): Promise<Vault> {
  vault ??= openVault().catch((err: unknown) => {
    vault = null;
    console.warn('照片无法解锁:', err);
    throw err;
  });
  return vault;
}

function toImage(jpeg: BlobPart): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([jpeg], { type: 'image/jpeg' }));
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Not a readable photo'));
    };
    img.src = url;
  });
}

async function findPhoto(name: string) {
  const opened = await getVault();
  const photo = opened.photos.get(name);
  if (!photo) throw new Error(`No photo called ${name}`);
  return { ...opened, photo };
}

export async function loadThumbnail(name: string) {
  const { thumbs, photo } = await findPhoto(name);
  const [offset, length] = photo.thumb;
  const image = await toImage(thumbs.subarray(offset, offset + length));
  return { image, hasClip: Boolean(photo.video), caption: photo.caption ?? '', dateLabel: photo.date ?? '' };
}

export async function loadFullPhoto(name: string): Promise<HTMLImageElement> {
  const { key, photo } = await findPhoto(name);
  return toImage(await fetchDecrypted(photo.full, key));
}

/** The card's clip as an MP4, or null if it has none. */
export async function loadClip(name: string) {
  const { key, photo } = await findPhoto(name);
  if (!photo.video) return null;
  const video = new Blob([await fetchDecrypted(photo.video, key)], { type: 'video/mp4' });
  return { video, sound: Boolean(photo.sound) };
}

/** The background music, or null if there is none. Rejects without the key. */
export async function loadMusic() {
  const { key, music } = await getVault();
  if (!music) return null;
  return new Blob([await fetchDecrypted(music.file, key)], { type: music.type });
}
