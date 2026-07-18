import { useEffect, useRef } from "react";
import type { ShapeStyle } from "../../../types";
import { fontSize } from "./shapes";

/** 文字标注浮层输入:Enter 确认 / Shift+Enter 换行 / Esc 取消(不冒泡到全局退出) */
export default function TextInput(props: {
  x: number;
  y: number;
  initial: string;
  style: ShapeStyle;
  onCommit: (text: string) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fs = fontSize(props.style.size);

  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.focus();
      el.select();
      autoSize(el);
    }
  }, []);

  const autoSize = (el: HTMLTextAreaElement) => {
    el.style.height = "0";
    el.style.height = `${el.scrollHeight}px`;
    el.style.width = "0";
    el.style.width = `${Math.max(el.scrollWidth + 8, fs * 2)}px`;
  };

  return (
    <textarea
      ref={ref}
      defaultValue={props.initial}
      rows={1}
      spellCheck={false}
      className="absolute resize-none overflow-hidden whitespace-pre bg-transparent outline-none"
      style={{
        left: props.x - 4,
        top: props.y - 3,
        padding: "2px 4px",
        color: props.style.color,
        fontSize: fs,
        fontWeight: 500,
        lineHeight: 1.3,
        border: "1px dashed rgba(10,132,255,0.9)",
        borderRadius: 3,
        caretColor: props.style.color,
        minWidth: fs * 2,
      }}
      onInput={(e) => autoSize(e.currentTarget)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          props.onCancel();
          return;
        }
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          props.onCommit(e.currentTarget.value);
        }
      }}
      onBlur={(e) => props.onCommit(e.currentTarget.value)}
      onMouseDown={(e) => e.stopPropagation()}
      onMouseUp={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    />
  );
}
