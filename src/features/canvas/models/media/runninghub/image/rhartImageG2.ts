import type { ImageModelDefinition } from '../../../types';

export const RUNNINGHUB_RHART_IMAGE_G2_MODEL_ID = 'runninghub/rhart-image-g-2';

const ASPECT_RATIOS = [
  '1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9',
] as const;

export const imageModel: ImageModelDefinition = {
  id: RUNNINGHUB_RHART_IMAGE_G2_MODEL_ID,
  mediaType: 'image',
  displayName: 'RHArt Image G-2',
  providerId: 'runninghub',
  description: 'RunningHub · RHArt Image G-2 文生图 / 图生图',
  eta: '30s',
  expectedDurationMs: 30000,
  defaultAspectRatio: 'auto',
  defaultResolution: '1K',
  aspectRatios: ASPECT_RATIOS.map((value) => ({ value, label: value })),
  resolutions: [
    { value: '1K', label: '1K' },
    { value: '2K', label: '2K' },
    { value: '4K', label: '4K' },
  ],
  pricing: {
    quote: () => ({ amount: 0.1, currency: 'CNY' }),
  },
  resolveRequest: ({ referenceImageCount }) => ({
    requestModel: referenceImageCount > 0
      ? 'runninghub/rhart-image-g-2/image-to-image'
      : 'runninghub/rhart-image-g-2/text-to-image',
    modeLabel: referenceImageCount > 0 ? '图生图' : '文生图',
  }),
};
