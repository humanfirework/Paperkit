import { Film } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import VideoToGifPage from './VideoToGifPage';

// src/modules/video-to-gif/entry.tsx
// Stage 3 video → animated GIF / WebP converter. GIF uses a two-pass
// palettegen + paletteuse pipeline for higher quality; WebP uses a single
// libwebp pass with -loop 0 -lossless 0.

export default defineModule({
  id: 'video-to-gif',
  category: 'video',
  title: '视频转 GIF',
  icon: Film,
  formats: ['GIF', 'WebP'],
  description: '将视频片段转为动画 GIF 或 WebP，支持起止时间、宽度与帧率',
  metadata: { tags: ['视频', 'gif', '动图', 'webp', '转gif', 'video', 'animation'] },
  render: () => <VideoToGifPage />,
});
