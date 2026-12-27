import { FileAudio } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/audio-converter/entry.tsx
// Stage 3.7 — FFmpeg-based audio transcoding with optional loudnorm,
// fade in/out, and post-transcode metadata writing. Auto-discovered by the
// registry via import.meta.glob('../modules/*/entry.tsx').
// Page chunk is lazy-loaded via lazyModule() so it is code-split out of the
// initial bundle.

export default defineModule({
  id: 'audio-converter',
  category: 'audio',
  title: '音频转码',
  icon: FileAudio,
  formats: ['MP3', 'FLAC', 'WAV', 'AAC', 'OGG', 'OPUS', 'M4A'],
  description: 'FFmpeg 音频转码，支持码率 / 采样率 / 音量归一化 / 淡入淡出 / 元数据',
  metadata: { tags: ['音频', '音乐', '转码', 'mp3', 'flac', 'wav', 'aac', 'ogg', 'opus', 'm4a', 'audio', 'convert', 'ffmpeg'] },
  render: lazyModule(() => import('./AudioConverterPage')),
});
