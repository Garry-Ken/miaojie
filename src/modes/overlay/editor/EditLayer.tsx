import type { Shape } from "../../../types";
import {
  arrowGeom,
  badgeR,
  fontSize,
  highlightW,
  mosaicW,
  shapeBBox,
  strokeW,
} from "./shapes";

function pointsAttr(pts: number[]): string {
  let s = "";
  for (let i = 0; i < pts.length; i += 2) s += `${pts[i]},${pts[i + 1]} `;
  return s.trim();
}

export function ShapeSvg({ s }: { s: Shape }) {
  const c = s.style.color;
  switch (s.type) {
    case "rect":
      return (
        <rect
          x={s.x}
          y={s.y}
          width={s.w}
          height={s.h}
          rx={2}
          fill="none"
          stroke={c}
          strokeWidth={strokeW(s.style.size)}
        />
      );
    case "ellipse":
      return (
        <ellipse
          cx={s.x + s.w / 2}
          cy={s.y + s.h / 2}
          rx={s.w / 2}
          ry={s.h / 2}
          fill="none"
          stroke={c}
          strokeWidth={strokeW(s.style.size)}
        />
      );
    case "arrow": {
      const g = arrowGeom(s.x1, s.y1, s.x2, s.y2, s.style.size);
      return (
        <g>
          <line
            x1={s.x1}
            y1={s.y1}
            x2={g.bx}
            y2={g.by}
            stroke={c}
            strokeWidth={strokeW(s.style.size)}
            strokeLinecap="round"
          />
          <polygon points={g.head.map((p) => p.join(",")).join(" ")} fill={c} />
        </g>
      );
    }
    case "pen":
      return (
        <polyline
          points={pointsAttr(s.points)}
          fill="none"
          stroke={c}
          strokeWidth={strokeW(s.style.size)}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case "highlight":
      return (
        <polyline
          points={pointsAttr(s.points)}
          fill="none"
          stroke={c}
          strokeWidth={highlightW(s.style.size)}
          strokeLinecap="butt"
          strokeLinejoin="round"
          opacity={0.4}
        />
      );
    case "mosaic":
      return null; // 由 mask 层统一渲染
    case "text": {
      const fs = fontSize(s.style.size);
      return (
        <text
          x={s.x}
          y={s.y}
          fill={c}
          fontSize={fs}
          fontWeight={500}
          style={{ whiteSpace: "pre" }}
        >
          {s.text.split("\n").map((line, i) => (
            <tspan key={i} x={s.x} dy={i === 0 ? fs : fs * 1.3}>
              {line}
            </tspan>
          ))}
        </text>
      );
    }
    case "badge": {
      const r = badgeR(s.style.size);
      return (
        <g>
          <circle cx={s.x} cy={s.y} r={r} fill={c} />
          <text
            x={s.x}
            y={s.y}
            fill="#fff"
            fontSize={r * 1.15}
            fontWeight={600}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {s.n}
          </text>
        </g>
      );
    }
  }
}

export default function EditLayer(props: {
  shapes: Shape[];
  draft: Shape | null;
  selectedId: string | null;
  mosaicURL: string | null;
  winW: number;
  winH: number;
}) {
  const { shapes, draft, selectedId, mosaicURL, winW, winH } = props;
  const all = draft ? [...shapes, draft] : shapes;
  const mosaics = all.filter((s) => s.type === "mosaic");
  const selected = shapes.find((s) => s.id === selectedId);
  const bbox = selected ? shapeBBox(selected) : null;
  return (
    <svg
      className="pointer-events-none absolute inset-0"
      width={winW}
      height={winH}
      viewBox={`0 0 ${winW} ${winH}`}
    >
      {mosaics.length > 0 && mosaicURL && (
        <>
          <mask id="mj-mosaic-mask">
            <rect width={winW} height={winH} fill="black" />
            {mosaics.map((s) =>
              s.type === "mosaic" ? (
                <polyline
                  key={s.id}
                  points={pointsAttr(s.points)}
                  fill="none"
                  stroke="white"
                  strokeWidth={mosaicW(s.style.size)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null,
            )}
          </mask>
          <image
            href={mosaicURL}
            x={0}
            y={0}
            width={winW}
            height={winH}
            preserveAspectRatio="none"
            mask="url(#mj-mosaic-mask)"
          />
        </>
      )}
      {all.map((s) => (
        <g key={s.id}>
          <ShapeSvg s={s} />
        </g>
      ))}
      {bbox && (
        <rect
          x={bbox.x - 4}
          y={bbox.y - 4}
          width={bbox.w + 8}
          height={bbox.h + 8}
          fill="none"
          stroke="#0A84FF"
          strokeWidth={1}
          strokeDasharray="4 3"
        />
      )}
    </svg>
  );
}

/** 生成整屏马赛克图(逻辑尺寸;导出时按物理缩放绘制同一 canvas) */
export function makeMosaic(
  img: HTMLImageElement,
  logicalW: number,
  logicalH: number,
): { canvas: HTMLCanvasElement; url: string } {
  const BLOCK = 12;
  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(logicalW / BLOCK));
  small.height = Math.max(1, Math.round(logicalH / BLOCK));
  const sctx = small.getContext("2d")!;
  sctx.drawImage(img, 0, 0, small.width, small.height);
  const big = document.createElement("canvas");
  big.width = logicalW;
  big.height = logicalH;
  const bctx = big.getContext("2d")!;
  bctx.imageSmoothingEnabled = false;
  bctx.drawImage(small, 0, 0, big.width, big.height);
  return { canvas: big, url: big.toDataURL() };
}
