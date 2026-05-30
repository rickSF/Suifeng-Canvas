import type { VideoModelDefinition } from '../../../types';

export const HUIQU_SEEDANCE_20_FAST_MODEL_ID = 'huiqu/doubao-seedance-2-0-fast-260128';

const ASPECT_RATIOS = [
  '1:1', '16:9', '9:16', '4:3', '3:4',
] as const;

export const videoModel: VideoModelDefinition = {
  id: HUIQU_SEEDANCE_20_FAST_MODEL_ID,
  mediaType: 'video',
  displayName: '豆包 Seedance 2.0 Fast',
  providerId: 'huiqu',
  description: '汇取云 · 豆包 Seedance 2.0 Fast 视频生成（10秒）',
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
    requestModel: 'doubao-seedance-2-0-fast-260128',
    modeLabel: '视频生成',
  }),
};
