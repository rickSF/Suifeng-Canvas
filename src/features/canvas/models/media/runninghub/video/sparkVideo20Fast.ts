import type { VideoModelDefinition } from '../../../types';

export const RUNNINGHUB_SPARK_VIDEO_20_FAST_MODEL_ID =
  'runninghub/rhart-video/sparkvideo-2.0-fast/multimodal-video';

const ASPECT_RATIOS = [
  '16:9', '9:16', '1:1', '4:3', '3:4',
] as const;

export const videoModel: VideoModelDefinition = {
  id: RUNNINGHUB_SPARK_VIDEO_20_FAST_MODEL_ID,
  mediaType: 'video',
  displayName: 'SparkVideo 2.0 Fast',
  providerId: 'runninghub',
  description: 'RunningHub · SparkVideo 2.0 Fast 多模态视频生成',
  eta: '3min',
  expectedDurationMs: 180000,
  defaultAspectRatio: '16:9',
  defaultResolution: '720p',
  aspectRatios: ASPECT_RATIOS.map((value) => ({ value, label: value })),
  resolutions: [
    { value: '720p', label: '720p' },
  ],
  pricing: {
    quote: () => ({ amount: 0.6, currency: 'CNY', metadata: { unit: 'second' } }),
  },
  resolveRequest: () => ({
    requestModel: RUNNINGHUB_SPARK_VIDEO_20_FAST_MODEL_ID,
    modeLabel: '多模态视频',
  }),
};
