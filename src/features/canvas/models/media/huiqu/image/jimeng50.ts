import type { ImageModelDefinition } from '../../../types';

export const HUIQU_JIMENG_50_MODEL_ID = 'huiqu/即梦-5.0';

const ASPECT_RATIOS = [
  '1:1', '16:9', '9:16', '4:3', '3:4', '21:9',
] as const;

export const imageModel: ImageModelDefinition = {
  id: HUIQU_JIMENG_50_MODEL_ID,
  mediaType: 'image',
  displayName: '即梦 5.0',
  providerId: 'huiqu',
  description: '汇取云 · 即梦 5.0 图像生成',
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
  resolveRequest: ({ referenceImageCount }) => ({
    requestModel: '即梦-5.0',
    modeLabel: referenceImageCount > 0 ? '编辑模式' : '生成模式',
  }),
};
