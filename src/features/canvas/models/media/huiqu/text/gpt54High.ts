import type { TextModelDefinition } from '../../../types';

export const HUIQU_GPT54_HIGH_MODEL_ID = 'huiqu/gpt-5.4-high';

export const textModel: TextModelDefinition = {
  id: HUIQU_GPT54_HIGH_MODEL_ID,
  mediaType: 'text',
  displayName: 'GPT-5.4 High',
  providerId: 'huiqu',
  description: '汇取云 · GPT-5.4 High 文本生成',
  eta: '10s',
  expectedDurationMs: 10000,
  resolveRequest: () => ({
    requestModel: 'gpt-5.4-high',
    modeLabel: '文本生成',
  }),
};
