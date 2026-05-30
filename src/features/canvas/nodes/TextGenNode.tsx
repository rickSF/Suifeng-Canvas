import {
  type ChangeEvent,
  type KeyboardEvent,
  memo,
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Plus, Sparkles, Type, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  CANVAS_NODE_TYPES,
  type TextGenNodeData,
} from '@/features/canvas/domain/canvasNodes';
import { resolveNodeDisplayName } from '@/features/canvas/domain/nodeDisplay';
import { NodeHeader, NODE_HEADER_FLOATING_POSITION_CLASS } from '@/features/canvas/ui/NodeHeader';
import { NodeResizeHandle } from '@/features/canvas/ui/NodeResizeHandle';
import {
  canvasAiGateway,
  graphImageResolver,
} from '@/features/canvas/application/canvasServices';
import { resolveErrorContent, showErrorDialog } from '@/features/canvas/application/errorDialog';
import {
  prepareNodeImageFromFile,
  resolveImageDisplayUrl,
} from '@/features/canvas/application/imageData';
import {
  CURRENT_RUNTIME_SESSION_ID,
  getRuntimeDiagnostics,
  type GenerationDebugContext,
} from '@/features/canvas/application/generationErrorReport';
import {
  DEFAULT_TEXT_MODEL_ID,
  getTextModel,
  getModelProvider,
  listTextModels,
} from '@/features/canvas/models';
import { resolveNodeReferences } from '@/features/canvas/application/nodeReference';
import { MentionMenu, getCursorRect } from '@/features/canvas/ui/MentionMenu';
import {
  NODE_CONTROL_CHIP_CLASS,
  NODE_CONTROL_ICON_CLASS,
  NODE_CONTROL_PRIMARY_BUTTON_CLASS,
} from '@/features/canvas/ui/nodeControlStyles';
import { UiButton } from '@/components/ui';
import { CanvasNodeImage } from '@/features/canvas/ui/CanvasNodeImage';
import { NodePriceBadge } from '@/features/canvas/ui/NodePriceBadge';
import { useCanvasStore } from '@/stores/canvasStore';
import { useSettingsStore } from '@/stores/settingsStore';

type TextGenNodeProps = NodeProps & {
  id: string;
  data: TextGenNodeData;
  selected?: boolean;
};

const TEXT_GEN_NODE_MIN_WIDTH = 360;
const TEXT_GEN_NODE_MIN_HEIGHT = 200;
const TEXT_GEN_NODE_MAX_WIDTH = 1200;
const TEXT_GEN_NODE_MAX_HEIGHT = 900;
const TEXT_GEN_NODE_DEFAULT_WIDTH = 480;
const TEXT_GEN_NODE_DEFAULT_HEIGHT = 360;

function uniqueImageUrls(images: string[]): string[] {
  return Array.from(new Set(images.map((item) => item.trim()).filter(Boolean)));
}

export const TextGenNode = memo(({ id, data, selected, width, height }: TextGenNodeProps) => {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [promptDraft, setPromptDraft] = useState(() => data.prompt ?? '');
  const promptDraftRef = useRef(promptDraft);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const referenceInputRef = useRef<HTMLInputElement>(null);

  // Mention menu state
  const [showMentionMenu, setShowMentionMenu] = useState(false);
  const [mentionCursorRect, setMentionCursorRect] = useState<DOMRect | null>(null);

  const updateNodeData = useCanvasStore((state) => state.updateNodeData);
  const setSelectedNode = useCanvasStore((state) => state.setSelectedNode);
  const nodes = useCanvasStore((state) => state.nodes);
  const edges = useCanvasStore((state) => state.edges);
  const apiKeys = useSettingsStore((state) => state.apiKeys);
  const showNodePrice = useSettingsStore((state) => state.showNodePrice);

  const textModels = useMemo(() => listTextModels(), []);
  const incomingImages = useMemo(
    () => graphImageResolver.collectInputImages(id, nodes, edges),
    [id, nodes, edges]
  );
  const manualReferenceImages = useMemo(
    () => uniqueImageUrls(data.referenceImages ?? []),
    [data.referenceImages]
  );
  const allReferenceImages = useMemo(
    () => uniqueImageUrls([...incomingImages, ...manualReferenceImages]),
    [incomingImages, manualReferenceImages]
  );
  const referenceItems = useMemo(
    () => allReferenceImages.map((imageUrl, index) => ({
      imageUrl,
      displayUrl: resolveImageDisplayUrl(imageUrl),
      label: `图${index + 1}`,
    })),
    [allReferenceImages]
  );
  const referenceViewerList = useMemo(
    () => referenceItems.map((item) => resolveImageDisplayUrl(item.imageUrl)),
    [referenceItems]
  );
  const selectedModel = useMemo(() => {
    const modelId = data.model ?? DEFAULT_TEXT_MODEL_ID;
    return getTextModel(modelId);
  }, [data.model]);

  const providerApiKey = apiKeys[selectedModel.providerId] ?? '';
  const providerName = getModelProvider(selectedModel.providerId).label;
  const priceLabel = useMemo(() => {
    const quote = selectedModel.pricing?.quote({
      resolution: '1K',
      extraParams: {},
      settings: {
        displayCurrencyMode: 'auto',
        usdToCnyRate: 7.2,
        preferDiscountedPrice: false,
        grsaiCreditTierId: 'tier-10',
      },
    });
    if (!quote) {
      return null;
    }
    return new Intl.NumberFormat('zh-CN', {
      style: 'currency',
      currency: quote.currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(quote.amount);
  }, [selectedModel]);
  const resolvedTitle = useMemo(
    () => resolveNodeDisplayName(CANVAS_NODE_TYPES.textGen, data),
    [data]
  );

  const resolvedWidth = Math.max(TEXT_GEN_NODE_MIN_WIDTH, Math.round(width ?? TEXT_GEN_NODE_DEFAULT_WIDTH));
  const resolvedHeight = Math.max(TEXT_GEN_NODE_MIN_HEIGHT, Math.round(height ?? TEXT_GEN_NODE_DEFAULT_HEIGHT));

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
    const rawPrompt = promptDraft.trim();
    if (!rawPrompt) {
      const errorMessage = t('node.imageEdit.promptRequired');
      setError(errorMessage);
      void showErrorDialog(errorMessage, t('common.error'));
      return;
    }

    // Resolve @nodeId references before sending to API
    const prompt = resolveNodeReferences(rawPrompt);

    if (!providerApiKey) {
      const errorMessage = t('node.imageEdit.apiKeyRequired');
      setError(errorMessage);
      void showErrorDialog(errorMessage, t('common.error'));
      return;
    }

    const generationDurationMs = selectedModel.expectedDurationMs ?? 10000;
    const generationStartedAt = Date.now();
    const runtimeDiagnostics = await getRuntimeDiagnostics();
    setError(null);

    updateNodeData(id, {
      isGenerating: true,
      generationStartedAt,
      generationDurationMs,
      content: '',
      generationError: null,
    });

    try {
      await canvasAiGateway.setApiKey(selectedModel.providerId, providerApiKey);

      const requestModel = selectedModel.resolveRequest({ referenceImageCount: allReferenceImages.length });
      const jobId = await canvasAiGateway.submitGenerateImageJob({
        prompt,
        model: requestModel.requestModel,
        size: '1K',
        aspectRatio: '1:1',
        referenceImages: allReferenceImages,
        extraParams: {},
      });

      const generationDebugContext: GenerationDebugContext = {
        sourceType: 'textGen',
        providerId: selectedModel.providerId,
        requestModel: requestModel.requestModel,
        requestSize: '1K',
        requestAspectRatio: '1:1',
        prompt,
        extraParams: {},
        referenceImageCount: allReferenceImages.length,
        referenceImagePlaceholders: allReferenceImages.map((_, index) => `图${index + 1}`),
        appVersion: runtimeDiagnostics.appVersion,
        osName: runtimeDiagnostics.osName,
        osVersion: runtimeDiagnostics.osVersion,
        osBuild: runtimeDiagnostics.osBuild,
        userAgent: runtimeDiagnostics.userAgent,
      };

      updateNodeData(id, {
        generationJobId: jobId,
        generationSourceType: 'textGen',
        generationProviderId: selectedModel.providerId,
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
  }, [id, promptDraft, providerApiKey, selectedModel, allReferenceImages, t, updateNodeData]);

  const handleReferenceFileChange = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []).filter((file) => file.type.startsWith('image/'));
    event.target.value = '';
    if (files.length === 0) {
      return;
    }

    try {
      const preparedImages = await Promise.all(files.map((file) => prepareNodeImageFromFile(file)));
      updateNodeData(id, {
        referenceImages: uniqueImageUrls([
          ...manualReferenceImages,
          ...preparedImages.map((item) => item.imageUrl),
        ]),
      });
      setError(null);
    } catch (uploadError) {
      const errorMessage = resolveErrorContent(uploadError, t('ai.error')).message;
      setError(errorMessage);
      void showErrorDialog(errorMessage, t('common.error'));
    }
  }, [id, manualReferenceImages, t, updateNodeData]);

  const removeManualReferenceImage = useCallback((imageUrl: string) => {
    updateNodeData(id, {
      referenceImages: manualReferenceImages.filter((item) => item !== imageUrl),
    });
  }, [id, manualReferenceImages, updateNodeData]);

  const handlePromptKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void handleGenerate();
    }
    // Show mention menu when @ is typed
    if (event.key === '@') {
      const textarea = textareaRef.current;
      if (textarea) {
        const rect = getCursorRect(textarea);
        if (rect) {
          setMentionCursorRect(rect);
          setShowMentionMenu(true);
        }
      }
    }
    // Close mention menu on Escape
    if (event.key === 'Escape' && showMentionMenu) {
      event.preventDefault();
      setShowMentionMenu(false);
    }
  };

  const handleContentChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    updateNodeData(id, { content: event.target.value });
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
        icon={<Type className="h-4 w-4" />}
        titleText={resolvedTitle}
        editable
        onTitleChange={(nextTitle) => updateNodeData(id, { displayName: nextTitle })}
      />

      <div className="mt-1 min-h-0 flex-1 rounded-lg border border-[rgba(255,255,255,0.1)] bg-bg-dark/45 p-2">
        {data.isGenerating && !data.content ? (
          <div className="flex h-full items-center justify-center text-sm text-text-muted">
            {t('ai.generating')}
          </div>
        ) : data.generationError ? (
          <div className="flex h-full items-center justify-center text-sm text-red-400">
            {data.generationError}
          </div>
        ) : (
          <textarea
            value={data.content ?? ''}
            onChange={handleContentChange}
            onMouseDown={(event) => event.stopPropagation()}
            placeholder={t('node.textGen.resultPlaceholder')}
            className="nodrag nowheel h-full w-full resize-none border-none bg-transparent text-sm leading-5 text-text-dark caret-text-dark outline-none placeholder:text-text-muted/80 whitespace-pre-wrap break-words"
          />
        )}
      </div>

      <div className="mt-2 flex min-h-[178px] shrink-0 flex-col gap-2 rounded-lg border border-[rgba(255,255,255,0.1)] bg-bg-dark/45 p-2">
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto pb-0.5">
          {referenceItems.map((item) => {
            const isManual = manualReferenceImages.includes(item.imageUrl);
            return (
              <div
                key={item.imageUrl}
                className="group/ref relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[rgba(255,255,255,0.16)] bg-surface-dark"
                title={item.label}
              >
                <CanvasNodeImage
                  src={item.displayUrl}
                  alt={item.label}
                  viewerSourceUrl={resolveImageDisplayUrl(item.imageUrl)}
                  viewerImageList={referenceViewerList}
                  className="h-full w-full object-cover"
                  draggable={false}
                />
                <span className="absolute bottom-0 left-0 right-0 bg-black/55 px-1 py-0.5 text-center text-[10px] leading-none text-white">
                  {item.label}
                </span>
                {isManual && (
                  <button
                    type="button"
                    className="absolute right-0.5 top-0.5 hidden h-4 w-4 items-center justify-center rounded-full bg-black/65 text-white group-hover/ref:flex"
                    onClick={(event) => {
                      event.stopPropagation();
                      removeManualReferenceImage(item.imageUrl);
                    }}
                    title={t('common.delete')}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            className="nodrag flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-[rgba(255,255,255,0.2)] bg-surface-dark/70 text-text-muted transition-colors hover:border-accent/70 hover:text-text-dark"
            onClick={(event) => {
              event.stopPropagation();
              referenceInputRef.current?.click();
            }}
            title={t('node.imageNode.addReference')}
          >
            <Plus className="h-4 w-4" />
            <span className="text-[10px]">{t('node.imageNode.add')}</span>
          </button>
          <input
            ref={referenceInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handleReferenceFileChange}
          />
        </div>

        <div className="relative min-h-0 flex-1 rounded-lg border border-[rgba(255,255,255,0.08)] bg-black/10 p-2">
          <textarea
            ref={textareaRef}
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
          <MentionMenu
            visible={showMentionMenu}
            cursorRect={mentionCursorRect}
            onSelect={(nodeId) => {
              const mentionText = `@${nodeId}`;
              const textarea = textareaRef.current;
              if (textarea) {
                const cursorPos = textarea.selectionStart;
                const textBefore = promptDraft.substring(0, cursorPos);
                const textAfter = promptDraft.substring(cursorPos);
                const atIndex = textBefore.lastIndexOf('@');
                if (atIndex !== -1) {
                  const newText = textBefore.substring(0, atIndex) + mentionText + textAfter;
                  setPromptDraft(newText);
                  commitPromptDraft(newText);
                }
              }
              setShowMentionMenu(false);
            }}
            onClose={() => setShowMentionMenu(false)}
          />
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <select
            value={selectedModel.id}
            onChange={(event) => updateNodeData(id, { model: event.target.value })}
            className={`${NODE_CONTROL_CHIP_CLASS} text-xs`}
            title={providerName}
          >
            {textModels.map((model) => (
              <option key={model.id} value={model.id}>
                {model.displayName}
              </option>
            ))}
          </select>

          <div className="ml-auto" />

          {showNodePrice && priceLabel && <NodePriceBadge label={priceLabel} />}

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
      </div>

      {error && <div className="mt-1 shrink-0 text-xs text-red-400">{error}</div>}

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
        minWidth={TEXT_GEN_NODE_MIN_WIDTH}
        minHeight={TEXT_GEN_NODE_MIN_HEIGHT}
        maxWidth={TEXT_GEN_NODE_MAX_WIDTH}
        maxHeight={TEXT_GEN_NODE_MAX_HEIGHT}
      />
    </div>
  );
});

TextGenNode.displayName = 'TextGenNode';
