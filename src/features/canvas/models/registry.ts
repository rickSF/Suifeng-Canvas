import type {
  ImageModelDefinition,
  MediaModelDefinition,
  ModelProviderDefinition,
  TextModelDefinition,
  VideoModelDefinition,
  AudioModelDefinition,
  ResolutionOption,
  ImageModelRuntimeContext,
} from './types';

const providerModules = import.meta.glob<{ provider: ModelProviderDefinition }>(
  './providers/*.ts',
  { eager: true }
);
const modelModules = import.meta.glob<{
  textModel?: TextModelDefinition;
  imageModel?: ImageModelDefinition;
  videoModel?: VideoModelDefinition;
  audioModel?: AudioModelDefinition;
}>(
  './media/**/*.ts',
  { eager: true }
);

const providers: ModelProviderDefinition[] = Object.values(providerModules)
  .map((module) => module.provider)
  .filter((provider): provider is ModelProviderDefinition => Boolean(provider))
  .sort((a, b) => a.id.localeCompare(b.id));

const allModels: MediaModelDefinition[] = Object.values(modelModules)
  .map((module) => {
    if (module.textModel) return module.textModel;
    if (module.imageModel) return module.imageModel;
    if (module.videoModel) return module.videoModel;
    if (module.audioModel) return module.audioModel;
    return null;
  })
  .filter((model): model is MediaModelDefinition => Boolean(model))
  .sort((a, b) => a.id.localeCompare(b.id));

const textModels = allModels.filter(
  (model): model is TextModelDefinition => model.mediaType === 'text'
);
const imageModels = allModels.filter(
  (model): model is ImageModelDefinition => model.mediaType === 'image'
);
const videoModels = allModels.filter(
  (model): model is VideoModelDefinition => model.mediaType === 'video'
);
const audioModels = allModels.filter(
  (model): model is AudioModelDefinition => model.mediaType === 'audio'
);

const providerMap = new Map<string, ModelProviderDefinition>(
  providers.map((provider) => [provider.id, provider])
);
const modelMap = new Map<string, MediaModelDefinition>(
  allModels.map((model) => [model.id, model])
);

export const DEFAULT_TEXT_MODEL_ID = 'huiqu/gemini-3.1-pro-preview';
export const DEFAULT_IMAGE_MODEL_ID = 'huiqu/gpt-image-2';
export const DEFAULT_VIDEO_MODEL_ID = 'huiqu/doubao-seedance-2-0-fast-260128';
export const DEFAULT_AUDIO_MODEL_ID = 'huiqu/seedance-audio-1.0';

export function listTextModels(): TextModelDefinition[] {
  return textModels;
}

export function listImageModels(): ImageModelDefinition[] {
  return imageModels;
}

export function listVideoModels(): VideoModelDefinition[] {
  return videoModels;
}

export function listAudioModels(): AudioModelDefinition[] {
  return audioModels;
}

export function listAllModels(): MediaModelDefinition[] {
  return allModels;
}

export function listModelProviders(): ModelProviderDefinition[] {
  return providers;
}

export function getModel(modelId: string): MediaModelDefinition | undefined {
  return modelMap.get(modelId);
}

export function getImageModel(modelId: string): ImageModelDefinition {
  const model = modelMap.get(modelId);
  if (model && model.mediaType === 'image') {
    return model;
  }
  return imageModels[0] ?? ({} as ImageModelDefinition);
}

export function getTextModel(modelId: string): TextModelDefinition {
  const model = modelMap.get(modelId);
  if (model && model.mediaType === 'text') {
    return model;
  }
  return textModels[0] ?? ({} as TextModelDefinition);
}

export function getVideoModel(modelId: string): VideoModelDefinition {
  const model = modelMap.get(modelId);
  if (model && model.mediaType === 'video') {
    return model;
  }
  return videoModels[0] ?? ({} as VideoModelDefinition);
}

export function resolveImageModelResolutions(
  model: ImageModelDefinition,
  context: ImageModelRuntimeContext = {}
): ResolutionOption[] {
  const resolvedOptions = model.resolveResolutions?.(context);
  return resolvedOptions && resolvedOptions.length > 0 ? resolvedOptions : model.resolutions;
}

export function resolveImageModelResolution(
  model: ImageModelDefinition,
  requestedResolution: string | undefined,
  context: ImageModelRuntimeContext = {}
): ResolutionOption {
  const resolutionOptions = resolveImageModelResolutions(model, context);

  return (
    (requestedResolution
      ? resolutionOptions.find((item) => item.value === requestedResolution)
      : undefined) ??
    resolutionOptions.find((item) => item.value === model.defaultResolution) ??
    resolutionOptions[0] ??
    model.resolutions[0]
  );
}

export function getModelProvider(providerId: string): ModelProviderDefinition {
  return (
    providerMap.get(providerId) ?? {
      id: 'unknown',
      name: 'Unknown Provider',
      label: 'Unknown',
    }
  );
}
