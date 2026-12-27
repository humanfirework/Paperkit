import { Image } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import VideoThumbnailerPage from './VideoThumbnailerPage';

// src/modules/video-thumbnailer/entry.tsx
// Task 5.3 — Video thumbnail generator (even / sprite modes). Auto-discovered
// by the registry via import.meta.glob('../modules/*/entry.tsx').

export default defineModule({
  id: 'video-thumbnailer',
  category: 'video',
  title: '视频缩略图',
  icon: Image,
  formats: ['MP4', 'WebM', 'MKV', 'MOV'],
  description: '从视频生成 N 张缩略图或精灵图',
  metadata: { tags: ['视频', '缩略图', '封面', '精灵图', '截图', 'thumbnail', 'sprite', 'poster', 'video'] },
  render: () => <VideoThumbnailerPage />,
});
