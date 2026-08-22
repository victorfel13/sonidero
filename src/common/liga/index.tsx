import type { PortDir, PortRef } from "../nodo";
import { pasoCount, type PasoDiv } from "../corredora";
import type { Ancla } from "../sample";

export type Liga = {
  id: string;
  from: PortRef;
  to: PortRef;
};

type AnchorItem = {
  id: string;
  kind: string;
  colStart: number;
  colEnd: number;
  rowStart: number;
  rowEnd: number;
  dispIn?: number;
  dispOut?: number;
  anchors?: Ancla[];
  pasoDiv?: PasoDiv;
};

type Side = "top" | "bottom" | "left" | "right";

type Anchor = {
  x: number;
  y: number;
  dir: PortDir;
  side: Side;
};

export function isWideItem(item: {
  kind: string;
  colStart: number;
  colEnd: number;
  rowStart: number;
  rowEnd: number;
}) {
  if (item.kind === "corredora" || item.kind === "cuadricula" || item.kind === "senal" || item.kind === "letra") {
    return true;
  }
  return item.colEnd - item.colStart > item.rowEnd - item.rowStart;
}

export function portAnchor(item: AnchorItem, port: PortRef): Anchor | null {
  if (item.id !== port.itemId) return null;

  const left = item.colStart - 1;
  const top = item.rowStart - 1;
  const width = item.colEnd - item.colStart;
  const height = item.rowEnd - item.rowStart;
  const wide = isWideItem(item);

  if (port.slot.startsWith("ancla:")) {
    const id = port.slot.slice("ancla:".length);
    const ancla = item.anchors?.find((entry) => entry.id === id);
    if (!ancla) return null;
    const start = item.dispIn ?? 0;
    const end = item.dispOut ?? 1;
    const t = Math.min(
      1,
      Math.max(0, (ancla.at - start) / Math.max(0.001, end - start)),
    );
    return {
      x: left + t * width,
      y: top,
      dir: "in",
      side: "top",
    };
  }

  if (port.slot.startsWith("paso:")) {
    if (item.kind !== "corredora") return null;
    const index = Number(port.slot.slice("paso:".length));
    const steps = pasoCount(width, item.pasoDiv ?? "semicorchea");
    if (!Number.isInteger(index) || index < 0 || index >= steps) return null;
    if (port.dir === "in") {
      return {
        x: left + ((index + 0.5) / steps) * width,
        y: top,
        dir: "in",
        side: "top",
      };
    }
    if (port.dir !== "out") return null;
    return {
      x: left + ((index + 0.5) / steps) * width,
      y: top + height,
      dir: "out",
      side: "bottom",
    };
  }

  if (port.slot.startsWith("cuad:")) {
    if (item.kind !== "cuadricula") return null;
    const row = Number(port.slot.slice("cuad:".length).split(":")[0]);
    const rows = Math.max(1, height);
    if (!Number.isInteger(row) || row < 0 || row >= rows) return null;
    const y = top + ((row + 0.5) / rows) * height;
    if (port.dir === "in") {
      return { x: left, y, dir: "in", side: "left" };
    }
    if (port.dir !== "out") return null;
    return { x: left + width, y, dir: "out", side: "right" };
  }

  if (port.dir === "in") {
    return wide
      ? { x: left, y: top + height / 2, dir: "in", side: "left" }
      : { x: left + width / 2, y: top, dir: "in", side: "top" };
  }

  return wide
    ? { x: left + width, y: top + height / 2, dir: "out", side: "right" }
    : { x: left + width / 2, y: top + height, dir: "out", side: "bottom" };
}

function control(anchor: Anchor, pull: number) {
  if (anchor.side === "left") return { x: anchor.x - pull, y: anchor.y };
  if (anchor.side === "right") return { x: anchor.x + pull, y: anchor.y };
  if (anchor.side === "top") return { x: anchor.x, y: anchor.y - pull };
  return { x: anchor.x, y: anchor.y + pull };
}

export function ligaPath(from: Anchor, to: Anchor) {
  const pull = Math.max(0.7, Math.hypot(to.x - from.x, to.y - from.y) * 0.4);
  const c1 = control(from, pull);
  const c2 = control(to, pull);
  return `M ${from.x} ${from.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${to.x} ${to.y}`;
}

export function ligaHitsRect(
  from: Anchor,
  to: Anchor,
  rect: { colStart: number; colEnd: number; rowStart: number; rowEnd: number },
) {
  const pull = Math.max(0.7, Math.hypot(to.x - from.x, to.y - from.y) * 0.4);
  const c1 = control(from, pull);
  const c2 = control(to, pull);
  const left = rect.colStart - 1;
  const top = rect.rowStart - 1;
  const right = rect.colEnd - 1;
  const bottom = rect.rowEnd - 1;
  for (let i = 0; i <= 12; i += 1) {
    const t = i / 12;
    const u = 1 - t;
    const x =
      u * u * u * from.x +
      3 * u * u * t * c1.x +
      3 * u * t * t * c2.x +
      t * t * t * to.x;
    const y =
      u * u * u * from.y +
      3 * u * u * t * c1.y +
      3 * u * t * t * c2.y +
      t * t * t * to.y;
    if (x >= left && x <= right && y >= top && y <= bottom) return true;
  }
  return false;
}
