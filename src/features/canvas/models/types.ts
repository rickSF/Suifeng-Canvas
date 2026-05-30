import type { ModelPricingDefinition } from '@/features/canvas/pricing/types';

export type MediaModelType = 'text' | 'image' | 'video' | 'audio';

export interface ModelProviderDefinition {
  id: string;
  name: string;
  label: string;
}

export interface AspectRatioOption {
  value: string;
  label: string;
}

export interface ResolutionOption {
  value: string;
  label: string;
}

export interface ImageModelRuntimeContext {
  extraParams?: Record<string, unknown>;
}

export type ExtraParamType = 'boolean' | 'enum' | 'number' | 'string';

export interface ExtraParamDefinition {
  key: string;
  label: string;
  labelKey?: string;
  type: ExtraParamType;
  description?: string;
  descriptionKey?: string;
  defaultValue?: boolean | number | string;
  options?: Array<{ value: string; label: string; labelKey?: string }>;
  min?: number;
  max?: number;
  step?: number;
}

export interface BaseModelDefinition {
  id: string;
  mediaType: MediaModelType;
  displayName: string;
  providerId: string;
  description: string;
  eta: string;
  expectedDurationMs?: number;
  extraParamsSchema?: ExtraParamDefinition[];
  defaultExtraParams?: Record<string, unknown>;
  pricing?: ModelPricingDefinition;
  resolveRequest: (context: { referenceImageCount: number }) => {
    requestModel: string;
    modeLabel: string;
  };
}

export interface TextModelDefinition extends BaseModelDefinition {
  mediaType: 'text';
}

export interface ImageModelDefinition extends BaseModelDefinition {
  mediaType: 'image';
  defaultAspectRatio: string;
  defaultResolution: string;
  aspectRatios: AspectRatioOption[];
  resolutions: ResolutionOption[];
  resolveResolutions?: (context: ImageModelRuntimeContext) => ResolutionOption[];
}

export interface VideoModelDefinition extends BaseModelDefinition {
  mediaType: 'video';
  defaultAspectRatio: string;
  defaultResolution: string;
  aspectRatios: AspectRatioOption[];
  resolutions: ResolutionOption[];
}

export interface AudioModelDefinition extends BaseModelDefinition {
  mediaType: 'audio';
}

export type MediaModelDefinition =
  | TextModelDefinition
  | ImageModelDefinition
  | VideoModelDefinition
  | AudioModelDefinition;
