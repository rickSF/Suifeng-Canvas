/**
 * 节点引用解析工具
 * 支持在 prompt 中使用 @nodeId 语法引用其他节点的输出
 */

import { useCanvasStore } from '@/stores/canvasStore';
import type { CanvasNode } from '@/features/canvas/domain/canvasNodes';

/**
 * 从 prompt 中提取所有 @nodeId 引用
 * 匹配模式: @nodeId 或 @nodeId.field (field 可以是 content, imageUrl, audioUrl 等)
 */
export function extractNodeReferences(prompt: string): Array<{ nodeId: string; field: string | null }> {
  const references: Array<{ nodeId: string; field: string | null }> = [];
  // Match @ followed by nodeId (alphanumeric, - and _), optionally followed by .fieldName
  const regex = /@([a-zA-Z0-9_-]+)(?:\.([a-zA-Z_][a-zA-Z0-9_]*))?/g;
  let match;
  while ((match = regex.exec(prompt)) !== null) {
    references.push({
      nodeId: match[1],
      field: match[2] || null,
    });
  }
  return references;
}

/**
 * 获取指定节点的数据字段值
 */
function getNodeFieldValue(node: CanvasNode, field: string | null): string | null {
  const data = node.data as Record<string, unknown>;

  if (field) {
    // Explicit field requested (e.g., @nodeId.content, @nodeId.imageUrl)
    return (data[field] as string) ?? null;
  }

  // Auto-detect best field based on node type
  const nodeType = node.type;

  // Text generation nodes
  if (nodeType === 'textGenNode' || nodeType === 'textAnnotationNode') {
    return (data['content'] as string) ?? null;
  }

  // Image/Video generation nodes (note: imageEditNode maps to type 'imageNode')
  if (
    nodeType === 'imageNode' ||
    nodeType === 'videoGenNode' ||
    nodeType === 'exportImageNode'
  ) {
    return (data['imageUrl'] as string) ?? null;
  }

  // Audio generation nodes
  if (nodeType === 'audioGenNode') {
    return (data['audioUrl'] as string) ?? null;
  }

  // Upload nodes and source nodes
  if (
    nodeType === 'uploadNode' ||
    nodeType === 'storyboardNode' ||
    nodeType === 'storyboardGenNode' ||
    nodeType === 'groupNode'
  ) {
    return (data['content'] as string) ?? (data['imageUrl'] as string) ?? null;
  }

  // Fallback: try common fields
  return (
    (data['content'] as string) ??
    (data['imageUrl'] as string) ??
    (data['audioUrl'] as string) ??
    null
  );
}

/**
 * 解析 prompt 中的 @nodeId 引用，将其替换为对应节点的输出内容
 * @param prompt 原始 prompt
 * @param _options 扩展选项（暂未使用，保留接口兼容）
 * @returns 解析后的 prompt，引用被替换为实际内容
 */
export function resolveNodeReferences(
  prompt: string,
  _options: { resolveField?: boolean } = {}
): string {
  const nodes = useCanvasStore.getState().nodes;
  const nodeMap = new Map(nodes.map((node) => [node.id, node] as const));

  return prompt.replace(
    /@([a-zA-Z0-9_-]+)(?:\.([a-zA-Z_][a-zA-Z0-9_]*))?/g,
    (match, nodeId, field) => {
      const node = nodeMap.get(nodeId);
      if (!node) {
        console.warn(`[NodeReference] Node not found: ${nodeId}`);
        return match;
      }

      const value = getNodeFieldValue(node, field ?? null);
      if (value === null) {
        console.warn(`[NodeReference] No value for node ${nodeId}${field ? `.${field}` : ''}`);
        return match;
      }

      return value;
    }
  );
}

/**
 * 检查 prompt 是否包含 @nodeId 引用
 */
export function hasNodeReferences(prompt: string): boolean {
  return /@[a-zA-Z0-9_-]+/.test(prompt);
}

/**
 * 获取 prompt 中引用的所有节点 ID
 */
export function getReferencedNodeIds(prompt: string): string[] {
  const refs = extractNodeReferences(prompt);
  const uniqueIds = [...new Set(refs.map((r) => r.nodeId))];
  return uniqueIds;
}
