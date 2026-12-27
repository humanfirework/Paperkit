// src/lib/assetUrl.ts
// Helpers for turning absolute filesystem paths into URLs the webview can
// render inside <img> / <audio> / <video> (Tauri's `asset:` protocol), plus
// extension-based preview-kind detection shared by FileList and MediaPreview.

import { convertFileSrc } from '@tauri-apps/api/core';
import { isTauriRuntime } from './dialog';

export type PreviewKind = 'image' | 'audio' | 'video';

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|bmp|gif|ico|tiff?|avif)$/i;
const AUDIO_EXT_RE = /\.(mp3|flac|wav|aac|ogg|opus|m4a|wma|aiff?)$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mkv|mov|avi|m4v|flv|wmv|ts|mpe?g)$/i;

/** Classify a path (or bare file name) for in-app preview. */
export function previewKindOf(path: string | null | undefined): PreviewKind | null {
  if (!path) return null;
  // Data URLs / blob URLs are browser-only and already previewable.
  if (IMAGE_EXT_RE.test(path)) return 'image';
  if (AUDIO_EXT_RE.test(path)) return 'audio';
  if (VIDEO_EXT_RE.test(path)) return 'video';
  return null;
}

/**
 * Convert an absolute path into a Tauri asset URL.
 * Returns null outside the Tauri runtime (browser preview) or for empty input,
 * so callers never put a bogus `src` on a media element.
 */
export function fileAssetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (!isTauriRuntime()) return null;
  try {
    return convertFileSrc(path);
  } catch {
    return null;
  }
}

/** Basename of a Windows / POSIX path. */
export const baseName = (p: string): string => p.split(/[/\\]/).pop() ?? p;