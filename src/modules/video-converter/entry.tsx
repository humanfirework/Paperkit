import { Video } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import VideoConverterPage from './VideoConverterPage';

// src/modules/video-converter/entry.tsx
// Stage 3 video transcoder: presets (mobile / web / wechat / custom) +
// optional clip, driven by the `invoke_ffmpeg` command with frontend-built
// args.

export default defineModule({
  id: 'video-converter',
  category: 'video',
  title: '视频转码',
  icon: Video,
  formats: ['MP4', 'WebM', 'MKV', 'MOV', 'AVI'],
  description: '视频批量转码，预设移动端/网页/微信，支持自定义分辨率、码率、帧率与剪辑',
  metadata: { tags: ['视频', '转码', '压缩', 'mp4', 'webm', 'mkv', 'mov', 'avi', 'video', 'convert', 'ffmpeg'] },
  render: () => <VideoConverterPage />,
});
