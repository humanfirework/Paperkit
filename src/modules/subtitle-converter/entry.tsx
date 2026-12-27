import { Captions } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import SubtitleConverterPage from './SubtitleConverterPage';

// src/modules/subtitle-converter/entry.tsx
// Task 5.4 — Subtitle format converter (SRT / ASS / VTT). Auto-discovered by
// the registry via import.meta.glob('../modules/*/entry.tsx').

export default defineModule({
  id: 'subtitle-converter',
  category: 'utility',
  title: '字幕转换',
  icon: Captions,
  formats: ['SRT', 'ASS', 'VTT'],
  description: 'SRT / ASS / VTT 字幕格式互转',
  metadata: { tags: ['字幕', 'srt', 'ass', 'vtt', 'subtitle', '字幕转换'] },
  render: () => <SubtitleConverterPage />,
});
