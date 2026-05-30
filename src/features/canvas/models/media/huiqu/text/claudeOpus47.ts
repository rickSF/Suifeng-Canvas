import type { TextModelDefinition } from '../../../types';

export const HUIQU_CLAUDE_OPUS_47_MODEL_ID = 'huiqu/claude-opus-4-7';

export const textModel: TextModelDefinition = {
  id: HUIQU_CLAUDE_OPUS_47_MODEL_ID,
  mediaType: 'text',
  displayName: 'Claude Opus 4.7',
  providerId: 'huiqu',
  description: '汇取云 · Claude Opus 4.7 文本生成',
  eta: '15s',
  expectedDurationMs: 15000,
  resolveRequest: () => ({
    requestModel: 'claude-opus-4-7',
    modeLabel: '文本生成',
  }),
};
