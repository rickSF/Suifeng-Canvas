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
import { Play, Plus, Sparkles, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  AUTO_REQUEST_ASPECT_RATIO,
  CANVAS_NODE_TYPES,
  type VideoGenNodeData,
} from '@/features/canvas/domain/canvasNodes';
import { resolveNodeDisplayName } from '@/features/canvas/domain/nodeDisplay';
import { NodeHeader, NODE_HEADER_FLOATING_POSITION_CLASS } from '@/features/canvas/ui/NodeHeader';
import { NodeResizeHandle } from '@/features/canvas/ui/NodeResizeHandle';
import {
  canvasAiGateway,
  graphImageResolver,
} from '@/features/canvas/application/canvasServices';
import { resolveErrorContent, showErrorDialog } from '@/features/canvas/application/errorDialog';
import { prepareNodeImageFromFile, resolveImageDisplayUrl } from '@/features/canvas/application/imageData';
import {
  CURRENT_RUNTIME_SESSION_ID,
  getRuntimeDiagnostics,
  type GenerationDebugContext,
} from '@/features/canvas/application/generationErrorReport';
import {
  DEFAULT_VIDEO_MODEL_ID,
  getVideoModel,
  getModelProvider,
  listVideoModels,
} from '@/features/canvas/models';
import type { PriceCurrency, PricingSettingsSnapshot } from '@/features/canvas/pricing/types';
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

type VideoGenNodeProps = NodeProps & {
  id: string;
  data: VideoGenNodeData;
  selected?: boolean;
};

const VIDEO_GEN_NODE_MIN_WIDTH = 360;
const VIDEO_GEN_NODE_MIN_HEIGHT = 430;
const VIDEO_GEN_NODE_MAX_WIDTH = 1000;
const VIDEO_GEN_NODE_MAX_HEIGHT = 800;
const VIDEO_GEN_NODE_DEFAULT_WIDTH = 480;
const VIDEO_GEN_NODE_DEFAULT_HEIGHT = 560;

function uniqueImageUrls(images: string[]): string[] {
  return Array.from(new Set(images.map((item) => item.trim()).filter(Boolean)));
}

function formatModelPrice(
  amount: number,
  currency: PriceCurrency,
  language: string,
  settings: PricingSettingsSnapshot,
  unit?: string | number | boolean
): string {
  const displayCurrency: PriceCurrency = settings.displayCurrencyMode === 'cny'
    ? 'CNY'
    : settings.displayCurrencyMode === 'usd'
      ? 'USD'
      : language.startsWith('zh')
        ? 'CNY'
        : 'USD';
  const rate = Number.isFinite(settings.usdToCnyRate) && settings.usdToCnyRate > 0
    ? settings.usdToCnyRate
    : 7.2;
  const displayAmount = currency === displayCurrency
    ? amount
    : currency === 'USD'
      ? amount * rate
      : amount / rate;
  const label = new Intl.NumberFormat(language.startsWith('zh') ? 'zh-CN' : 'en-US', {
    style: 'currency',
    currency: displayCurrency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(displayAmount);
  const unitLabel = unit === 'second'
    ? (language.startsWith('zh') ? '/秒' : '/sec')
    : (language.startsWith('zh') ? '/次' : '/run');
  return `${label}${unitLabel}`;
}

export const VideoGenNode = memo(({ id, data, selected, width, height }: VideoGenNodeProps) => {
  const { t, i18n } = useTranslation();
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
  const priceDisplayCurrencyMode = useSettingsStore((state) => state.priceDisplayCurrencyMode);
  const usdToCnyRate = useSettingsStore((state) => state.usdToCnyRate);
  const preferDiscountedPrice = useSettingsStore((state) => state.preferDiscountedPrice);
  const grsaiCreditTierId = useSettingsStore((state) => state.grsaiCreditTierId);

  const videoModels = useMemo(() => listVideoModels(), []);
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
    const modelId = data.model ?? DEFAULT_VIDEO_MODEL_ID;
    return getVideoModel(modelId);
  }, [data.model]);

  const providerApiKey = apiKeys[selectedModel.providerId] ?? '';
  const providerName = getModelProvider(selectedModel.providerId).label;
  const resolvedTitle = useMemo(
    () => resolveNodeDisplayName(CANVAS_NODE_TYPES.videoGen, data),
    [data]
  );

  const resolvedWidth = Math.max(VIDEO_GEN_NODE_MIN_WIDTH, Math.round(width ?? VIDEO_GEN_NODE_DEFAULT_WIDTH));
  const resolvedHeight = Math.max(VIDEO_GEN_NODE_MIN_HEIGHT, Math.round(height ?? VIDEO_GEN_NODE_DEFAULT_HEIGHT));
  const selectedAspectRatio = data.requestAspectRatio && data.requestAspectRatio !== AUTO_REQUEST_ASPECT_RATIO
    ? data.requestAspectRatio
    : selectedModel.defaultAspectRatio;
  const selectedResolution = data.size ?? selectedModel.defaultResolution;
  const priceLabel = useMemo(() => {
    const quote = selectedModel.pricing?.quote({
      resolution: selectedResolution,
      extraParams: data.extraParams,
      settings: {
        displayCurrencyMode: priceDisplayCurrencyMode,
        usdToCnyRate,
        preferDiscountedPrice,
        grsaiCreditTierId,
      },
    });
    if (!quote) {
      return null;
    }
    return formatModelPrice(
      quote.amount,
      quote.currency,
      i18n.language,
      {
        displayCurrencyMode: priceDisplayCurrencyMode,
        usdToCnyRate,
        preferDiscountedPrice,
        grsaiCreditTierId,
      },
      quote.metadata?.unit
    );
  }, [
    data.extraParams,
    grsaiCreditTierId,
    i18n.language,
    preferDiscountedPrice,
    priceDisplayCurrencyMode,
    selectedModel,
    selectedResolution,
    usdToCnyRate,
  ]);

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

    const generationDurationMs = selectedModel.expectedDurationMs ?? 120000;
    const generationStartedAt = Date.now();
    const runtimeDiagnostics = await getRuntimeDiagnostics();
    setError(null);

    updateNodeData(id, {
      isGenerating: true,
      generationStartedAt,
      generationDurationMs,
      imageUrl: null,
      generationError: null,
    });

    try {
      await canvasAiGateway.setApiKey(selectedModel.providerId, providerApiKey);

      const requestModel = selectedModel.resolveRequest({ referenceImageCount: allReferenceImages.length });
      const jobId = await canvasAiGateway.submitGenerateImageJob({
        prompt,
        model: requestModel.requestModel,
        size: selectedResolution,
        aspectRatio: selectedAspectRatio,
        referenceImages: allReferenceImages,
        extraParams: data.extraParams ?? {},
      });

      const generationDebugContext: GenerationDebugContext = {
        sourceType: 'videoGen',
        providerId: selectedModel.providerId,
        requestModel: requestModel.requestModel,
        requestSize: selectedResolution,
        requestAspectRatio: selectedAspectRatio,
        prompt,
        extraParams: data.extraParams ?? {},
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
        generationSourceType: 'videoGen',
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
  }, [id, promptDraft, providerApiKey, selectedModel, selectedResolution, selectedAspectRatio, data.extraParams, allReferenceImages, t, updateNodeData]);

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
        icon={<Sparkles className="h-4 w-4" />}
        titleText={resolvedTitle}
        editable
        onTitleChange={(nextTitle) => updateNodeData(id, { displayName: nextTitle })}
      />

      <div
        className="mt-1 min-h-[170px] shrink-0 overflow-hidden rounded-lg border border-[rgba(255,255,255,0.1)] bg-bg-dark/60"
        style={{ aspectRatio: selectedAspectRatio.replace(':', ' / ') }}
      >
        {data.isGenerating && !data.imageUrl ? (
          <div className="flex h-full items-center justify-center text-sm text-text-muted">
            {t('ai.generating')}
          </div>
        ) : data.generationError ? (
          <div className="flex h-full items-center justify-center p-4 text-sm text-red-400 text-center">
            {data.generationError}
          </div>
        ) : data.imageUrl ? (
          <video
            src={data.imageUrl}
            controls
            className="h-full w-full object-contain"
            onMouseDown={(e) => e.stopPropagation()}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-center text-text-muted">
            <div>
              <Play className="mx-auto mb-2 h-12 w-12 opacity-30" />
              <p className="text-sm">
                {allReferenceImages.length > 0
                  ? t('node.imageNode.referenceConnected')
                  : t('node.imageNode.noImage')}
              </p>
              <p className="mt-1 text-xs opacity-70">{t('node.videoGen.selectToGenerate')}</p>
            </div>
          </div>
        )}
      </div>

      <div className="mt-2 flex min-h-0 flex-1 flex-col gap-2 rounded-lg border border-[rgba(255,255,255,0.1)] bg-bg-dark/45 p-2">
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
            {videoModels.map((model) => (
              <option key={model.id} value={model.id}>
                {model.displayName}
              </option>
            ))}
          </select>
          <select
            value={selectedAspectRatio}
            onChange={(event) => updateNodeData(id, { requestAspectRatio: event.target.value })}
            className={`${NODE_CONTROL_CHIP_CLASS} text-xs`}
          >
            {selectedModel.aspectRatios.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
          <select
            value={selectedResolution}
            onChange={(event) => updateNodeData(id, { size: event.target.value as VideoGenNodeData['size'] })}
            className={`${NODE_CONTROL_CHIP_CLASS} text-xs`}
          >
            {selectedModel.resolutions.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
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
        minWidth={VIDEO_GEN_NODE_MIN_WIDTH}
        minHeight={VIDEO_GEN_NODE_MIN_HEIGHT}
        maxWidth={VIDEO_GEN_NODE_MAX_WIDTH}
        maxHeight={VIDEO_GEN_NODE_MAX_HEIGHT}
      />
    </div>
  );
});

VideoGenNode.displayName = 'VideoGenNode';
