import { useCallback, useEffect, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import type {
  FinishAction,
  MonitorInfo,
  Rect,
  SessionData,
  Shape,
  ShapeStyle,
  Tool,
} from "../../types";
import Magnifier from "./Magnifier";
import EditLayer, { makeMosaic } from "./editor/EditLayer";
import EditToolbar from "./editor/EditToolbar";
import TextInput from "./editor/TextInput";
import { exportBeautified, exportSelection } from "./editor/exportCanvas";
import {
  clampPoint,
  defaultStyle,
  hitShape,
  moveShape,
  newId,
  shapeValid,
} from "./editor/shapes";

const params = new URLSearchParams(location.search);
const MY_IDX = Number(params.get("idx") ?? 0);

type Phase = "idle" | "selecting" | "selected";
type HandleId = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

type DragState =
  | { kind: "sel-new"; startX: number; startY: number }
  | { kind: "sel-move"; startX: number; startY: number; origin: Rect }
  | { kind: "sel-resize"; handle: HandleId; origin: Rect }
  | { kind: "draw"; startX: number; startY: number }
  | { kind: "shape-move"; id: string; orig: Shape; startX: number; startY: number };

interface TextEditState {
  x: number;
  y: number;
  initial: string;
  editingId: string | null;
}

const HANDLE_SIZE = 10;
const HIT = 7;
const ACCENT = "#0A84FF";

function clamp(v: number, lo: number, hi: number) {
  return Math.min(Math.max(v, lo), hi);
}

function normalize(x1: number, y1: number, x2: number, y2: number): Rect {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
  };
}

function resizeRect(origin: Rect, h: HandleId, mx: number, my: number): Rect {
  let x1 = origin.x;
  let y1 = origin.y;
  let x2 = origin.x + origin.w;
  let y2 = origin.y + origin.h;
  if (h.includes("w")) x1 = mx;
  if (h.includes("e")) x2 = mx;
  if (h.includes("n")) y1 = my;
  if (h.includes("s")) y2 = my;
  return normalize(x1, y1, x2, y2);
}

function handlePoints(r: Rect) {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const x2 = r.x + r.w;
  const y2 = r.y + r.h;
  return {
    nw: { x: r.x, y: r.y, cursor: "nwse-resize" },
    n: { x: cx, y: r.y, cursor: "ns-resize" },
    ne: { x: x2, y: r.y, cursor: "nesw-resize" },
    e: { x: x2, y: cy, cursor: "ew-resize" },
    se: { x: x2, y: y2, cursor: "nwse-resize" },
    s: { x: cx, y: y2, cursor: "ns-resize" },
    sw: { x: r.x, y: y2, cursor: "nesw-resize" },
    w: { x: r.x, y: cy, cursor: "ew-resize" },
  } as const;
}

const inRect = (x: number, y: number, r: Rect) =>
  x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

export default function OverlayApp() {
  const [info, setInfo] = useState<MonitorInfo | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [rect, setRect] = useState<Rect | null>(null);
  const [mouse, setMouse] = useState<{ x: number; y: number } | null>(null);
  const [passive, setPassive] = useState(false);
  const [busy, setBusy] = useState(false);
  // ── 编辑器状态 ──
  const [tool, setTool] = useState<Tool | null>(null);
  const [style, setStyle] = useState<ShapeStyle>(defaultStyle());
  const [history, setHistory] = useState<Shape[][]>([[]]);
  const [hIdx, setHIdx] = useState(0);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [dragShapes, setDragShapes] = useState<Shape[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [textEdit, setTextEdit] = useState<TextEditState | null>(null);
  const [mosaic, setMosaic] = useState<{
    canvas: HTMLCanvasElement;
    url: string;
  } | null>(null);
  const [hoverMove, setHoverMove] = useState(false);
  const [windows, setWindows] = useState<Rect[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const dragRef = useRef<DragState | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const shapes = dragShapes ?? history[hIdx];
  const locked = history.length > 1 || hIdx > 0 || tool != null;

  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const rectRef = useRef(rect);
  rectRef.current = rect;
  const infoRef = useRef(info);
  infoRef.current = info;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const shapesRef = useRef(shapes);
  shapesRef.current = shapes;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const textEditRef = useRef(textEdit);
  textEditRef.current = textEdit;
  const styleRef = useRef(style);
  styleRef.current = style;
  const mosaicRef = useRef(mosaic);
  mosaicRef.current = mosaic;
  const historyRef = useRef({ history, hIdx });
  historyRef.current = { history, hIdx };

  const commit = useCallback((next: Shape[]) => {
    const { history: h, hIdx: i } = historyRef.current;
    const trimmed = h.slice(0, i + 1);
    trimmed.push(next);
    setHistory(trimmed);
    setHIdx(trimmed.length - 1);
  }, []);

  const undo = useCallback(() => {
    setHIdx((i) => Math.max(0, i - 1));
    setSelectedId(null);
  }, []);
  const redo = useCallback(() => {
    setHIdx((i) => Math.min(historyRef.current.history.length - 1, i + 1));
    setSelectedId(null);
  }, []);

  const doFinish = useCallback(async (action: FinishAction) => {
    const r = rectRef.current;
    const inf = infoRef.current;
    if (!r || !inf || busyRef.current || r.w < 1 || r.h < 1) return;
    setBusy(true);
    try {
      let pngBase64: string | null = null;
      const shp = shapesRef.current;
      if (shp.length > 0 && imgRef.current) {
        pngBase64 = await exportSelection({
          frozen: imgRef.current,
          mosaicCanvas: mosaicRef.current?.canvas ?? null,
          sel: r,
          shapes: shp,
          scaleFactor: inf.scaleFactor,
        });
      }
      await invoke("finish_capture", {
        monitorIndex: inf.index,
        rect: { x: r.x, y: r.y, w: r.w, h: r.h },
        action,
        pngBase64,
      });
    } catch (e) {
      console.error("[miaojie] finish 失败:", e);
      setBusy(false);
    }
  }, []);

  const windowsRef = useRef(windows);
  windowsRef.current = windows;

  useEffect(() => {
    let dead = false;
    invoke<SessionData>("get_capture_session").then((sd) => {
      if (dead) return;
      const inf = sd.monitors.find((m) => m.index === MY_IDX) ?? null;
      setInfo(inf);
      if (inf) {
        // 全局坐标 → 本屏局部,并裁剪到屏内
        setWindows(
          sd.windows
            .map((w) => ({ x: w.x - inf.x, y: w.y - inf.y, w: w.w, h: w.h }))
            .filter(
              (w) =>
                w.x + w.w > 4 &&
                w.y + w.h > 4 &&
                w.x < inf.width - 4 &&
                w.y < inf.height - 4,
            )
            .map((w) => {
              const x = clamp(w.x, 0, inf.width);
              const y = clamp(w.y, 0, inf.height);
              return {
                x,
                y,
                w: Math.min(w.x + w.w, inf.width) - x,
                h: Math.min(w.y + w.h, inf.height) - y,
              };
            }),
        );
      }
    });
    const unClaim = listen<number>("mj-claim", (e) => {
      if (e.payload !== MY_IDX) {
        setPassive(true);
        setPhase("idle");
        setRect(null);
        dragRef.current = null;
      }
    });
    return () => {
      dead = true;
      unClaim.then((f) => f());
    };
  }, []);

  // 冻结帧加载后生成整屏马赛克底图
  const onImgLoad = useCallback(() => {
    const inf = infoRef.current;
    const img = imgRef.current;
    if (inf && img) setMosaic(makeMosaic(img, inf.width, inf.height));
  }, []);

  const doPin = useCallback(async () => {
    const r = rectRef.current;
    const inf = infoRef.current;
    if (!r || !inf || busyRef.current || r.w < 1 || r.h < 1) return;
    setBusy(true);
    try {
      let pngBase64: string | null = null;
      const shp = shapesRef.current;
      if (shp.length > 0 && imgRef.current) {
        pngBase64 = await exportSelection({
          frozen: imgRef.current,
          mosaicCanvas: mosaicRef.current?.canvas ?? null,
          sel: r,
          shapes: shp,
          scaleFactor: inf.scaleFactor,
        });
      }
      await invoke("pin_capture", {
        monitorIndex: inf.index,
        rect: { x: r.x, y: r.y, w: r.w, h: r.h },
        pngBase64,
      });
    } catch (e) {
      console.error("[miaojie] pin 失败:", e);
      setBusy(false);
    }
  }, []);

  const copyColor = useCallback((hex: string) => {
    void invoke("copy_text", { text: hex });
    setToast(`已复制 ${hex}`);
    window.setTimeout(() => setToast(null), 1200);
  }, []);

  const doBeautify = useCallback(async () => {
    const r = rectRef.current;
    const inf = infoRef.current;
    if (!r || !inf || busyRef.current || r.w < 1 || r.h < 1 || !imgRef.current)
      return;
    setBusy(true);
    try {
      const pngBase64 = await exportBeautified({
        frozen: imgRef.current,
        mosaicCanvas: mosaicRef.current?.canvas ?? null,
        sel: r,
        shapes: shapesRef.current,
        scaleFactor: inf.scaleFactor,
      });
      await invoke("finish_capture", {
        monitorIndex: inf.index,
        rect: { x: r.x, y: r.y, w: r.w, h: r.h },
        action: "copy",
        pngBase64,
      });
    } catch (e) {
      console.error("[miaojie] 美化导出失败:", e);
      setBusy(false);
    }
  }, []);

  const doOcr = useCallback(async () => {
    const r = rectRef.current;
    const inf = infoRef.current;
    if (!r || !inf || busyRef.current || r.w < 1 || r.h < 1) return;
    setBusy(true);
    setToast("识别中…");
    try {
      let pngBase64: string | null = null;
      const shp = shapesRef.current;
      if (shp.length > 0 && imgRef.current) {
        pngBase64 = await exportSelection({
          frozen: imgRef.current,
          mosaicCanvas: mosaicRef.current?.canvas ?? null,
          sel: r,
          shapes: shp,
          scaleFactor: inf.scaleFactor,
        });
      }
      const text = await invoke<string>("ocr_capture", {
        monitorIndex: inf.index,
        rect: { x: r.x, y: r.y, w: r.w, h: r.h },
        pngBase64,
      });
      const isQr = text.startsWith("QR\t");
      const preview = (isQr ? text.slice(3) : text)
        .replace(/\n+/g, " ")
        .slice(0, 60);
      setToast(`${isQr ? "二维码" : "文字"}已复制:${preview}${preview.length >= 60 ? "…" : ""}`);
      window.setTimeout(() => setToast(null), 2600);
    } catch (e) {
      setToast(String(e));
      window.setTimeout(() => setToast(null), 2000);
    } finally {
      setBusy(false);
    }
  }, []);

  const findWindow = (mx: number, my: number): Rect | null =>
    windowsRef.current.find((w) => inRect(mx, my, w)) ?? null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (textEditRef.current) return; // 文字输入中(TextInput 自行 stopPropagation,双保险)
      if (e.key === "Escape") {
        e.preventDefault();
        void invoke("cancel_capture");
        return;
      }
      if (phaseRef.current !== "selected") return;
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        void doFinish("copy");
        return;
      }
      if (meta && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void doFinish("save");
        return;
      }
      if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedIdRef.current
      ) {
        e.preventDefault();
        commit(shapesRef.current.filter((s) => s.id !== selectedIdRef.current));
        setSelectedId(null);
        return;
      }
      const step = e.shiftKey ? 10 : 1;
      const mv: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const d = mv[e.key];
      const inf = infoRef.current;
      if (d && inf && !toolRef.current) {
        e.preventDefault();
        setRect(
          (r) =>
            r && {
              ...r,
              x: clamp(r.x + d[0], 0, inf.width - r.w),
              y: clamp(r.y + d[1], 0, inf.height - r.h),
            },
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doFinish, undo, redo, commit]);

  const hitHandle = (mx: number, my: number, r: Rect): HandleId | null => {
    for (const [id, p] of Object.entries(handlePoints(r))) {
      if (Math.abs(mx - p.x) <= HIT && Math.abs(my - p.y) <= HIT)
        return id as HandleId;
    }
    return null;
  };

  const hitAnyShape = (mx: number, my: number): Shape | null => {
    const list = shapesRef.current;
    for (let i = list.length - 1; i >= 0; i--) {
      if (hitShape(list[i], mx, my)) return list[i];
    }
    return null;
  };

  const nextBadgeN = () =>
    Math.max(0, ...shapesRef.current.map((s) => (s.type === "badge" ? s.n : 0))) + 1;

  const commitText = useCallback(
    (text: string) => {
      const te = textEditRef.current;
      if (!te) return;
      textEditRef.current = null;
      setTextEdit(null);
      const t = text.replace(/\s+$/, "");
      const cur = shapesRef.current;
      if (te.editingId) {
        if (!t.trim()) commit(cur.filter((s) => s.id !== te.editingId));
        else
          commit(
            cur.map((s) =>
              s.id === te.editingId && s.type === "text" ? { ...s, text: t } : s,
            ),
          );
      } else if (t.trim()) {
        commit([
          ...cur,
          { id: newId(), type: "text", x: te.x, y: te.y, text: t, style: styleRef.current },
        ]);
      }
    },
    [commit],
  );

  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || busy) return;
    const mx = e.clientX;
    const my = e.clientY;
    if (passive) setPassive(false);
    void emit("mj-claim", MY_IDX);

    if (textEditRef.current) return; // 让 textarea 的 blur 先提交

    if (phase === "selected" && rect) {
      const t = toolRef.current;
      if (t) {
        // 编辑模式:优先拖动已有标注
        const hit = hitAnyShape(mx, my);
        if (hit) {
          setSelectedId(hit.id);
          dragRef.current = { kind: "shape-move", id: hit.id, orig: hit, startX: mx, startY: my };
          return;
        }
        setSelectedId(null);
        if (!inRect(mx, my, rect)) return; // 只能在选区内绘制
        const p = clampPoint(mx, my, rect);
        dragRef.current = { kind: "draw", startX: p.x, startY: p.y };
        const st = styleRef.current;
        if (t === "rect" || t === "ellipse")
          setDraft({ id: newId(), type: t, x: p.x, y: p.y, w: 0, h: 0, style: st });
        else if (t === "arrow")
          setDraft({ id: newId(), type: "arrow", x1: p.x, y1: p.y, x2: p.x, y2: p.y, style: st });
        else if (t === "pen" || t === "highlight" || t === "mosaic")
          setDraft({ id: newId(), type: t, points: [p.x, p.y], style: st });
        // text / badge 在 mouseup 处理
        return;
      }
      if (locked) {
        // 有标注但无激活工具:可选中/拖动已有标注
        const hit = hitAnyShape(mx, my);
        if (hit) {
          setSelectedId(hit.id);
          dragRef.current = { kind: "shape-move", id: hit.id, orig: hit, startX: mx, startY: my };
        } else {
          setSelectedId(null);
        }
        return;
      }
      // 未锁定:选区调整(M1 行为)
      const h = hitHandle(mx, my, rect);
      if (h) {
        dragRef.current = { kind: "sel-resize", handle: h, origin: rect };
        return;
      }
      if (inRect(mx, my, rect)) {
        dragRef.current = { kind: "sel-move", startX: mx, startY: my, origin: rect };
        return;
      }
    }
    dragRef.current = { kind: "sel-new", startX: mx, startY: my };
    setPhase("selecting");
    setRect({ x: mx, y: my, w: 0, h: 0 });
  };

  const onMouseMove = (e: React.MouseEvent) => {
    const mx = e.clientX;
    const my = e.clientY;
    if (!passive) setMouse({ x: mx, y: my });
    const d = dragRef.current;
    const inf = infoRef.current;
    if (!inf) return;
    if (!d) {
      // 悬停已有标注 → move 光标提示
      if (toolRef.current || locked) {
        setHoverMove(phaseRef.current === "selected" && !!hitAnyShape(mx, my));
      }
      return;
    }
    const cx = clamp(mx, 0, inf.width);
    const cy = clamp(my, 0, inf.height);
    switch (d.kind) {
      case "sel-new":
        setRect(normalize(d.startX, d.startY, cx, cy));
        break;
      case "sel-move": {
        setRect({
          ...d.origin,
          x: clamp(d.origin.x + (mx - d.startX), 0, inf.width - d.origin.w),
          y: clamp(d.origin.y + (my - d.startY), 0, inf.height - d.origin.h),
        });
        break;
      }
      case "sel-resize":
        setRect(resizeRect(d.origin, d.handle, cx, cy));
        break;
      case "draw": {
        const sel = rectRef.current;
        if (!sel) break;
        const p = clampPoint(mx, my, sel);
        setDraft((dr) => {
          if (!dr) return dr;
          if (dr.type === "rect" || dr.type === "ellipse") {
            const r = normalize(d.startX, d.startY, p.x, p.y);
            return { ...dr, ...r };
          }
          if (dr.type === "arrow") return { ...dr, x2: p.x, y2: p.y };
          if (dr.type === "pen" || dr.type === "highlight" || dr.type === "mosaic") {
            const n = dr.points.length;
            if (Math.hypot(p.x - dr.points[n - 2], p.y - dr.points[n - 1]) < 1.5)
              return dr;
            return { ...dr, points: [...dr.points, p.x, p.y] };
          }
          return dr;
        });
        break;
      }
      case "shape-move": {
        const sel = rectRef.current;
        if (!sel) break;
        const moved = moveShape(d.orig, mx - d.startX, my - d.startY);
        setDragShapes(
          historyRef.current.history[historyRef.current.hIdx].map((s) =>
            s.id === d.id ? moved : s,
          ),
        );
        break;
      }
    }
  };

  const onMouseUp = (e: React.MouseEvent) => {
    const d = dragRef.current;
    dragRef.current = null;
    const inf = infoRef.current;
    if (!d || !inf) return;
    switch (d.kind) {
      case "sel-new": {
        const r = rectRef.current;
        if (!r || (r.w < 4 && r.h < 4)) {
          // 单击:优先吸附悬停窗口,否则全屏
          const hw = findWindow(e.clientX, e.clientY);
          setRect(hw ?? { x: 0, y: 0, w: inf.width, h: inf.height });
        }
        setPhase("selected");
        break;
      }
      case "draw": {
        const t = toolRef.current;
        const sel = rectRef.current;
        if (!t || !sel) break;
        if (t === "text") {
          const p = clampPoint(d.startX, d.startY, sel);
          textEditRef.current = { x: p.x, y: p.y, initial: "", editingId: null };
          setTextEdit(textEditRef.current);
          break;
        }
        if (t === "badge") {
          const p = clampPoint(e.clientX, e.clientY, sel);
          commit([
            ...shapesRef.current,
            { id: newId(), type: "badge", x: p.x, y: p.y, n: nextBadgeN(), style: styleRef.current },
          ]);
          break;
        }
        setDraft((dr) => {
          if (dr && shapeValid(dr)) {
            commit([...shapesRef.current, dr]);
            setSelectedId(dr.id);
          }
          return null;
        });
        break;
      }
      case "shape-move": {
        setDragShapes((ds) => {
          if (ds) commit(ds);
          return null;
        });
        break;
      }
      default:
        break;
    }
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (phaseRef.current !== "selected") return;
    // 双击文字标注 → 重新编辑
    const hit = hitAnyShape(e.clientX, e.clientY);
    if (hit && hit.type === "text") {
      textEditRef.current = {
        x: hit.x,
        y: hit.y,
        initial: hit.text,
        editingId: hit.id,
      };
      setTextEdit(textEditRef.current);
      setSelectedId(null);
      return;
    }
    // 无激活工具时双击选区内 = 完成
    const r = rectRef.current;
    if (!toolRef.current && r && inRect(e.clientX, e.clientY, r)) {
      void doFinish("copy");
    }
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (phaseRef.current !== "idle") {
      if (locked) {
        void invoke("cancel_capture"); // 已在编辑,右键直接退出
      } else {
        setPhase("idle");
        setRect(null);
        dragRef.current = null;
      }
    } else {
      void invoke("cancel_capture");
    }
  };

  if (!info) return <div className="h-full w-full bg-black" />;

  const sel = phase !== "idle" && rect ? rect : null;
  const crosshair = !passive && phase !== "selected" && mouse;
  const hoverWin =
    phase === "idle" && !passive && mouse ? findWindow(mouse.x, mouse.y) : null;
  const editingText = textEdit != null;
  const visibleShapes = editingText && textEdit?.editingId
    ? shapes.filter((s) => s.id !== textEdit.editingId)
    : shapes;

  let cursorStyle: string | undefined;
  if (phase !== "selected") cursorStyle = "none";
  else if (hoverMove) cursorStyle = "move";
  else if (tool === "text") cursorStyle = "text";
  else if (tool) cursorStyle = "crosshair";

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{ cursor: cursorStyle }}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
    >
      <img
        ref={imgRef}
        src={convertFileSrc(info.imagePath)}
        crossOrigin="anonymous"
        onLoad={onImgLoad}
        className="pointer-events-none absolute inset-0 h-full w-full"
        draggable={false}
        alt=""
      />
      {!sel && !hoverWin && (
        <div className="pointer-events-none absolute inset-0 bg-black/40" />
      )}
      {!sel && hoverWin && (
        <div
          className="pointer-events-none absolute"
          style={{
            left: hoverWin.x,
            top: hoverWin.y,
            width: hoverWin.w,
            height: hoverWin.h,
            boxShadow: "0 0 0 100000px rgba(0,0,0,0.4)",
            outline: `2px solid ${ACCENT}`,
            outlineOffset: -1,
          }}
        />
      )}
      {!sel && hoverWin && (
        <div
          className="pointer-events-none absolute rounded bg-black/70 px-2 py-0.5 font-mono text-xs text-white/95 backdrop-blur"
          style={{
            left: clamp(hoverWin.x, 4, info.width - 90),
            top: hoverWin.y >= 28 ? hoverWin.y - 24 : hoverWin.y + 6,
          }}
        >
          {Math.round(hoverWin.w)} × {Math.round(hoverWin.h)} · 单击截取此窗口
        </div>
      )}
      {sel && (
        <div
          className="pointer-events-none absolute"
          style={{
            left: sel.x,
            top: sel.y,
            width: sel.w,
            height: sel.h,
            boxShadow: "0 0 0 100000px rgba(0,0,0,0.4)",
            outline: `1.5px solid ${ACCENT}`,
          }}
        />
      )}
      {sel && (
        <EditLayer
          shapes={visibleShapes}
          draft={draft}
          selectedId={selectedId}
          mosaicURL={mosaic?.url ?? null}
          winW={info.width}
          winH={info.height}
        />
      )}
      {sel && sel.w >= 1 && sel.h >= 1 && (
        <div
          className="pointer-events-none absolute rounded bg-black/70 px-2 py-0.5 font-mono text-xs text-white/95 backdrop-blur"
          style={{
            left: clamp(sel.x, 4, info.width - 90),
            top: sel.y >= 28 ? sel.y - 24 : sel.y + 6,
          }}
        >
          {Math.round(sel.w)} × {Math.round(sel.h)}
        </div>
      )}
      {phase === "selected" &&
        rect &&
        !locked &&
        Object.entries(handlePoints(rect)).map(([id, p]) => (
          <div
            key={id}
            className="absolute rounded-[3px] border bg-white shadow"
            style={{
              left: p.x - HANDLE_SIZE / 2,
              top: p.y - HANDLE_SIZE / 2,
              width: HANDLE_SIZE,
              height: HANDLE_SIZE,
              borderColor: ACCENT,
              cursor: p.cursor,
            }}
          />
        ))}
      {crosshair && (
        <>
          <div
            className="pointer-events-none absolute bg-white/70"
            style={{ left: mouse.x, top: 0, width: 1, height: "100%" }}
          />
          <div
            className="pointer-events-none absolute bg-white/70"
            style={{ top: mouse.y, left: 0, height: 1, width: "100%" }}
          />
          <Magnifier
            img={imgRef.current}
            info={info}
            x={mouse.x}
            y={mouse.y}
            onCopyColor={copyColor}
          />
        </>
      )}
      {toast && (
        <div className="pointer-events-none absolute left-1/2 top-16 -translate-x-1/2 rounded-full bg-black/75 px-4 py-1.5 text-[13px] text-white backdrop-blur">
          {toast}
        </div>
      )}
      {editingText && textEdit && (
        <TextInput
          x={textEdit.x}
          y={textEdit.y}
          initial={textEdit.initial}
          style={style}
          onCommit={commitText}
          onCancel={() => {
            textEditRef.current = null;
            setTextEdit(null);
          }}
        />
      )}
      {phase === "selected" && rect && (
        <EditToolbar
          rect={rect}
          winW={info.width}
          winH={info.height}
          tool={tool}
          style={style}
          busy={busy}
          canUndo={hIdx > 0}
          canRedo={hIdx < history.length - 1}
          onTool={(t) => {
            setTool(t);
            setSelectedId(null);
          }}
          onStyle={setStyle}
          onUndo={undo}
          onRedo={redo}
          onPin={() => void doPin()}
          onOcr={() => void doOcr()}
          onBeautify={() => void doBeautify()}
          onCancel={() => void invoke("cancel_capture")}
          onSave={() => void doFinish("save")}
          onCopy={() => void doFinish("copy")}
        />
      )}
      {phase === "idle" && !passive && (
        <div className="pointer-events-none absolute bottom-10 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-4 py-1.5 text-[13px] text-white/90 backdrop-blur">
          拖拽框选区域 · 单击截取全屏 · Esc 退出
        </div>
      )}
    </div>
  );
}
