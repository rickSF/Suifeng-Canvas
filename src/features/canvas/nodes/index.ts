import type { NodeTypes } from '@xyflow/react';

import { GroupNode } from './GroupNode';
import { ImageEditNode } from './ImageEditNode';
import { ImageNode } from './ImageNode';
import { StoryboardGenNode } from './StoryboardGenNode';
import { StoryboardNode } from './StoryboardNode';
import { TextAnnotationNode } from './TextAnnotationNode';
import { TextGenNode } from './TextGenNode';
import { UploadNode } from './UploadNode';
import { VideoGenNode } from './VideoGenNode';
import { AudioGenNode } from './AudioGenNode';

export const nodeTypes: NodeTypes = {
  exportImageNode: ImageNode,
  groupNode: GroupNode,
  imageNode: ImageEditNode,
  storyboardGenNode: StoryboardGenNode,
  storyboardNode: StoryboardNode,
  textAnnotationNode: TextAnnotationNode,
  uploadNode: UploadNode,
  textGenNode: TextGenNode,
  videoGenNode: VideoGenNode,
  audioGenNode: AudioGenNode,
};

export { GroupNode, ImageEditNode, ImageNode, StoryboardGenNode, StoryboardNode, TextAnnotationNode, TextGenNode, UploadNode, VideoGenNode, AudioGenNode };
