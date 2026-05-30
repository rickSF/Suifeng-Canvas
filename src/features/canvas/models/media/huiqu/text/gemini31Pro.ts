import type { TextModelDefinition } from '../../../types';

export const HUIQU_GEMINI31_PRO_MODEL_ID = 'huiqu/gemini-3.1-pro-preview';

export const textModel: TextModelDefinition = {
  id: HUIQU_GEMINI31_PRO_MODEL_ID,
  mediaType: 'text',
  displayName: 'Gemini 3.1 Pro',
  providerId: 'huiqu',
  description: '汇取云 · Gemini 3.1 Pro 文本生成',
  eta: '10s',
  expectedDurationMs: 10000,
  resolveRequest: () => ({
    requestModel: 'gemini-3.1-pro-preview',
    modeLabel: '文本生成',
  }),
};
