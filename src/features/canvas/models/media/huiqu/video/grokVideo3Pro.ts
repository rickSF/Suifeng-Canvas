import type { VideoModelDefinition } from '../../../types';

export const HUIQU_GROK_VIDEO_3_PRO_MODEL_ID = 'huiqu/grok-video-3-pro-10s';

const ASPECT_RATIOS = [
  '1:1', '16:9', '9:16', '4:3', '3:4',
] as const;

export const videoModel: VideoModelDefinition = {
  id: HUIQU_GROK_VIDEO_3_PRO_MODEL_ID,
  mediaType: 'video',
  displayName: 'Grok Video 3 Pro',
  providerId: 'huiqu',
  description: '汇取云 · Grok Video 3 Pro 视频生成（10秒）',
  eta: '2min',
  expectedDurationMs: 120000,
  defaultAspectRatio: '16:9',
  defaultResolution: '720p',
  aspectRatios: ASPECT_RATIOS.map((value) => ({ value, label: value })),
  resolutions: [
    { value: '720p', label: '720p' },
    { value: '1080p', label: '1080p' },
  ],
  resolveRequest: () => ({
    requestModel: 'grok-video-3-pro-10s',
    modeLabel: '视频生成',
  }),
};
