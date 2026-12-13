import { useCallback, useEffect, useRef, useState } from 'react';
import { cozyAudioEngine } from '../audio/cozyAudioEngine';
import {
  getCachedTrackStream,
  prefetchTrackStream,
  resolveFullTrackStream,
} from '../services/nimbusMusicClient';
import {
  playTrackViaSpotifyConnect,
  pauseSpotifyConnect,
  seekSpotifyConnect,
  setSpotifyConnectVolume,
  subscribeSpotifyConnect,
  toggleSpotifyConnectPlayback,
} from '../services/spotifyConnectPlayer';
import type { SpotifyTrack } from '../types/nimbus';

interface YTPlayerInstance {
  loadVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  setPlaybackRate?: (suggestedRate: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}

interface YTWindow extends Window {
  YT?: {
    Player: new (
      elementId: string,
      options: {
        width: number;
        height: number;
        playerVars?: Record<string, unknown>;
        events?: {
          onReady?: () => void;
          onStateChange?: (e: { data: number }) => void;
          onError?: () => void;
        };
      },
    ) => YTPlayerInstance;
  };
  onYouTubeIframeAPIReady?: () => void;
}

export type PlaybackSourceMode = 'full' | 'preview' | 'cozy';
export type StreamProvider =
  | 'youtube'
  | 'jiosaavn'
  | 'audius'
  | 'itunes'
  | 'spotify-preview'
  | 'spotify-connect'
  | 'synth'
  | 'audio';

type AudioBackendKind = 'youtube' | 'audio' | 'cozy' | 'spotify';

function detectProviderFromUrl(
  url: string | null | undefined,
  fallback: StreamProvider,
): StreamProvider {
  if (!url) return fallback;
  const lower = url.toLowerCase();
  if (lower.includes('saavn')) return 'jiosaavn';
  if (lower.includes('audius')) return 'audius';
  if (lower.includes('mzstatic.com') || lower.includes('apple.com')) return 'itunes';
  if (lower.includes('scdn.co') || lower.includes('spotifycdn')) {
    return 'spotify-preview';
  }
  return fallback;
}

export function useFullTrackPlayer(onTrackEnded: () => void) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [progressMs, setProgressMs] = useState(0);
  const [durationMs, setDurationMs] = useState(180000);
  const [volume, setVolumeState] = useState(0.75);
  const [playbackRate, setPlaybackRateState] = useState(1);
  const [sourceMode, setSourceMode] = useState<PlaybackSourceMode>('cozy');
  const [streamProvider, setStreamProvider] = useState<StreamProvider>('synth');

  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const ytInitPromiseRef = useRef<Promise<YTPlayerInstance | null> | null>(null);
  const pendingVideoQueueRef = useRef<string[]>([]);
  const fallbackStreamRef = useRef<string | null>(null);
  const fallbackPreviewRef = useRef<string | null>(null);
  const fallbackDurationRef = useRef(180000);
  const htmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const preloadedAudioRef = useRef<{ url: string; audio: HTMLAudioElement } | null>(
    null,
  );
  const audioBackendRef = useRef<AudioBackendKind>('cozy');
  const activeModeRef = useRef<PlaybackSourceMode>('cozy');
  const isPlayingRef = useRef(false);
  const volumeRef = useRef(0.75);
  const playbackRateRef = useRef(1);
  const playAttemptIdRef = useRef(0);
  const spotifyAdPausedRef = useRef(false);

  const onEndedRef = useRef(onTrackEnded);
  onEndedRef.current = onTrackEnded;

  const stopHtmlAudio = useCallback(() => {
    if (htmlAudioRef.current) {
      htmlAudioRef.current.onended = null;
      htmlAudioRef.current.onerror = null;
      htmlAudioRef.current.onloadedmetadata = null;
      htmlAudioRef.current.pause();
      htmlAudioRef.current.src = '';
      htmlAudioRef.current = null;
    }
  }, []);

  const stopYouTubeIfActive = useCallback(() => {
    if (
      audioBackendRef.current === 'youtube' &&
      ytPlayerRef.current &&
      ytReadyRef.current
    ) {
      try {
        ytPlayerRef.current.stopVideo();
      } catch {
        // Ignore stop errors
      }
    }
  }, []);

  const activateCozyFallback = useCallback(
    (fallbackDurationMs = 180000) => {
      stopHtmlAudio();
      stopYouTubeIfActive();
      audioBackendRef.current = 'cozy';
      activeModeRef.current = 'cozy';
      setSourceMode('cozy');
      setStreamProvider('synth');
      setDurationMs(fallbackDurationMs);
      cozyAudioEngine.startCozyLoop(Math.max(0.12, volumeRef.current * 0.45));
      isPlayingRef.current = true;
      setIsPlaying(true);
    },
    [stopHtmlAudio, stopYouTubeIfActive],
  );

  const playHtmlAudioUrl = useCallback(
    async (
      url: string | null | undefined,
      mode: 'full' | 'preview',
      fallbackDurationMs: number,
    ): Promise<boolean> => {
      if (!url) return false;
      try {
        cozyAudioEngine.stopCozyLoop();
        stopHtmlAudio();
        stopYouTubeIfActive();

        let audio: HTMLAudioElement;
        if (preloadedAudioRef.current?.url === url) {
          audio = preloadedAudioRef.current.audio;
          preloadedAudioRef.current = null;
        } else {
          audio = new Audio(url);
        }

        audio.volume = volumeRef.current;
        audio.playbackRate = playbackRateRef.current;
        audio.onloadedmetadata = () => {
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            setDurationMs(audio.duration * 1000);
          }
        };
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDurationMs(audio.duration * 1000);
        }
        audio.onended = () => {
          onEndedRef.current();
        };
        htmlAudioRef.current = audio;
        await audio.play();
        audioBackendRef.current = 'audio';
        activeModeRef.current = mode;
        setSourceMode(mode);
        setStreamProvider(
          detectProviderFromUrl(url, mode === 'preview' ? 'itunes' : 'audio'),
        );
        isPlayingRef.current = true;
        setIsPlaying(true);
        return true;
      } catch {
        stopHtmlAudio();
        return false;
      }
    },
    [stopHtmlAudio, stopYouTubeIfActive],
  );

  const activateBestFallback = useCallback(
    async (
      streamUrl: string | null | undefined,
      previewUrl: string | null | undefined,
      fallbackDurationMs: number,
    ) => {
      if (streamUrl) {
        const ok = await playHtmlAudioUrl(streamUrl, 'full', fallbackDurationMs);
        if (ok) return;
      }
      if (previewUrl) {
        const ok = await playHtmlAudioUrl(previewUrl, 'preview', fallbackDurationMs);
        if (ok) return;
      }
      activateCozyFallback(fallbackDurationMs);
    },
    [activateCozyFallback, playHtmlAudioUrl],
  );

  const ensureYouTubePlayer = useCallback((): Promise<YTPlayerInstance | null> => {
    if (ytPlayerRef.current && ytReadyRef.current) {
      return Promise.resolve(ytPlayerRef.current);
    }
    if (ytInitPromiseRef.current) {
      return ytInitPromiseRef.current;
    }

    const initPromise = new Promise<YTPlayerInstance | null>((resolve) => {
      const win = window as YTWindow;

      const createPlayer = () => {
        if (!win.YT?.Player) {
          resolve(null);
          return;
        }
        if (ytPlayerRef.current) {
          resolve(ytPlayerRef.current);
          return;
        }

        const hostId = 'nimbus-yt-audio-host';
        if (!document.getElementById(hostId)) {
          const div = document.createElement('div');
          div.id = hostId;
          div.style.position = 'fixed';
          div.style.width = '1px';
          div.style.height = '1px';
          div.style.opacity = '0.001';
          div.style.pointerEvents = 'none';
          div.style.bottom = '0';
          div.style.left = '0';
          document.body.appendChild(div);
        }

        const player = new win.YT.Player(hostId, {
          width: 1,
          height: 1,
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            modestbranding: 1,
            playsinline: 1,
          },
          events: {
            onReady: () => {
              ytReadyRef.current = true;
              player.setVolume(Math.round(volumeRef.current * 100));
              player.setPlaybackRate?.(playbackRateRef.current);
              resolve(player);
            },
            onStateChange: (ev) => {
              if (audioBackendRef.current !== 'youtube') return;
              // 1 = PLAYING, 2 = PAUSED, 0 = ENDED
              if (ev.data === 1) {
                isPlayingRef.current = true;
                setIsPlaying(true);
                const dur = player.getDuration();
                if (Number.isFinite(dur) && dur > 0) {
                  setDurationMs(dur * 1000);
                }
              } else if (ev.data === 2) {
                isPlayingRef.current = false;
                setIsPlaying(false);
              } else if (ev.data === 0) {
                onEndedRef.current();
              }
            },
            onError: () => {
              if (audioBackendRef.current !== 'youtube') return;
              const nextVid = pendingVideoQueueRef.current.shift();
              if (nextVid) {
                player.loadVideoById(nextVid);
              } else {
                void activateBestFallback(
                  fallbackStreamRef.current,
                  fallbackPreviewRef.current,
                  fallbackDurationRef.current,
                );
              }
            },
          },
        });
        ytPlayerRef.current = player;
      };

      if (win.YT?.Player) {
        createPlayer();
      } else {
        const prevReady = win.onYouTubeIframeAPIReady;
        win.onYouTubeIframeAPIReady = () => {
          prevReady?.();
          createPlayer();
        };
        if (!document.getElementById('nimbus-yt-iframe-api')) {
          const script = document.createElement('script');
          script.id = 'nimbus-yt-iframe-api';
          script.src = 'https://www.youtube.com/iframe_api';
          script.async = true;
          script.onerror = () => resolve(null);
          document.body.appendChild(script);
        }
        window.setTimeout(() => {
          if (!ytReadyRef.current) resolve(null);
        }, 4500);
      }
    }).finally(() => {
      if (!ytReadyRef.current) {
        ytInitPromiseRef.current = null;
      }
    });

    ytInitPromiseRef.current = initPromise;
    return initPromise;
  }, [activateBestFallback]);

  // Pre-resolve upcoming queued tracks + warm HTMLAudio for zero-gap next playback
  const prefetchTracks = useCallback((upcoming: SpotifyTrack[]) => {
    const candidates = upcoming.filter((t) => !t.isLocalFallback).slice(0, 2);
    if (candidates.length === 0) return;

    candidates.forEach((track, idx) => {
      void prefetchTrackStream(track).then((resolved) => {
        if (idx !== 0) return;
        const targetUrl =
          track.streamUrl || resolved?.streamUrl || track.previewUrl || resolved?.previewUrl;
        if (targetUrl && preloadedAudioRef.current?.url !== targetUrl) {
          const audio = new Audio();
          audio.preload = 'auto';
          audio.src = targetUrl;
          audio.load();
          preloadedAudioRef.current = { url: targetUrl, audio };
        }
      });

      if (idx === 0) {
        const directUrl =
          track.streamUrl ||
          getCachedTrackStream(track.name, track.artists[0] || '', track.durationMs)?.streamUrl ||
          track.previewUrl;
        if (directUrl && preloadedAudioRef.current?.url !== directUrl) {
          const audio = new Audio();
          audio.preload = 'auto';
          audio.src = directUrl;
          audio.load();
          preloadedAudioRef.current = { url: directUrl, audio };
        }
      }
    });
  }, []);

  // Spotify Connect state sync (only applies while the Spotify backend is active)
  useEffect(() => {
    const unsubscribe = subscribeSpotifyConnect((state) => {
      if (audioBackendRef.current !== 'spotify') return;
      if (state.ended) {
        isPlayingRef.current = false;
        setIsPlaying(false);
        onEndedRef.current();
        return;
      }
      isPlayingRef.current = state.isPlaying;
      setIsPlaying(state.isPlaying);
      setProgressMs(state.positionMs);
      if (state.durationMs > 0) setDurationMs(state.durationMs);
    });
    return unsubscribe;
  }, []);

  // Poll progress cleanly for all playback modes
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!isPlayingRef.current) return;
      const backend = audioBackendRef.current;

      if (backend === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
        const cur = ytPlayerRef.current.getCurrentTime();
        const dur = ytPlayerRef.current.getDuration();
        if (Number.isFinite(cur) && cur >= 0) {
          setProgressMs(cur * 1000);
        }
        if (Number.isFinite(dur) && dur > 0) {
          setDurationMs(dur * 1000);
        }
      } else if (backend === 'audio' && htmlAudioRef.current) {
        setProgressMs(htmlAudioRef.current.currentTime * 1000);
      } else if (backend === 'cozy') {
        setProgressMs((prev) => {
          const next = prev + 350 * playbackRateRef.current;
          if (next >= durationMs) {
            onEndedRef.current();
            return 0;
          }
          return next;
        });
      }
    }, 350);

    return () => window.clearInterval(timer);
  }, [durationMs]);

  const playTrack = useCallback(
    async (track: SpotifyTrack) => {
      const attemptId = ++playAttemptIdRef.current;
      const fallbackDur = track.durationMs || 180000;
      fallbackDurationRef.current = fallbackDur;
      pendingVideoQueueRef.current = [];
      setProgressMs(0);
      setDurationMs(fallbackDur);
      cozyAudioEngine.stopCozyLoop();

      if (track.isLocalFallback) {
        activateCozyFallback(fallbackDur);
        return;
      }

      // Spotify backend first: when the user is connected (Premium), play the
      // full song through Spotify Connect so it streams from Spotify with no
      // ads and the listen records on their own Spotify account.
      try {
        const viaSpotify = await playTrackViaSpotifyConnect(track);
        if (attemptId !== playAttemptIdRef.current) return;
        if (viaSpotify) {
          stopHtmlAudio();
          stopYouTubeIfActive();
          audioBackendRef.current = 'spotify';
          activeModeRef.current = 'full';
          setSourceMode('full');
          setStreamProvider('spotify-connect');
          isPlayingRef.current = true;
          setIsPlaying(true);
          return;
        }
      } catch {
        // Fall through to regular stream resolution
      }

      // Warm YouTube IFrame API quietly in background so future YouTube transitions are instant
      if (!ytReadyRef.current) {
        void ensureYouTubePlayer();
      }

      const cached = getCachedTrackStream(track.name, track.artists[0] || '', track.durationMs);
      let videoIds: string[] = track.youtubeVideoId
        ? [track.youtubeVideoId]
        : cached?.videoIds ?? [];
      let resolvedStream: string | null =
        track.streamUrl ?? cached?.streamUrl ?? null;
      let resolvedPreview: string | null =
        track.previewUrl ?? cached?.previewUrl ?? null;

      if (resolvedStream) {
        fallbackStreamRef.current = resolvedStream;
        fallbackPreviewRef.current = resolvedPreview;
        const ok = await playHtmlAudioUrl(resolvedStream, 'full', fallbackDur);
        if (attemptId !== playAttemptIdRef.current) return;
        if (ok) return;
        resolvedStream = null;
      }

      // Always try to resolve a direct ad-free audio stream (Audius /
      // JioSaavn / preview files) before falling back to YouTube, so no
      // listener — Premium or free — ever hears an ad.
      if (!resolvedStream) {
        try {
          const data = await resolveFullTrackStream(
            track.name,
            track.artists[0] || '',
            track.durationMs,
          );
          if (data.videoIds.length > 0) videoIds = data.videoIds;
          if (!resolvedStream && data.streamUrl) {
            resolvedStream = data.streamUrl;
          }
          if (!resolvedPreview && data.previewUrl) {
            resolvedPreview = data.previewUrl;
          }
        } catch {
          // Fall through to audio stream, preview, or cozy loop
        }
      }

      if (attemptId !== playAttemptIdRef.current) return;

      fallbackStreamRef.current = resolvedStream;
      fallbackPreviewRef.current = resolvedPreview;

      if (resolvedStream) {
        const ok = await playHtmlAudioUrl(resolvedStream, 'full', fallbackDur);
        if (attemptId !== playAttemptIdRef.current) return;
        if (ok) return;
        fallbackStreamRef.current = null;
      }

      if (videoIds.length > 0) {
        let player = await ensureYouTubePlayer();
        if (attemptId !== playAttemptIdRef.current) return;
        if (!player) {
          // YouTube IFrame API can be slow on first load; one retry before
          // ever falling back to the 30s preview clip.
          await new Promise((r) => window.setTimeout(r, 900));
          if (attemptId !== playAttemptIdRef.current) return;
          player = await ensureYouTubePlayer();
          if (attemptId !== playAttemptIdRef.current) return;
        }

        if (player) {
          stopHtmlAudio();
          audioBackendRef.current = 'youtube';
          activeModeRef.current = 'full';
          setSourceMode('full');
          setStreamProvider('youtube');
          pendingVideoQueueRef.current = videoIds.slice(1);
          player.setVolume(Math.round(volumeRef.current * 100));
          player.setPlaybackRate?.(playbackRateRef.current);
          player.unMute();
          player.loadVideoById(videoIds[0]);
          isPlayingRef.current = true;
          setIsPlaying(true);
          return;
        }
      }

      await activateBestFallback(null, resolvedPreview, fallbackDur);
    },
    [
      stopHtmlAudio,
      activateCozyFallback,
      playHtmlAudioUrl,
      ensureYouTubePlayer,
      activateBestFallback,
    ],
  );

  const togglePlay = useCallback(async () => {
    const backend = audioBackendRef.current;
    if (backend === 'spotify') {
      void toggleSpotifyConnectPlayback();
      return;
    }
    if (backend === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
      if (isPlayingRef.current) {
        ytPlayerRef.current.pauseVideo();
        isPlayingRef.current = false;
        setIsPlaying(false);
      } else {
        ytPlayerRef.current.playVideo();
        isPlayingRef.current = true;
        setIsPlaying(true);
      }
      return;
    }

    if (backend === 'audio' && htmlAudioRef.current) {
      if (isPlayingRef.current) {
        htmlAudioRef.current.pause();
        isPlayingRef.current = false;
        setIsPlaying(false);
      } else {
        await htmlAudioRef.current.play().catch(() => {});
        isPlayingRef.current = true;
        setIsPlaying(true);
      }
      return;
    }

    if (isPlayingRef.current) {
      cozyAudioEngine.stopCozyLoop();
      isPlayingRef.current = false;
      setIsPlaying(false);
    } else {
      cozyAudioEngine.startCozyLoop(Math.max(0.12, volumeRef.current * 0.45));
      isPlayingRef.current = true;
      setIsPlaying(true);
    }
  }, []);

  const seek = useCallback((ms: number) => {
    setProgressMs(ms);
    const backend = audioBackendRef.current;
    if (backend === 'spotify') {
      void seekSpotifyConnect(ms);
    } else if (backend === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
      ytPlayerRef.current.seekTo(ms / 1000, true);
    } else if (backend === 'audio' && htmlAudioRef.current) {
      htmlAudioRef.current.currentTime = ms / 1000;
    }
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    volumeRef.current = clamped;
    setVolumeState(clamped);

    if (audioBackendRef.current === 'spotify') {
      void setSpotifyConnectVolume(clamped);
    }
    if (ytPlayerRef.current && ytReadyRef.current) {
      ytPlayerRef.current.setVolume(Math.round(clamped * 100));
    }
    if (htmlAudioRef.current) {
      htmlAudioRef.current.volume = clamped;
    }
    if (audioBackendRef.current === 'cozy' && isPlayingRef.current) {
      cozyAudioEngine.setCozyLoopVolume(Math.max(0.05, clamped * 0.45));
    }
  }, []);

  const setMutedForAd = useCallback((muted: boolean) => {
    if (audioBackendRef.current === 'spotify') {
      // Spotify Connect streams carry no ads; just pause/resume as the bridge.
      if (muted && !spotifyAdPausedRef.current) {
        spotifyAdPausedRef.current = true;
        void pauseSpotifyConnect();
      } else if (!muted && spotifyAdPausedRef.current) {
        spotifyAdPausedRef.current = false;
        void toggleSpotifyConnectPlayback();
      }
      return;
    }
    if (ytPlayerRef.current && ytReadyRef.current) {
      if (muted) ytPlayerRef.current.mute();
      else ytPlayerRef.current.unMute();
    }
    if (htmlAudioRef.current) {
      htmlAudioRef.current.muted = muted;
    }
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    const clamped = Math.max(0.5, Math.min(2, rate));
    playbackRateRef.current = clamped;
    setPlaybackRateState(clamped);

    if (ytPlayerRef.current && ytReadyRef.current) {
      ytPlayerRef.current.setPlaybackRate?.(clamped);
    }
    if (htmlAudioRef.current) {
      htmlAudioRef.current.playbackRate = clamped;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopHtmlAudio();
      if (preloadedAudioRef.current) {
        preloadedAudioRef.current.audio.src = '';
        preloadedAudioRef.current = null;
      }
      cozyAudioEngine.stopCozyLoop();
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore destroy errors
        }
      }
    };
  }, [stopHtmlAudio]);

  return {
    isPlaying,
    progressMs,
    durationMs,
    volume,
    playbackRate,
    sourceMode,
    streamProvider,
    playTrack,
    prefetchTracks,
    togglePlay,
    seek,
    setVolume,
    setPlaybackRate,
    setMutedForAd,
  };
}
