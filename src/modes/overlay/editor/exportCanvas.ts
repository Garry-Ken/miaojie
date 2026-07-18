import type { Rect, Shape } from "../../../types";
import {
  arrowGeom,
  badgeR,
  fontSize,
  highlightW,
  mosaicW,
  strokeW,
} from "./shapes";

const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "SF Pro SC", "PingFang SC", sans-serif';

function tracePoints(ctx: CanvasRenderingContext2D, pts: number[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
}

/** 逻辑坐标系下绘制单个标注(调用方已设好 transform) */
function drawShape(ctx: CanvasRenderingContext2D, s: Shape) {
  ctx.save();
  ctx.strokeStyle = s.style.color;
  ctx.fillStyle = s.style.color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  switch (s.type) {
    case "rect":
      ctx.lineWidth = strokeW(s.style.size);
      ctx.beginPath();
      ctx.roundRect(s.x, s.y, s.w, s.h, 2);
      ctx.stroke();
      break;
    case "ellipse":
      ctx.lineWidth = strokeW(s.style.size);
      ctx.beginPath();
      ctx.ellipse(
        s.x + s.w / 2,
        s.y + s.h / 2,
        Math.max(s.w / 2, 0.5),
        Math.max(s.h / 2, 0.5),
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      break;
    case "arrow": {
      const g = arrowGeom(s.x1, s.y1, s.x2, s.y2, s.style.size);
      ctx.lineWidth = strokeW(s.style.size);
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(g.bx, g.by);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(g.head[0][0], g.head[0][1]);
      ctx.lineTo(g.head[1][0], g.head[1][1]);
      ctx.lineTo(g.head[2][0], g.head[2][1]);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "pen":
      ctx.lineWidth = strokeW(s.style.size);
      tracePoints(ctx, s.points);
      ctx.stroke();
      break;
    case "highlight":
      ctx.lineWidth = highlightW(s.style.size);
      ctx.lineCap = "butt";
      ctx.globalAlpha = 0.4;
      tracePoints(ctx, s.points);
      ctx.stroke();
      break;
    case "mosaic":
      break; // 单独层处理
    case "text": {
      const fs = fontSize(s.style.size);
      ctx.font = `500 ${fs}px ${FONT_STACK}`;
      ctx.textBaseline = "alphabetic";
      s.text.split("\n").forEach((line, i) => {
        ctx.fillText(line, s.x, s.y + fs + i * fs * 1.3);
      });
      break;
    }
    case "badge": {
      const r = badgeR(s.style.size);
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = `600 ${r * 1.15}px ${FONT_STACK}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(s.n), s.x, s.y + r * 0.06);
      break;
    }
  }
  ctx.restore();
}

export interface ComposeOpts {
  frozen: HTMLImageElement;
  mosaicCanvas: HTMLCanvasElement | null;
  sel: Rect;
  shapes: Shape[];
  scaleFactor: number;
}

async function canvasToBase64(cv: HTMLCanvasElement): Promise<string> {
  const blob = await new Promise<Blob>((resolve, reject) =>
    cv.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("toBlob 失败"))),
      "image/png",
    ),
  );
  const dataURL = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  return dataURL.slice(dataURL.indexOf(",") + 1);
}

/** 合成成品 canvas:冻结帧裁剪 + 马赛克层 + 标注层(物理像素) */
function renderComposite(opts: ComposeOpts): HTMLCanvasElement {
  const { frozen, mosaicCanvas, sel, shapes, scaleFactor: sf } = opts;
  const W = Math.max(1, Math.round(sel.w * sf));
  const H = Math.max(1, Math.round(sel.h * sf));
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const ctx = out.getContext("2d")!;

  // 1. 底图(物理像素域裁剪)
  ctx.drawImage(frozen, sel.x * sf, sel.y * sf, W, H, 0, 0, W, H);

  // 2. 马赛克层:马赛克全图按笔刷路径掩膜
  const mosaics = shapes.filter((s) => s.type === "mosaic");
  if (mosaics.length > 0 && mosaicCanvas) {
    const layer = document.createElement("canvas");
    layer.width = W;
    layer.height = H;
    const lctx = layer.getContext("2d")!;
    lctx.imageSmoothingEnabled = false;
    lctx.drawImage(mosaicCanvas, sel.x, sel.y, sel.w, sel.h, 0, 0, W, H);
    const mask = document.createElement("canvas");
    mask.width = W;
    mask.height = H;
    const mctx = mask.getContext("2d")!;
    mctx.setTransform(sf, 0, 0, sf, -sel.x * sf, -sel.y * sf);
    mctx.strokeStyle = "#fff";
    mctx.lineCap = "round";
    mctx.lineJoin = "round";
    for (const m of mosaics) {
      if (m.type !== "mosaic") continue;
      mctx.lineWidth = mosaicW(m.style.size);
      tracePoints(mctx, m.points);
      mctx.stroke();
    }
    lctx.globalCompositeOperation = "destination-in";
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.drawImage(mask, 0, 0);
    ctx.drawImage(layer, 0, 0);
  }

  // 3. 矢量标注:统一 transform 到物理域后按逻辑坐标绘制
  ctx.setTransform(sf, 0, 0, sf, -sel.x * sf, -sel.y * sf);
  for (const s of shapes) drawShape(ctx, s);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return out;
}

/** 导出成品 PNG base64 */
export async function exportSelection(opts: ComposeOpts): Promise<string> {
  return canvasToBase64(renderComposite(opts));
}

/** 美化导出:渐变背景 + 内容圆角 + 阴影,适合直接发社媒 */
export async function exportBeautified(opts: ComposeOpts): Promise<string> {
  const sf = opts.scaleFactor;
  const inner = renderComposite(opts);
  const W = inner.width;
  const H = inner.height;
  const pad = Math.round(Math.max(48, Math.min(W, H) * 0.09));
  const r = Math.round(18 * sf);
  const out = document.createElement("canvas");
  out.width = W + pad * 2;
  out.height = H + pad * 2;
  const ctx = out.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, out.width, out.height);
  g.addColorStop(0, "#5B8DEF");
  g.addColorStop(0.5, "#7B6CF6");
  g.addColorStop(1, "#B96CE4");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.save();
  ctx.shadowColor = "rgba(20,20,50,0.45)";
  ctx.shadowBlur = 36 * sf;
  ctx.shadowOffsetY = 10 * sf;
  ctx.beginPath();
  ctx.roundRect(pad, pad, W, H, r);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(pad, pad, W, H, r);
  ctx.clip();
  ctx.drawImage(inner, pad, pad);
  return canvasToBase64(out);
}
