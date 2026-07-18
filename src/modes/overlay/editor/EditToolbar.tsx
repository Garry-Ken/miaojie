import type { Rect, ShapeStyle, Tool } from "../../../types";
import { PALETTE } from "./shapes";

const ACCENT = "#0A84FF";

function clamp(v: number, lo: number, hi: number) {
  return Math.min(Math.max(v, lo), hi);
}

const TOOL_ICONS: Record<Tool, React.ReactNode> = {
  rect: (
    <rect x="2.5" y="4" width="11" height="8.5" rx="1" strokeWidth="1.6" />
  ),
  ellipse: <ellipse cx="8" cy="8.2" rx="5.6" ry="4.4" strokeWidth="1.6" />,
  arrow: (
    <path
      d="M3.5 12.5L12 4m0 0v4.8M12 4H7.2"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  pen: (
    <path
      d="M2.8 13.2c2.8-.6 2-4.6 4.4-6.8 1.8-1.7 4-2 5.6-1-1 1.6-.4 3.8-2 5.4-2.2 2.3-6 .6-8 2.4z"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
  ),
  highlight: (
    <g>
      <path d="M3 13.5h10" strokeWidth="3.2" opacity="0.35" strokeLinecap="round" />
      <path d="M5 10.5L10.8 3l2 1.6-5.4 7.6-2.8.6.4-2.3z" strokeWidth="1.3" strokeLinejoin="round" />
    </g>
  ),
  mosaic: (
    <g strokeWidth="0">
      <rect x="3" y="3" width="3.4" height="3.4" fill="currentColor" opacity="0.9" />
      <rect x="9.6" y="3" width="3.4" height="3.4" fill="currentColor" opacity="0.45" />
      <rect x="6.3" y="6.4" width="3.4" height="3.4" fill="currentColor" opacity="0.65" />
      <rect x="3" y="9.8" width="3.4" height="3.4" fill="currentColor" opacity="0.45" />
      <rect x="9.6" y="9.8" width="3.4" height="3.4" fill="currentColor" opacity="0.9" />
    </g>
  ),
  text: (
    <path
      d="M3.5 4.5V3h9v1.5M8 3v10m-2 0h4"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  ),
  badge: (
    <g>
      <circle cx="8" cy="8" r="5.6" strokeWidth="1.5" />
      <path d="M7 6.2L8.6 5v6" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  ),
};

const TOOLS: { id: Tool; label: string }[] = [
  { id: "rect", label: "矩形" },
  { id: "ellipse", label: "椭圆" },
  { id: "arrow", label: "箭头" },
  { id: "pen", label: "画笔" },
  { id: "highlight", label: "高亮笔" },
  { id: "mosaic", label: "马赛克" },
  { id: "text", label: "文字" },
  { id: "badge", label: "序号" },
];

function IconBtn(props: {
  title: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      title={props.title}
      disabled={props.disabled}
      onClick={props.onClick}
      className="flex h-7 w-7 items-center justify-center rounded-md transition-colors disabled:opacity-35"
      style={{
        background: props.active ? ACCENT : "transparent",
        color: props.active ? "#fff" : "rgba(255,255,255,0.85)",
      }}
      onMouseEnter={(e) => {
        if (!props.active)
          e.currentTarget.style.background = "rgba(255,255,255,0.14)";
      }}
      onMouseLeave={(e) => {
        if (!props.active) e.currentTarget.style.background = "transparent";
      }}
    >
      {props.children}
    </button>
  );
}

export default function EditToolbar(props: {
  rect: Rect;
  winW: number;
  winH: number;
  tool: Tool | null;
  style: ShapeStyle;
  busy: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onTool: (t: Tool) => void;
  onStyle: (s: ShapeStyle) => void;
  onUndo: () => void;
  onRedo: () => void;
  onPin: () => void;
  onOcr: () => void;
  onBeautify: () => void;
  onCancel: () => void;
  onSave: () => void;
  onCopy: () => void;
}) {
  const { rect, winW, winH, tool, style, busy } = props;
  const BAR_W = 586;
  const BAR_H = 40;
  const SUB_H = tool ? 36 : 0;
  const GAP = 8;
  const below = rect.y + rect.h + BAR_H + SUB_H + GAP * 2 <= winH - 4;
  const top = below
    ? rect.y + rect.h + GAP
    : Math.max(rect.y - BAR_H - SUB_H - GAP * 2, GAP);
  const left = clamp(rect.x + rect.w - BAR_W, GAP, winW - BAR_W - GAP);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div
      className="absolute select-none"
      style={{ left, top, width: BAR_W, cursor: "default" }}
      onMouseDown={stop}
      onMouseUp={stop}
      onDoubleClick={stop}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div
        className="flex items-center gap-0.5 rounded-[10px] px-1.5 shadow-2xl backdrop-blur-md"
        style={{ height: BAR_H, background: "#28282acc" }}
      >
        {TOOLS.map((t) => (
          <IconBtn
            key={t.id}
            title={t.label}
            active={tool === t.id}
            disabled={busy}
            onClick={() => props.onTool(t.id)}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
            >
              {TOOL_ICONS[t.id]}
            </svg>
          </IconBtn>
        ))}
        <div className="mx-1 h-5 w-px bg-white/15" />
        <IconBtn
          title="撤销 (⌘Z)"
          disabled={busy || !props.canUndo}
          onClick={props.onUndo}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
            <path
              d="M5.5 3.5L2.5 6.5l3 3M2.5 6.5H10a3.5 3.5 0 010 7H7"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </IconBtn>
        <IconBtn
          title="重做 (⇧⌘Z)"
          disabled={busy || !props.canRedo}
          onClick={props.onRedo}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
            <path
              d="M10.5 3.5l3 3-3 3M13.5 6.5H6a3.5 3.5 0 000 7h3"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </IconBtn>
        <div className="mx-1 h-5 w-px bg-white/15" />
        <IconBtn title="提取文字 / 二维码" disabled={busy} onClick={props.onOcr}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
            <path
              d="M2.5 5V3.5a1 1 0 011-1H5M11 2.5h2.5a1 1 0 011 1V5M14.5 11v2.5a1 1 0 01-1 1H11M5 14.5H3.5a1 1 0 01-1-1V11M5.2 10.5L8 5.5l2.8 5M6.2 9h3.6"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </IconBtn>
        <IconBtn title="美化并复制(渐变背景+圆角阴影)" disabled={busy} onClick={props.onBeautify}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
            <path
              d="M9 2.8l.9 2.3 2.3.9-2.3.9L9 9.2 8.1 6.9 5.8 6l2.3-.9L9 2.8zM3.8 9.2l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6.6-1.5zM12.5 10.5l.5 1.2 1.2.5-1.2.5-.5 1.2-.5-1.2-1.2-.5 1.2-.5.5-1.2z"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
        </IconBtn>
        <IconBtn title="钉在屏幕上" disabled={busy} onClick={props.onPin}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
            <path
              d="M9.5 2.5l4 4-1.8.6-2.4 2.4.2 3L8 11 4.5 14.5M8 11L5 8l-3 .5 2.4-2.4.6-1.8"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </IconBtn>
        <IconBtn title="取消 (Esc)" disabled={busy} onClick={props.onCancel}>
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor">
            <path d="M4 4l8 8M12 4l-8 8" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
        </IconBtn>
        <IconBtn title="保存到桌面 (⌘S)" disabled={busy} onClick={props.onSave}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
            <path
              d="M8 2v8m0 0l-3-3m3 3l3-3M3 13h10"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </IconBtn>
        <button
          title="复制到剪贴板 (Enter)"
          disabled={busy}
          onClick={props.onCopy}
          className="ml-1 flex h-7 items-center gap-1 rounded-md px-2.5 text-[13px] font-medium text-white disabled:opacity-50"
          style={{ background: ACCENT }}
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
            <path
              d="M3 8.5L6.5 12L13 4.5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          完成
        </button>
      </div>
      {tool && (
        <div
          className="mt-1.5 flex items-center gap-2 rounded-[10px] px-3 shadow-2xl backdrop-blur-md"
          style={{ height: 34, background: "#28282acc", width: "fit-content" }}
        >
          {PALETTE.map((c) => (
            <button
              key={c}
              title={c}
              onClick={() => props.onStyle({ ...style, color: c })}
              className="h-4.5 w-4.5 rounded-full transition-transform"
              style={{
                width: 17,
                height: 17,
                background: c,
                border:
                  c === "#FFFFFF" ? "1px solid rgba(0,0,0,0.25)" : "none",
                outline:
                  style.color === c ? "2px solid #fff" : "1px solid rgba(255,255,255,0.25)",
                outlineOffset: 1.5,
                transform: style.color === c ? "scale(1.15)" : "none",
              }}
            />
          ))}
          <div className="mx-1 h-4 w-px bg-white/15" />
          {[1, 2, 3].map((sz) => (
            <button
              key={sz}
              title={["", "细", "中", "粗"][sz]}
              onClick={() => props.onStyle({ ...style, size: sz })}
              className="flex h-6 w-6 items-center justify-center rounded-md"
              style={{
                background:
                  style.size === sz ? "rgba(255,255,255,0.22)" : "transparent",
              }}
            >
              <span
                className="rounded-full bg-white"
                style={{ width: 3 + sz * 2.4, height: 3 + sz * 2.4 }}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
