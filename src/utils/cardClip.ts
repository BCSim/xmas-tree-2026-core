// Plays the clip of the enlarged card, with its sound if it has any. One <video> is reused for every
// card, because a phone only lets an element play sound once a tap has set it up.
import { loadClip } from './photoVault';

export interface ClipState {
  /** Sound is coming out, so the background music should wait. */
  playing: boolean;
  /** The browser refused to start it, so the viewer has to press play. */
  blocked: boolean;
}

const video = document.createElement('video');
video.playsInline = true;
video.loop = true;
video.setAttribute('data-card-clip', '');
// Kept on the page, unseen: the picture is drawn onto the card instead
video.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
document.body.appendChild(video);

let state: ClipState = { playing: false, blocked: false };
const listeners = new Set<() => void>();

function setState(next: ClipState) {
  if (next.playing === state.playing && next.blocked === state.blocked) return;
  state = next;
  listeners.forEach((listener) => listener());
}

let started = false; // the still stays on the card until the clip first plays
video.addEventListener('playing', () => {
  started = true;
  // A silent clip (a GIF, say) leaves the music playing
  setState({ playing: !video.muted, blocked: false });
});
video.addEventListener('pause', () => setState({ ...state, playing: false }));

export const getClipState = () => state;

export function subscribeClip(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let current: string | null = null; // the card whose clip was asked for
let url: string | null = null;

/** Call from a tap when the state says blocked. */
export function resumeClip() {
  video.play().catch((err: unknown) => {
    if (err instanceof DOMException && err.name === 'NotAllowedError') {
      setState({ playing: false, blocked: true });
    }
  });
}

/** Starts the clip of this card, if it has one. Safe to call on every frame. */
export function showClip(name: string) {
  if (current === name) return;
  stopClip();
  current = name;
  loadClip(name).then(
    (clip) => {
      if (!clip || current !== name) return;
      url = URL.createObjectURL(clip.video);
      video.muted = !clip.sound; // muted video is always allowed to start
      video.src = url;
      resumeClip();
    },
    () => {} // the still picture stays
  );
}

/** Stops the clip; with a name, only if it is that card's. */
export function stopClip(name?: string) {
  if (current === null || (name !== undefined && name !== current)) return;
  current = null;
  started = false;
  if (url) {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
    url = null;
  }
  setState({ playing: false, blocked: false });
}

/** The video to draw on this card, once it has started. */
export function getClipFrame(name: string) {
  return current === name && started && video.readyState >= video.HAVE_CURRENT_DATA ? video : null;
}

// Set the element up during the first tap or key press, so it may play with sound later
function unlock() {
  if (current !== null) return;
  video.load();
  window.removeEventListener('pointerup', unlock, true);
  window.removeEventListener('keydown', unlock, true);
}
window.addEventListener('pointerup', unlock, true);
window.addEventListener('keydown', unlock, true);
