import { FileAudio } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import VideoToAudioPage from './VideoToAudioPage';

// src/modules/video-to-audio/entry.tsx
// Stage 3 audio extractor: pulls the audio track out of a video into
// MP3 / AAC / FLAC / WAV via `invoke_ffmpeg`.

export default defineModule({
  id: 'video-to-audio',
  category: 'video',
  title: '视频提取音频',
  icon: FileAudio,
  formats: ['MP3', 'AAC', 'FLAC', 'WAV'],
  description: '从视频中提取音轨，输出 MP3 / AAC / FLAC / WAV',
  metadata: { tags: ['视频', '提取', '音频', '音轨', 'mp3', 'aac', 'flac', 'wav', 'extract', 'audio', 'video'] },
  render: () => <VideoToAudioPage />,
});
