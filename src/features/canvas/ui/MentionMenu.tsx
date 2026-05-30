import {
  memo,
  useState,
  useEffect,
  useRef,
} from 'react';
import { useCanvasStore } from '@/stores/canvasStore';

interface MentionMenuProps {
  visible: boolean;
  cursorRect: DOMRect | null;
  onSelect: (nodeId: string) => void;
  onClose: () => void;
  filterTypes?: string[]; // Only show nodes of these types
}

export const MentionMenu = memo(function MentionMenu({
  visible,
  cursorRect,
  onSelect,
  onClose,
  filterTypes,
}: MentionMenuProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const nodes = useCanvasStore((state) => state.nodes);

  // Filter nodes that have output (content, imageUrl, or audioUrl)
  const selectableNodes = nodes.filter((node) => {
    if (filterTypes && !filterTypes.includes(node.type)) {
      return false;
    }
    const data = node.data as Record<string, unknown>;
    return (
      (data['content'] as string) ||
      (data['imageUrl'] as string) ||
      (data['audioUrl'] as string)
    );
  });

  useEffect(() => {
    if (visible) {
      setActiveIndex(0);
    }
  }, [visible]);

  useEffect(() => {
    if (!visible) return;

    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => Math.min(i + 1, selectableNodes.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (selectableNodes[activeIndex]) {
          onSelect(selectableNodes[activeIndex].id);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [visible, activeIndex, selectableNodes, onSelect, onClose]);

  if (!visible || !cursorRect || selectableNodes.length === 0) {
    return null;
  }

  return (
    <div
      ref={menuRef}
      className="fixed z-[9999] bg-surface-dark border border-[rgba(255,255,255,0.15)] rounded-lg shadow-xl overflow-hidden"
      style={{
        left: `${cursorRect.left}px`,
        top: `${cursorRect.bottom + 4}px`,
        minWidth: '200px',
        maxWidth: '320px',
      }}
    >
      <div className="px-2 py-1 text-xs text-text-muted border-b border-[rgba(255,255,255,0.1)]">
        引用节点
      </div>
      <div className="max-h-48 overflow-y-auto py-1">
        {selectableNodes.map((node, index) => {
          const data = node.data as Record<string, unknown>;
          const displayName = (data['displayName'] as string) || node.id;
          const preview =
            (data['content'] as string)?.slice(0, 50) ||
            (data['imageUrl'] as string)?.slice(0, 30) ||
            (data['audioUrl'] as string) ||
            '无输出';

          return (
            <div
              key={node.id}
              className={`px-3 py-1.5 cursor-pointer text-sm ${
                index === activeIndex
                  ? 'bg-accent/30 text-text-dark'
                  : 'text-text-dark hover:bg-[rgba(255,255,255,0.05)]'
              }`}
              onClick={() => onSelect(node.id)}
              onMouseEnter={() => setActiveIndex(index)}
            >
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-accent">@{node.id.slice(0, 8)}</span>
                <span className="truncate">{displayName}</span>
              </div>
              <div className="text-xs text-text-muted truncate mt-0.5">{preview}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
});

/**
 * Get cursor position in textarea as a DOMRect
 */
export function getCursorRect(textarea: HTMLTextAreaElement): DOMRect | null {
  if (!textarea.selectionStart && textarea.selectionStart !== 0) {
    return null;
  }

  // Create a temporary element to measure cursor position
  const cursorPosition = textarea.selectionStart;
  const textBeforeCursor = textarea.value.substring(0, cursorPosition);

  const mirror = document.createElement('div');
  const computed = window.getComputedStyle(textarea);

  // Copy styles that affect text layout
  mirror.style.position = 'absolute';
  mirror.style.top = '-9999px';
  mirror.style.left = '-9999px';
  mirror.style.visibility = 'hidden';
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.wordWrap = 'break-word';
  mirror.style.width = `${textarea.offsetWidth}px`;
  mirror.style.font = computed.font;
  mirror.style.fontSize = computed.fontSize;
  mirror.style.fontFamily = computed.fontFamily;
  mirror.style.lineHeight = computed.lineHeight;
  mirror.style.padding = computed.padding;
  mirror.style.border = computed.border;
  mirror.style.boxSizing = computed.boxSizing;
  mirror.style.wordBreak = 'break-all';

  // Replace @ with a span to measure cursor
  mirror.textContent = textBeforeCursor + '|';

  document.body.appendChild(mirror);

  const cursorRect = new DOMRect(
    mirror.offsetWidth - 1,
    mirror.offsetHeight - parseInt(computed.lineHeight) || 20,
    1,
    parseInt(computed.lineHeight) || 20
  );

  document.body.removeChild(mirror);

  // Adjust for scroll position
  const scrollTop = textarea.scrollTop;
  const scrollLeft = textarea.scrollLeft;

  return new DOMRect(
    cursorRect.left - scrollLeft,
    cursorRect.top - scrollTop,
    cursorRect.width,
    cursorRect.height
  );
}
