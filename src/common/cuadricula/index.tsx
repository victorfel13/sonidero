import { Box } from "@mui/material";
import type { PointerEvent } from "react";

export type CuadDir = "derecha" | "izquierda" | "abajo" | "arriba";

export function fitCuadHits(
  hits: number[] | undefined,
  cols: number,
  rows: number,
) {
  const n = Math.max(1, cols) * Math.max(1, rows);
  return Array.from({ length: n }, (_, index) => {
    const value = hits?.[index];
    return typeof value === "number" && Number.isFinite(value) ? value : -1;
  });
}

export function cuadHasHits(hits: number[] | undefined) {
  return Boolean(hits?.some((value) => value >= 0));
}

export function cuadIndex(x: number, y: number, cols: number) {
  return y * Math.max(1, cols) + x;
}

export function cuadSlot(row: number) {
  return `cuad:${row}`;
}

export function parseCuadSlot(slot: string) {
  if (!slot.startsWith("cuad:")) return null;
  const row = Number(slot.slice(5).split(":")[0]);
  if (!Number.isInteger(row) || row < 0) return null;
  return row;
}

export function stepCuadCell(
  x: number,
  y: number,
  cols: number,
  rows: number,
  dir: CuadDir,
) {
  const w = Math.max(1, cols);
  const h = Math.max(1, rows);
  if (dir === "derecha") {
    const nextX = x + 1;
    if (nextX < w) return { x: nextX, y };
    return { x: 0, y: (y + 1) % h };
  }
  if (dir === "izquierda") {
    const nextX = x - 1;
    if (nextX >= 0) return { x: nextX, y };
    return { x: w - 1, y: (y - 1 + h) % h };
  }
  if (dir === "abajo") {
    const nextY = y + 1;
    if (nextY < h) return { x, y: nextY };
    return { x: (x + 1) % w, y: 0 };
  }
  const nextY = y - 1;
  if (nextY >= 0) return { x, y: nextY };
  return { x: (x - 1 + w) % w, y: h - 1 };
}

export function cuadHeadFromTick(
  tick: number,
  cols: number,
  rows: number,
  dir: CuadDir,
  span = 4,
) {
  const w = Math.max(1, cols);
  const h = Math.max(1, rows);
  const step = Math.max(1, span);
  const n = w * h;
  const slots = Math.max(1, Math.floor(n / step));
  const pulse = Math.floor(Math.max(0, tick) / step);
  const slot = ((pulse % slots) + slots) % slots;
  if (dir === "derecha") {
    const index = slot * step;
    return { x: index % w, y: Math.floor(index / w) % h };
  }
  if (dir === "izquierda") {
    const index = ((n - step - slot * step) % n + n) % n;
    return { x: index % w, y: Math.floor(index / w) % h };
  }
  if (dir === "abajo") {
    const index = slot * step;
    return { x: Math.floor(index / h) % w, y: index % h };
  }
  const index = ((n - step - slot * step) % n + n) % n;
  return { x: Math.floor(index / h) % w, y: index % h };
}

export function cellFromClock(
  cols: number,
  rows: number,
  angleUnit: number,
  radiusUnit = 1,
) {
  const w = Math.max(1, cols);
  const h = Math.max(1, rows);
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const t = ((angleUnit % 1) + 1) % 1;
  const reach = Math.min(1, Math.max(0, radiusUnit));
  const rx = Math.max(0, (w - 1) * 0.5 * reach);
  const ry = Math.max(0, (h - 1) * 0.5 * reach);
  const tau = Math.PI * 2;
  const x = Math.round(cx + Math.sin(t * tau) * rx);
  const y = Math.round(cy - Math.cos(t * tau) * ry);
  return {
    x: Math.min(w - 1, Math.max(0, x)),
    y: Math.min(h - 1, Math.max(0, y)),
  };
}

type CuadriculaProps = {
  color?: string;
  cols?: number;
  rows?: number;
  hits?: number[];
  dir?: CuadDir;
  span?: number;
  head?: { x: number; y: number } | null;
  onToggle?: (x: number, y: number) => void;
  erase?: boolean;
};

function Cuadricula({
  color = "#00acc1",
  cols = 4,
  rows = 4,
  hits,
  dir = "derecha",
  span = 4,
  head = null,
  onToggle,
  erase = false,
}: CuadriculaProps) {
  const w = Math.max(1, cols);
  const h = Math.max(1, rows);
  const lane = fitCuadHits(hits, w, h);
  const beat = Math.max(1, span);
  const vertical = dir === "abajo" || dir === "arriba";

  function onCellDown(
    event: PointerEvent<HTMLDivElement>,
    x: number,
    y: number,
  ) {
    if (event.button !== 0) return;
    event.stopPropagation();
    onToggle?.(x, y);
  }

  function onCellEnter(
    event: PointerEvent<HTMLDivElement>,
    x: number,
    y: number,
  ) {
    if (!erase || event.buttons !== 1) return;
    onToggle?.(x, y);
  }

  return (
    <Box
      title={dir}
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        flex: 1,
        position: "relative",
        display: "grid",
        gridTemplateColumns: `repeat(${w}, 1fr)`,
        gridTemplateRows: `repeat(${h}, 1fr)`,
        backgroundColor: "transparent",
      }}
    >
      {lane.map((value, index) => {
        const x = index % w;
        const y = Math.floor(index / w);
        const painted = value >= 0;
        const fill = painted ? Math.max(18, value * 100) : 0;
        return (
          <Box
            key={index}
            onPointerDown={(event) => onCellDown(event, x, y)}
            onPointerEnter={(event) => onCellEnter(event, x, y)}
            sx={{
              minWidth: 0,
              minHeight: 0,
              display: "flex",
              alignItems: "flex-end",
              cursor: "pointer",
            }}
          >
            <Box
              sx={{
                width: "100%",
                height: fill > 0 ? `${fill}%` : 0,
                backgroundColor: painted ? color : "transparent",
                opacity: painted ? 0.4 + value * 0.25 : 1,
                pointerEvents: "none",
              }}
            />
          </Box>
        );
      })}
      {head != null ? (
        <Box
          sx={{
            position: "absolute",
            left: `${(head.x / w) * 100}%`,
            top: `${(head.y / h) * 100}%`,
            width: `${((vertical ? 1 : Math.min(beat, w - head.x)) / w) * 100}%`,
            height: `${((vertical ? Math.min(beat, h - head.y) : 1) / h) * 100}%`,
            backgroundColor: `${color}40`,
            boxShadow: `inset 0 0 0 1.5px ${color}73`,
            pointerEvents: "none",
          }}
        />
      ) : null}
    </Box>
  );
}

export default Cuadricula;
