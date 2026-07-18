import { useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";

const params = new URLSearchParams(location.search);
const FILE = params.get("file") ?? "";
const BASE_W = Number(params.get("w") ?? 200);
const BASE_H = Number(params.get("h") ?? 150);

/** 贴图窗:置顶小窗展示截图。拖动移动 / 滚轮缩放 / 双击或 Esc 关闭 */
export default function PinApp() {
  const win = getCurrentWindow();
  const [hover, setHover] = useState(false);
  const scaleRef = useRef(1);

  const onWheel = (e: React.WheelEvent) => {
    const next = Math.min(
      3,
      Math.max(0.25, scaleRef.current * (e.deltaY < 0 ? 1.08 : 0.925)),
    );
    scaleRef.current = next;
    void win.setSize(new LogicalSize(BASE_W * next, BASE_H * next));
  };

  return (
    <div
      className="h-full w-full select-none overflow-hidden"
      style={{
        cursor: "grab",
        outline: hover ? "2px solid rgba(10,132,255,0.85)" : "1px solid rgba(0,0,0,0.2)",
        outlineOffset: -1,
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onMouseDown={(e) => {
        if (e.button === 0 && e.detail === 1) void win.startDragging();
      }}
      onDoubleClick={() => void win.close()}
      onWheel={onWheel}
      onKeyDown={(e) => {
        if (e.key === "Escape") void win.close();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        void win.close();
      }}
      tabIndex={0}
    >
      <img
        src={convertFileSrc(FILE)}
        className="pointer-events-none h-full w-full"
        draggable={false}
        alt=""
      />
    </div>
  );
}
