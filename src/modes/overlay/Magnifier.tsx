import { useEffect, useRef, useState } from "react";
import type { MonitorInfo } from "../../types";

const ZOOM = 8;
const GRID = 15; // 采样区域(逻辑 px,奇数保证有正中心)
const SIZE = GRID * ZOOM; // 面板画布尺寸

function toHex(r: number, g: number, b: number) {
  const h = (v: number) => v.toString(16).padStart(2, "0").toUpperCase();
  return `#${h(r)}${h(g)}${h(b)}`;
}

/** 放大镜:像素级预览 + 十字准星 + 坐标/色值,按 C 复制色值 */
export default function Magnifier(props: {
  img: HTMLImageElement | null;
  info: MonitorInfo;
  x: number;
  y: number;
  onCopyColor: (hex: string) => void;
}) {
  const { img, info, x, y } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hex, setHex] = useState("#000000");
  const hexRef = useRef(hex);
  hexRef.current = hex;

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !img || !img.complete) return;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    const sf = info.scaleFactor;
    // 源:以鼠标物理像素为中心的 GRID*sf 区域(直接取物理像素,视网膜下每逻辑格显示物理中心格)
    const srcSize = GRID * sf;
    const sx = x * sf - srcSize / 2;
    const sy = y * sf - srcSize / 2;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#111";
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.drawImage(img, sx, sy, srcSize, srcSize, 0, 0, SIZE, SIZE);
    // 中心像素颜色
    try {
      const c = ctx.getImageData(SIZE / 2, SIZE / 2, 1, 1).data;
      setHex(toHex(c[0], c[1], c[2]));
    } catch {
      // canvas taint 等异常时忽略取色
    }
    // 十字准星
    ctx.strokeStyle = "rgba(10,132,255,0.9)";
    ctx.lineWidth = 1;
    const mid = SIZE / 2;
    const cell = ZOOM / sf; // 一个物理像素在面板上的尺寸… 用逻辑格:ZOOM
    ctx.strokeRect(mid - cell / 2, mid - cell / 2, cell, cell);
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.beginPath();
    ctx.moveTo(mid, 0);
    ctx.lineTo(mid, SIZE);
    ctx.moveTo(0, mid);
    ctx.lineTo(SIZE, mid);
    ctx.stroke();
  }, [img, info, x, y]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "c" && !e.metaKey && !e.ctrlKey) {
        props.onCopyColor(hexRef.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 面板位置:鼠标右下,贴边翻转
  const PAD = 18;
  const panelW = SIZE;
  const panelH = SIZE + 44;
  const left = x + PAD + panelW > info.width ? x - PAD - panelW : x + PAD;
  const top = y + PAD + panelH > info.height ? y - PAD - panelH : y + PAD;

  return (
    <div
      className="pointer-events-none absolute overflow-hidden rounded-lg shadow-2xl"
      style={{ left, top, width: panelW, border: "1px solid rgba(255,255,255,0.25)" }}
    >
      <canvas ref={canvasRef} width={SIZE} height={SIZE} style={{ display: "block" }} />
      <div className="bg-black/80 px-2 py-1.5 font-mono text-[11px] leading-tight text-white/90 backdrop-blur">
        <div>
          {Math.round(x)}, {Math.round(y)}
          <span className="ml-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: hex }} />
          <span className="ml-1">{hex}</span>
        </div>
        <div className="text-white/50">按 C 复制色值</div>
      </div>
    </div>
  );
}
