export interface MonitorInfo {
  index: number;
  /** 全局逻辑坐标(主屏左上原点) */
  x: number;
  y: number;
  width: number;
  height: number;
  scaleFactor: number;
  /** 冻结帧 PNG 路径(物理像素) */
  imagePath: string;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type FinishAction = "copy" | "save";

export interface SessionData {
  monitors: MonitorInfo[];
  /** 冻结时刻可吸附窗口,z 序前到后,全局逻辑坐标 */
  windows: Rect[];
}

/* ───────── M2 标注编辑器 ───────── */

export type Tool =
  | "rect"
  | "ellipse"
  | "arrow"
  | "pen"
  | "highlight"
  | "mosaic"
  | "text"
  | "badge";

export interface ShapeStyle {
  color: string;
  /** 线宽档位 1/2/3(文字为字号档,badge 为大小档) */
  size: number;
}

interface ShapeBase {
  id: string;
  style: ShapeStyle;
}

/** 坐标一律为屏幕逻辑坐标(与选区同一坐标系),导出时平移缩放 */
export type Shape =
  | (ShapeBase & { type: "rect"; x: number; y: number; w: number; h: number })
  | (ShapeBase & { type: "ellipse"; x: number; y: number; w: number; h: number })
  | (ShapeBase & { type: "arrow"; x1: number; y1: number; x2: number; y2: number })
  | (ShapeBase & { type: "pen"; points: number[] })
  | (ShapeBase & { type: "highlight"; points: number[] })
  | (ShapeBase & { type: "mosaic"; points: number[] })
  | (ShapeBase & { type: "text"; x: number; y: number; text: string })
  | (ShapeBase & { type: "badge"; x: number; y: number; n: number });
