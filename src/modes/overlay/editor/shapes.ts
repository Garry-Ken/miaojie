import type { Rect, Shape, ShapeStyle } from "../../../types";

export const PALETTE = [
  "#F5222D",
  "#FA8C16",
  "#FADB14",
  "#52C41A",
  "#1677FF",
  "#722ED1",
  "#1F1F1F",
  "#FFFFFF",
];

/** 档位 1/2/3 → 各工具的实际尺寸 */
export const strokeW = (size: number) => [0, 2, 4, 6][size] ?? 4;
export const highlightW = (size: number) => [0, 12, 18, 26][size] ?? 18;
export const mosaicW = (size: number) => [0, 16, 24, 34][size] ?? 24;
export const fontSize = (size: number) => [0, 14, 18, 24][size] ?? 18;
export const badgeR = (size: number) => [0, 10, 12, 15][size] ?? 12;

export function clampPoint(x: number, y: number, sel: Rect) {
  return {
    x: Math.min(Math.max(x, sel.x), sel.x + sel.w),
    y: Math.min(Math.max(y, sel.y), sel.y + sel.h),
  };
}

let idSeq = 0;
export const newId = () => `s${Date.now().toString(36)}${(idSeq++).toString(36)}`;

/** 箭头几何:线身终点 + 三角头三点 */
export function arrowGeom(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  size: number,
) {
  const w = strokeW(size);
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.hypot(x2 - x1, y2 - y1);
  const hl = Math.min(10 + w * 3, Math.max(len * 0.5, 8));
  const hw = 4.5 + w * 1.7;
  const bx = x2 - hl * Math.cos(ang);
  const by = y2 - hl * Math.sin(ang);
  const sx = Math.sin(ang);
  const cy = Math.cos(ang);
  return {
    bx,
    by,
    head: [
      [x2, y2],
      [bx + hw * sx, by - hw * cy],
      [bx - hw * sx, by + hw * cy],
    ] as [number, number][],
  };
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.min(Math.max(t, 0), 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** 可拖动 shape 的命中检测(pen/highlight/mosaic 不可选)。后画优先由调用方倒序遍历。 */
export function hitShape(s: Shape, px: number, py: number): boolean {
  const TOL = 6;
  switch (s.type) {
    case "rect": {
      const near = (v: number, t: number) => Math.abs(v - t) <= TOL + strokeW(s.style.size);
      const inX = px >= s.x - TOL && px <= s.x + s.w + TOL;
      const inY = py >= s.y - TOL && py <= s.y + s.h + TOL;
      return (
        (inX && (near(py, s.y) || near(py, s.y + s.h))) ||
        (inY && (near(px, s.x) || near(px, s.x + s.w)))
      );
    }
    case "ellipse": {
      const rx = s.w / 2;
      const ry = s.h / 2;
      if (rx < 1 || ry < 1) return false;
      const v = Math.hypot((px - (s.x + rx)) / rx, (py - (s.y + ry)) / ry);
      const t = (TOL + strokeW(s.style.size)) / Math.min(rx, ry);
      return v >= 1 - t && v <= 1 + t;
    }
    case "arrow":
      return (
        distToSegment(px, py, s.x1, s.y1, s.x2, s.y2) <=
        TOL + strokeW(s.style.size)
      );
    case "badge":
      return Math.hypot(px - s.x, py - s.y) <= badgeR(s.style.size) + 4;
    case "text": {
      // 近似 bbox:CJK 全角按 1em,ASCII 按 0.55em
      const fs = fontSize(s.style.size);
      const lines = s.text.split("\n");
      const wOf = (line: string) => {
        let w = 0;
        for (const ch of line) w += ch.charCodeAt(0) > 255 ? 1 : 0.55;
        return w * fs;
      };
      const bw = Math.max(...lines.map(wOf), fs);
      const bh = lines.length * fs * 1.3;
      return (
        px >= s.x - TOL &&
        px <= s.x + bw + TOL &&
        py >= s.y - TOL &&
        py <= s.y + bh + TOL
      );
    }
    default:
      return false;
  }
}

/** 平移 shape */
export function moveShape(s: Shape, dx: number, dy: number): Shape {
  switch (s.type) {
    case "rect":
    case "ellipse":
    case "text":
    case "badge":
      return { ...s, x: s.x + dx, y: s.y + dy };
    case "arrow":
      return {
        ...s,
        x1: s.x1 + dx,
        y1: s.y1 + dy,
        x2: s.x2 + dx,
        y2: s.y2 + dy,
      };
    case "pen":
    case "highlight":
    case "mosaic": {
      const pts = s.points.slice();
      for (let i = 0; i < pts.length; i += 2) {
        pts[i] += dx;
        pts[i + 1] += dy;
      }
      return { ...s, points: pts };
    }
  }
}

/** shape 的显示 bbox(选中框用) */
export function shapeBBox(s: Shape): Rect {
  switch (s.type) {
    case "rect":
    case "ellipse":
      return { x: s.x, y: s.y, w: s.w, h: s.h };
    case "arrow":
      return {
        x: Math.min(s.x1, s.x2),
        y: Math.min(s.y1, s.y2),
        w: Math.abs(s.x2 - s.x1),
        h: Math.abs(s.y2 - s.y1),
      };
    case "badge": {
      const r = badgeR(s.style.size);
      return { x: s.x - r, y: s.y - r, w: r * 2, h: r * 2 };
    }
    case "text": {
      const fs = fontSize(s.style.size);
      const lines = s.text.split("\n");
      const wOf = (line: string) => {
        let w = 0;
        for (const ch of line) w += ch.charCodeAt(0) > 255 ? 1 : 0.55;
        return w * fs;
      };
      return {
        x: s.x,
        y: s.y,
        w: Math.max(...lines.map(wOf), fs),
        h: lines.length * fs * 1.3,
      };
    }
    case "pen":
    case "highlight":
    case "mosaic": {
      let x1 = Infinity,
        y1 = Infinity,
        x2 = -Infinity,
        y2 = -Infinity;
      for (let i = 0; i < s.points.length; i += 2) {
        x1 = Math.min(x1, s.points[i]);
        x2 = Math.max(x2, s.points[i]);
        y1 = Math.min(y1, s.points[i + 1]);
        y2 = Math.max(y2, s.points[i + 1]);
      }
      return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    }
  }
}

/** 绘制完成时是否有效(过小的丢弃,避免误触) */
export function shapeValid(s: Shape): boolean {
  switch (s.type) {
    case "rect":
    case "ellipse":
      return s.w >= 3 || s.h >= 3;
    case "arrow":
      return Math.hypot(s.x2 - s.x1, s.y2 - s.y1) >= 5;
    case "pen":
    case "highlight":
    case "mosaic":
      return s.points.length >= 4;
    case "text":
      return s.text.trim().length > 0;
    case "badge":
      return true;
  }
}

export function defaultStyle(): ShapeStyle {
  return { color: PALETTE[0], size: 2 };
}
