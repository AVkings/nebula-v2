import type { LyricsResult } from '../types/nimbus';
import { parseSyncedLrc } from './lrc';
import { parseLyricsFile } from './lyricsFile';

/**
 * Builds the richest lyric timeline available for a track:
 * word-synced lyricsfile → enhanced LRC → standard line-synced LRC.
 */
export function parseLyricsResult(lyrics: LyricsResult | null | undefined): ReturnType<typeof parseLyricsFile> {
  if (!lyrics) return [];

  if (lyrics.lyricsfile) {
    const fromFile = parseLyricsFile(lyrics.lyricsfile);
    if (fromFile.length > 0) return fromFile;
  }
  if (lyrics.syncedLyrics) {
    return parseSyncedLrc(lyrics.syncedLyrics);
  }
  return [];
}
