import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { loadMusic } from '../utils/photoVault';

/** `hold` pauses the music, for a clip with its own sound, and resumes it afterwards. */
export function useBackgroundMusic(mainRef: RefObject<HTMLElement | null>, hold = false) {
  const audioRef = useRef<HTMLAudioElement | null>(null); // null until the music is unlocked
  const [available, setAvailable] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const hasUnlockedAudioRef = useRef(false);
  const userPausedRef = useRef(false);
  const holdRef = useRef(hold);
  const heldRef = useRef(false); // true if the hold is what paused the music

  useEffect(() => {
    const audio = new Audio();
    audio.loop = true;
    audio.volume = 0.35;
    let url: string | null = null;
    let cancelled = false;

    const onPlay = () => {
      setMusicPlaying(true);
      setAutoplayBlocked(false);
      hasUnlockedAudioRef.current = true;
    };
    const onPause = () => setMusicPlaying(false);

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);

    // The music is encrypted like the photos, so without the key the page stays silent
    loadMusic().then(
      (blob) => {
        if (!blob || cancelled) return;
        url = URL.createObjectURL(blob);
        audio.src = url;
        audioRef.current = audio;
        setAvailable(true);
        if (holdRef.current) {
          heldRef.current = true; // a clip is playing: start once it stops
        } else {
          void audio.play().catch(() => {
            setMusicPlaying(false);
            setAutoplayBlocked(true);
          });
        }
      },
      () => {}
    );

    return () => {
      cancelled = true;
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.pause();
      audio.removeAttribute('src');
      audioRef.current = null;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  useEffect(() => {
    if (!autoplayBlocked || userPausedRef.current || hasUnlockedAudioRef.current) return;
    const mainEl = mainRef.current;
    if (!mainEl) return;

    const handleMainInteraction = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-camera-pip]')) return;

      const audio = audioRef.current;
      if (!audio || userPausedRef.current || holdRef.current) return;

      void audio
        .play()
        .then(() => {
          hasUnlockedAudioRef.current = true;
          setAutoplayBlocked(false);
        })
        .catch(() => {
          // Keep listening on <main>
        });
    };

    mainEl.addEventListener('pointerdown', handleMainInteraction, { passive: true });
    return () => {
      mainEl.removeEventListener('pointerdown', handleMainInteraction);
    };
  }, [autoplayBlocked, mainRef]);

  useEffect(() => {
    holdRef.current = hold;
    const audio = audioRef.current;
    if (!audio) return;
    if (hold) {
      if (audio.paused) return;
      heldRef.current = true;
      audio.pause();
    } else if (heldRef.current) {
      heldRef.current = false;
      if (!userPausedRef.current) void audio.play().catch(() => setAutoplayBlocked(true));
    }
  }, [hold]);

  const tryUnlockOnGesture = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !audio.paused || hasUnlockedAudioRef.current || userPausedRef.current || holdRef.current) return;
    void audio
      .play()
      .then(() => {
        hasUnlockedAudioRef.current = true;
        setAutoplayBlocked(false);
      })
      .catch(() => {
        // Browser may still require a direct click
      });
  }, []);

  const handleToggleMusic = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!audio.paused) {
      userPausedRef.current = true;
      audio.pause();
      setMusicPlaying(false);
    } else {
      userPausedRef.current = false;
      hasUnlockedAudioRef.current = true;
      setAutoplayBlocked(false);
      try {
        await audio.play();
      } catch {
        setMusicPlaying(false);
        setAutoplayBlocked(true);
      }
    }
  }, []);

  return { available, musicPlaying, autoplayBlocked, tryUnlockOnGesture, handleToggleMusic };
}