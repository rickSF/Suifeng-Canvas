import {
  type KeyboardEvent,
  memo,
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Music, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  CANVAS_NODE_TYPES,
  type AudioGenNodeData,
} from '@/features/canvas/domain/canvasNodes';
import { resolveNodeDisplayName } from '@/features/canvas/domain/nodeDisplay';
import { NodeHeader, NODE_HEADER_FLOATING_POSITION_CLASS } from '@/features/canvas/ui/NodeHeader';
import { NodeResizeHandle } from '@/features/canvas/ui/NodeResizeHandle';
import { canvasAiGateway } from '@/features/canvas/application/canvasServices';
import { resolveErrorContent, showErrorDialog } from '@/features/canvas/application/errorDialog';
import {
  CURRENT_RUNTIME_SESSION_ID,
  getRuntimeDiagnostics,
  type GenerationDebugContext,
} from '@/features/canvas/application/generationErrorReport';
import {
  NODE_CONTROL_CHIP_CLASS,
  NODE_CONTROL_ICON_CLASS,
  NODE_CONTROL_PRIMARY_BUTTON_CLASS,
} from '@/features/canvas/ui/nodeControlStyles';
import { UiButton } from '@/components/ui';
import { useCanvasStore } from '@/stores/canvasStore';
import { useSettingsStore } from '@/stores/settingsStore';

type AudioGenNodeProps = NodeProps & {
  id: string;
  data: AudioGenNodeData;
  selected?: boolean;
};

const AUDIO_GEN_NODE_MIN_WIDTH = 320;
const AUDIO_GEN_NODE_MIN_HEIGHT = 180;
const AUDIO_GEN_NODE_MAX_WIDTH = 800;
const AUDIO_GEN_NODE_MAX_HEIGHT = 600;
const AUDIO_GEN_NODE_DEFAULT_WIDTH = 400;
const AUDIO_GEN_NODE_DEFAULT_HEIGHT = 280;

// For audio generation, we use text models since Huiqu API supports audio via chat completions
const AUDIO_MODELS = [
  { id: 'huiqu/gpt-5.4-high', displayName: 'GPT-5.4 High' },
  { id: 'huiqu/glm-5.1', displayName: 'GLM-5.1' },
];

export const AudioGenNode = memo(({ id, data, selected, width, height }: AudioGenNodeProps) => {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [promptDraft, setPromptDraft] = useState(() => data.prompt ?? '');
  const promptDraftRef = useRef(promptDraft);

  const updateNodeData = useCanvasStore((state) => state.updateNodeData);
  const setSelectedNode = useCanvasStore((state) => state.setSelectedNode);
  const apiKeys = useSettingsStore((state) => state.apiKeys);

  const providerApiKey = apiKeys['huiqu'] ?? '';
  const resolvedTitle = useMemo(
    () => resolveNodeDisplayName(CANVAS_NODE_TYPES.audioGen, data),
    [data]
  );

  const resolvedWidth = Math.max(AUDIO_GEN_NODE_MIN_WIDTH, Math.round(width ?? AUDIO_GEN_NODE_DEFAULT_WIDTH));
  const resolvedHeight = Math.max(AUDIO_GEN_NODE_MIN_HEIGHT, Math.round(height ?? AUDIO_GEN_NODE_DEFAULT_HEIGHT));

  useEffect(() => {
    const externalPrompt = data.prompt ?? '';
    if (externalPrompt !== promptDraftRef.current) {
      promptDraftRef.current = externalPrompt;
      setPromptDraft(externalPrompt);
    }
  }, [data.prompt]);

  const commitPromptDraft = useCallback((nextPrompt: string) => {
    promptDraftRef.current = nextPrompt;
    updateNodeData(id, { prompt: nextPrompt });
  }, [id, updateNodeData]);

  const handleGenerate = useCallback(async () => {
    const prompt = promptDraft.trim();
    if (!prompt) {
      const errorMessage = t('node.imageEdit.promptRequired');
      setError(errorMessage);
      void showErrorDialog(errorMessage, t('common.error'));
      return;
    }

    if (!providerApiKey) {
      const errorMessage = t('node.imageEdit.apiKeyRequired');
      setError(errorMessage);
      void showErrorDialog(errorMessage, t('common.error'));
      return;
    }

    const generationDurationMs = 60000;
    const generationStartedAt = Date.now();
    const runtimeDiagnostics = await getRuntimeDiagnostics();
    setError(null);

    updateNodeData(id, {
      isGenerating: true,
      generationStartedAt,
      generationDurationMs,
      audioUrl: null,
      generationError: null,
    });

    try {
      await canvasAiGateway.setApiKey('huiqu', providerApiKey);

      const model = data.model || 'huiqu/gpt-5.4-high';
      const requestModel = model.replace('huiqu/', '');
      const jobId = await canvasAiGateway.submitGenerateImageJob({
        prompt,
        model: requestModel,
        size: '1K',
        aspectRatio: '1:1',
        extraParams: {},
      });

      const generationDebugContext: GenerationDebugContext = {
        sourceType: 'audioGen',
        providerId: 'huiqu',
        requestModel,
        requestSize: '1K',
        requestAspectRatio: '1:1',
        prompt,
        extraParams: {},
        referenceImageCount: 0,
        referenceImagePlaceholders: [],
        appVersion: runtimeDiagnostics.appVersion,
        osName: runtimeDiagnostics.osName,
        osVersion: runtimeDiagnostics.osVersion,
        osBuild: runtimeDiagnostics.osBuild,
        userAgent: runtimeDiagnostics.userAgent,
      };

      updateNodeData(id, {
        generationJobId: jobId,
        generationSourceType: 'audioGen',
        generationProviderId: 'huiqu',
        generationClientSessionId: CURRENT_RUNTIME_SESSION_ID,
        generationDebugContext,
      });
    } catch (generationError) {
      const resolvedError = resolveErrorContent(generationError, t('ai.error'));
      setError(resolvedError.message);
      void showErrorDialog(resolvedError.message, t('common.error'), resolvedError.details);
      updateNodeData(id, {
        isGenerating: false,
        generationStartedAt: null,
        generationJobId: null,
        generationError: resolvedError.message,
      });
    }
  }, [id, promptDraft, providerApiKey, data.model, t, updateNodeData]);

  const handlePromptKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void handleGenerate();
    }
  };

  return (
    <div
      className={`
        group relative flex h-full flex-col overflow-visible rounded-[var(--node-radius)] border bg-surface-dark/90 p-2 transition-colors duration-150
        ${selected
          ? 'border-accent shadow-[0_0_0_1px_rgba(59,130,246,0.32)]'
          : 'border-[rgba(15,23,42,0.22)] hover:border-[rgba(15,23,42,0.34)] dark:border-[rgba(255,255,255,0.22)] dark:hover:border-[rgba(255,255,255,0.34)]'}
      `}
      style={{ width: `${resolvedWidth}px`, height: `${resolvedHeight}px` }}
      onClick={() => setSelectedNode(id)}
    >
      <NodeHeader
        className={NODE_HEADER_FLOATING_POSITION_CLASS}
        icon={<Music className="h-4 w-4" />}
        titleText={resolvedTitle}
        editable
        onTitleChange={(nextTitle) => updateNodeData(id, { displayName: nextTitle })}
      />

      {/* Prompt Input */}
      <div className="relative shrink-0 rounded-lg border border-[rgba(255,255,255,0.1)] bg-bg-dark/45 p-2" style={{ height: '70px' }}>
        <textarea
          value={promptDraft}
          onChange={(event) => {
            const nextValue = event.target.value;
            setPromptDraft(nextValue);
            commitPromptDraft(nextValue);
          }}
          onKeyDown={handlePromptKeyDown}
          onMouseDown={(event) => event.stopPropagation()}
          placeholder={t('node.imageEdit.promptPlaceholder')}
          className="nodrag nowheel h-full w-full resize-none border-none bg-transparent text-sm leading-5 text-text-dark caret-text-dark outline-none placeholder:text-text-muted/80 whitespace-pre-wrap break-words"
        />
      </div>

      {/* Controls */}
      <div className="mt-2 flex shrink-0 items-center gap-1">
        <select
          value={data.model || 'huiqu/gpt-5.4-high'}
          onChange={(e) => updateNodeData(id, { model: e.target.value })}
          className={`${NODE_CONTROL_CHIP_CLASS} text-xs`}
        >
          {AUDIO_MODELS.map((model) => (
            <option key={model.id} value={model.id}>
              {model.displayName}
            </option>
          ))}
        </select>

        <div className="ml-auto" />

        <UiButton
          onClick={(event) => {
            event.stopPropagation();
            void handleGenerate();
          }}
          variant="primary"
          disabled={data.isGenerating}
          className={`shrink-0 ${NODE_CONTROL_PRIMARY_BUTTON_CLASS}`}
        >
          <Sparkles className={NODE_CONTROL_ICON_CLASS} strokeWidth={2.8} />
          {data.isGenerating ? t('ai.generating') : t('canvas.generate')}
        </UiButton>
      </div>

      {error && <div className="mt-1 shrink-0 text-xs text-red-400">{error}</div>}

      {/* Audio Result */}
      <div className="mt-2 min-h-0 flex-1 rounded-lg border border-[rgba(255,255,255,0.1)] bg-bg-dark/45 p-3">
        {data.isGenerating && !data.audioUrl ? (
          <div className="flex h-full items-center justify-center text-sm text-text-muted">
            {t('ai.generating')}
          </div>
        ) : data.generationError ? (
          <div className="flex h-full items-center justify-center p-4 text-sm text-red-400 text-center">
            {data.generationError}
          </div>
        ) : data.audioUrl ? (
          <audio
            src={data.audioUrl}
            controls
            className="w-full h-10"
            onMouseDown={(e) => e.stopPropagation()}
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <div className="text-center">
              <Music className="h-10 w-10 mx-auto mb-2 text-text-muted opacity-30" />
              <p className="text-sm text-text-muted">暂无音频</p>
            </div>
          </div>
        )}
      </div>

      <Handle
        type="target"
        id="target"
        position={Position.Left}
        className="!h-2 !w-2 !border-surface-dark !bg-accent"
      />
      <Handle
        type="source"
        id="source"
        position={Position.Right}
        className="!h-2 !w-2 !border-surface-dark !bg-accent"
      />
      <NodeResizeHandle
        minWidth={AUDIO_GEN_NODE_MIN_WIDTH}
        minHeight={AUDIO_GEN_NODE_MIN_HEIGHT}
        maxWidth={AUDIO_GEN_NODE_MAX_WIDTH}
        maxHeight={AUDIO_GEN_NODE_MAX_HEIGHT}
      />
    </div>
  );
});

AudioGenNode.displayName = 'AudioGenNode';
