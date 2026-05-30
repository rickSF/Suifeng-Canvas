import type { ImageModelDefinition } from '../../../types';

export const HUIQU_GPT_IMAGE_2_MODEL_ID = 'huiqu/gpt-image-2';

const ASPECT_RATIOS = [
  '1:1', '16:9', '9:16', '4:3', '3:4', '21:9',
] as const;

export const imageModel: ImageModelDefinition = {
  id: HUIQU_GPT_IMAGE_2_MODEL_ID,
  mediaType: 'image',
  displayName: 'GPT-Image 2',
  providerId: 'huiqu',
  description: '汇取云 · GPT-Image 2 图像生成',
  eta: '30s',
  expectedDurationMs: 30000,
  defaultAspectRatio: '1:1',
  defaultResolution: '1K',
  aspectRatios: ASPECT_RATIOS.map((value) => ({ value, label: value })),
  resolutions: [
    { value: '1K', label: '1K' },
    { value: '2K', label: '2K' },
    { value: '4K', label: '4K' },
  ],
  pricing: {
    quote: () => ({ amount: 0.068, currency: 'CNY' }),
  },
  resolveRequest: ({ referenceImageCount }) => ({
    requestModel: 'gpt-image-2',
    modeLabel: referenceImageCount > 0 ? '编辑模式' : '生成模式',
  }),
};
