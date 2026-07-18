import { describe, expect, it } from "vitest";
import type { Shape } from "../../../types";
import {
  arrowGeom,
  clampPoint,
  hitShape,
  moveShape,
  shapeBBox,
  shapeValid,
} from "./shapes";

const style = { color: "#F5222D", size: 2 };

describe("clampPoint", () => {
  const sel = { x: 100, y: 100, w: 200, h: 100 };
  it("选区内的点原样返回", () => {
    expect(clampPoint(150, 150, sel)).toEqual({ x: 150, y: 150 });
  });
  it("选区外的点被夹到边界", () => {
    expect(clampPoint(50, 300, sel)).toEqual({ x: 100, y: 200 });
    expect(clampPoint(500, 0, sel)).toEqual({ x: 300, y: 100 });
  });
});

describe("hitShape", () => {
  it("矩形:边缘命中、中心不命中", () => {
    const r: Shape = { id: "a", type: "rect", x: 100, y: 100, w: 100, h: 60, style };
    expect(hitShape(r, 100, 130)).toBe(true); // 左边缘
    expect(hitShape(r, 200, 130)).toBe(true); // 右边缘
    expect(hitShape(r, 150, 100)).toBe(true); // 上边缘
    expect(hitShape(r, 150, 130)).toBe(false); // 中心
    expect(hitShape(r, 300, 300)).toBe(false); // 远处
  });
  it("箭头:线上命中、远处不命中", () => {
    const a: Shape = { id: "b", type: "arrow", x1: 0, y1: 0, x2: 100, y2: 100, style };
    expect(hitShape(a, 50, 50)).toBe(true);
    expect(hitShape(a, 50, 54)).toBe(true); // 容差内
    expect(hitShape(a, 50, 80)).toBe(false);
  });
  it("椭圆:环上命中、圆心不命中", () => {
    const e: Shape = { id: "c", type: "ellipse", x: 100, y: 100, w: 100, h: 100, style };
    expect(hitShape(e, 200, 150)).toBe(true); // 右顶点
    expect(hitShape(e, 150, 150)).toBe(false); // 圆心
  });
  it("序号:圆内命中", () => {
    const b: Shape = { id: "d", type: "badge", x: 50, y: 50, n: 1, style };
    expect(hitShape(b, 55, 55)).toBe(true);
    expect(hitShape(b, 80, 80)).toBe(false);
  });
});

describe("moveShape", () => {
  it("平移矩形", () => {
    const r: Shape = { id: "a", type: "rect", x: 10, y: 10, w: 20, h: 20, style };
    const m = moveShape(r, 5, -3);
    expect(m).toMatchObject({ x: 15, y: 7, w: 20, h: 20 });
  });
  it("平移箭头两端", () => {
    const a: Shape = { id: "b", type: "arrow", x1: 0, y1: 0, x2: 10, y2: 10, style };
    const m = moveShape(a, 3, 4);
    expect(m).toMatchObject({ x1: 3, y1: 4, x2: 13, y2: 14 });
  });
  it("平移画笔全部点", () => {
    const p: Shape = { id: "c", type: "pen", points: [0, 0, 10, 10], style };
    const m = moveShape(p, 1, 2);
    expect(m).toMatchObject({ points: [1, 2, 11, 12] });
  });
});

describe("shapeValid", () => {
  it("过小的矩形无效", () => {
    expect(
      shapeValid({ id: "a", type: "rect", x: 0, y: 0, w: 2, h: 2, style }),
    ).toBe(false);
    expect(
      shapeValid({ id: "a", type: "rect", x: 0, y: 0, w: 20, h: 2, style }),
    ).toBe(true);
  });
  it("空文字无效", () => {
    expect(shapeValid({ id: "a", type: "text", x: 0, y: 0, text: "  ", style })).toBe(false);
    expect(shapeValid({ id: "a", type: "text", x: 0, y: 0, text: "你好", style })).toBe(true);
  });
});

describe("arrowGeom", () => {
  it("水平箭头的头在终点、底在线上", () => {
    const g = arrowGeom(0, 0, 100, 0, 2);
    expect(g.head[0]).toEqual([100, 0]);
    expect(g.bx).toBeLessThan(100);
    expect(Math.abs(g.by)).toBeLessThan(0.001);
  });
});

describe("shapeBBox", () => {
  it("箭头 bbox 归一化负方向", () => {
    const b = shapeBBox({ id: "a", type: "arrow", x1: 100, y1: 100, x2: 20, y2: 40, style });
    expect(b).toEqual({ x: 20, y: 40, w: 80, h: 60 });
  });
});
