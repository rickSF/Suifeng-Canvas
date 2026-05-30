import type { TextModelDefinition } from '../../../types';

export const HUIQU_GLM_51_MODEL_ID = 'huiqu/glm-5.1';

export const textModel: TextModelDefinition = {
  id: HUIQU_GLM_51_MODEL_ID,
  mediaType: 'text',
  displayName: 'GLM-5.1',
  providerId: 'huiqu',
  description: '汇取云 · GLM-5.1 文本生成',
  eta: '10s',
  expectedDurationMs: 10000,
  resolveRequest: () => ({
    requestModel: 'glm-5.1',
    modeLabel: '文本生成',
  }),
};
