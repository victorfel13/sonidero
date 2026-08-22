import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Box } from "@mui/material";
import type { OndaWave } from "../motoronda";
import { peekSampleVoice } from "../motorsample";

export type DisplayWave = OndaWave | "sample";
export type KnobParam = "entrada" | "final" | "zoom";

export type DisplayMarker = {
  id: string;
  at: number;
};

export type DisplayLetter = {
  ch: string;
  color: string;
  on: boolean;
  col?: number;
  row?: number;
};

export type DisplayScope = {
  color: string;
  wave?: DisplayWave;
  open?: boolean;
  hz?: number;
  peaks?: Float32Array | null;
  scan?: number | null;
  sampleId?: string;
  viewStart?: number;
  viewEnd?: number;
  inAt?: number;
  outAt?: number;
  anchors?: number[];
  letters?: DisplayLetter[];
};

type DisplayProps = {
  color?: string;
  markers?: DisplayMarker[];
  scope?: DisplayScope | null;
  onMarkersChange?: (markers: DisplayMarker[]) => void;
  onAnchor?: (at: number) => void;
};

export const MIN_SPAN = 0.002;

export function clamp01(n: number) {
  return Math.min(1, Math.max(0, n));
}

export function knobToUnit(value: number) {
  return clamp01(value / 100);
}

export type SampleWindow = {
  start: number;
  end: number;
  zoom: number;
  viewStart: number;
  viewEnd: number;
  anchor: number;
};

export function sampleWindow(item: {
  dispIn?: number;
  dispOut?: number;
  dispZoom?: number;
  dispAnchor?: number;
}): SampleWindow {
  let start = clamp01(item.dispIn ?? 0.08);
  let end = clamp01(item.dispOut ?? 0.92);
  if (end < start) {
    const swap = start;
    start = end;
    end = swap;
  }
  if (end - start < MIN_SPAN) {
    end = Math.min(1, start + MIN_SPAN);
    start = Math.max(0, end - MIN_SPAN);
  }
  const zoom = clamp01(item.dispZoom ?? 0);
  const playSpan = end - start;
  const viewSpan = Math.max(playSpan, 1 - zoom * (1 - playSpan));
  const pivot = clamp01(item.dispAnchor ?? (start + end) / 2);
  let viewStart = pivot - viewSpan / 2;
  let viewEnd = pivot + viewSpan / 2;
  if (viewStart < 0) {
    viewStart = 0;
    viewEnd = Math.min(1, viewSpan);
  }
  if (viewEnd > 1) {
    viewEnd = 1;
    viewStart = Math.max(0, 1 - viewSpan);
  }
  return { start, end, zoom, viewStart, viewEnd, anchor: pivot };
}

export function viewAt(fileAt: number, win: SampleWindow) {
  const span = Math.max(0.001, win.viewEnd - win.viewStart);
  return clamp01((fileAt - win.viewStart) / span);
}

export function fileAt(view: number, win: SampleWindow) {
  return win.viewStart + clamp01(view) * (win.viewEnd - win.viewStart);
}

export function zoomSpan(
  start: number,
  end: number,
  pivot: number,
  factor: number,
) {
  const span = Math.max(MIN_SPAN, end - start);
  const next = Math.min(1, Math.max(MIN_SPAN, span * factor));
  const at = clamp01(pivot);
  const rel = span > 0 ? (at - start) / span : 0.5;
  let s = at - rel * next;
  let e = s + next;
  if (s < 0) {
    s = 0;
    e = next;
  }
  if (e > 1) {
    e = 1;
    s = Math.max(0, 1 - next);
  }
  return { dispIn: s, dispOut: e };
}

export function windowPatch(
  item: { dispIn?: number; dispOut?: number; dispZoom?: number; dispAnchor?: number },
  param: KnobParam,
  unit: number,
) {
  const win = sampleWindow(item);
  const t = clamp01(unit);
  if (param === "entrada") {
    return { dispIn: Math.min(t, Math.max(0, win.end - MIN_SPAN)) };
  }
  if (param === "final") {
    return { dispOut: Math.max(t, Math.min(1, win.start + MIN_SPAN)) };
  }
  const pivot = win.anchor;
  const span = (1 - t) * 1 + t * MIN_SPAN;
  return zoomSpan(0, 1, pivot, span);
}

export function knobParamLabel(param: KnobParam) {
  if (param === "final") return "Out";
  if (param === "zoom") return "Zoom";
  return "In";
}

const DEFAULT_MARKERS: DisplayMarker[] = [
  { id: "in", at: 0.08 },
  { id: "out", at: 0.92 },
];

const PERIOD = 80;
const MID = 20;
const AMP = 18;

function wavePath(wave: DisplayWave, peaks?: Float32Array | null) {
  if (wave === "square") {
    return `M 0 ${MID - AMP} H ${PERIOD / 2} V ${MID + AMP} H ${PERIOD} V ${MID - AMP}`;
  }
  if (wave === "sawtooth") {
    return `M 0 ${MID + AMP} L ${PERIOD} ${MID - AMP} L ${PERIOD} ${MID + AMP}`;
  }
  if (wave === "triangle") {
    return `M 0 ${MID} L ${PERIOD / 4} ${MID - AMP} L ${(PERIOD * 3) / 4} ${MID + AMP} L ${PERIOD} ${MID}`;
  }
  if (wave === "noise") {
    const pts: string[] = [];
    for (let i = 0; i <= 48; i += 1) {
      const x = (i / 48) * PERIOD;
      const n = ((i * 47 + 13) % 23) / 22;
      const y = MID + (n * 2 - 1) * AMP;
      pts.push(`${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`);
    }
    return pts.join(" ");
  }
  if (wave === "sample") {
    const count = peaks?.length || 32;
    const top: string[] = [];
    const bot: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const x = (i / Math.max(1, count - 1)) * PERIOD;
      const peak = Math.min(1, peaks?.[i] ?? 0.12);
      const yTop = MID - peak * AMP;
      const yBot = MID + peak * AMP;
      top.push(`${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${yTop.toFixed(2)}`);
      bot.push(`L ${x.toFixed(2)} ${yBot.toFixed(2)}`);
    }
    bot.reverse();
    return `${top.join(" ")} ${bot.join(" ")} Z`;
  }

  const pts: string[] = [];
  for (let i = 0; i <= 40; i += 1) {
    const x = (i / 40) * PERIOD;
    const y = MID + Math.sin((i / 40) * Math.PI * 2) * AMP;
    pts.push(`${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return pts.join(" ");
}

function Display({
  color = "#fff",
  markers,
  scope,
  onMarkersChange,
  onAnchor,
}: DisplayProps) {
  const screenRef = useRef<HTMLDivElement>(null);
  const dragId = useRef<string | null>(null);
  const [localMarkers, setLocalMarkers] = useState(DEFAULT_MARKERS);

  const current = markers ?? localMarkers;
  const live = scope != null;
  const ink = scope?.color ?? color;
  const d = live && scope.wave ? wavePath(scope.wave, scope.peaks) : "";
  const [head, setHead] = useState<number | null>(null);
  const inAt = scope?.inAt;
  const outAt = scope?.outAt;
  const anchors = scope?.anchors ?? [];
  const sampleInk = scope?.wave === "sample";
  const letterFeeds = scope?.letters ?? [];
  const letters = letterFeeds.filter((letter) => letter.on && letter.ch);
  const letterScreen = letterFeeds.length > 0 && !scope?.wave;
  const viewStart = scope?.viewStart ?? 0;
  const viewEnd = scope?.viewEnd ?? 1;
  const scan =
    head != null
      ? clamp01((head - viewStart) / Math.max(0.001, viewEnd - viewStart))
      : (scope?.scan ?? null);

  useEffect(() => {
    const sampleId = scope?.sampleId;
    if (!sampleId) {
      setHead(null);
      return;
    }
    let frame = 0;
    function tick() {
      if (!sampleId) return;
      setHead(peekSampleVoice(sampleId)?.head() ?? null);
      frame = window.requestAnimationFrame(tick);
    }
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [scope?.sampleId]);

  function setMarkers(next: DisplayMarker[]) {
    if (!markers) setLocalMarkers(next);
    onMarkersChange?.(next);
  }

  function atFromPoint(clientX: number) {
    const screen = screenRef.current;
    if (!screen) return 0;
    const rect = screen.getBoundingClientRect();
    return clamp01((clientX - rect.left) / rect.width);
  }

  function markerNear(clientX: number) {
    const at = atFromPoint(clientX);
    let closest: DisplayMarker | null = null;
    let best = 0.07;

    for (const marker of current) {
      if (marker.id !== "in" && marker.id !== "out") continue;
      const distance = Math.abs(marker.at - at);
      if (distance < best) {
        best = distance;
        closest = marker;
      }
    }

    return closest;
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    const marker = markerNear(event.clientX);
    if (!marker) return;

    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragId.current = marker.id;
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!dragId.current) return;

    const id = dragId.current;
    const at = atFromPoint(event.clientX);
    setMarkers(
      current.map((marker) => (marker.id === id ? { ...marker, at } : marker)),
    );
  }

  function onPointerUp() {
    dragId.current = null;
  }

  return (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        minHeight: 0,
        padding: 0,
      }}
    >
      <Box
        ref={screenRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onAnchor?.(atFromPoint(event.clientX));
        }}
        sx={{
          width: "100%",
          height: "100%",
          minHeight: 0,
          border: `1.5px solid ${ink}`,
          backgroundColor: "#050505",
          position: "relative",
          overflow: "hidden",
          touchAction: "none",
          cursor: "default",
        }}
      >
        {letterScreen ? (
          <Box
            sx={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 0.4,
              pointerEvents: "none",
              fontFamily: "ui-monospace, Menlo, monospace",
              fontWeight: 700,
              fontSize: 48,
              lineHeight: 1,
              letterSpacing: 2,
            }}
          >
            {letters.map((letter, index) => (
              <Box key={`${letter.ch}-${index}`} sx={{ color: letter.color }}>
                {letter.ch}
              </Box>
            ))}
          </Box>
        ) : null}

        {live && d ? (
          <Box
            component="svg"
            viewBox={`0 0 ${PERIOD} 40`}
            preserveAspectRatio="none"
            sx={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
            }}
          >
            <path
              d={d}
              fill={sampleInk ? `${ink}55` : "none"}
              stroke={ink}
              strokeWidth={1.4}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </Box>
        ) : null}

        {!letterScreen && inAt != null && outAt != null ? (
          <>
            <Box
              sx={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                width: `${Math.min(inAt, outAt) * 100}%`,
                backgroundColor: "rgba(0,0,0,0.55)",
                pointerEvents: "none",
              }}
            />
            <Box
              sx={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: `${Math.max(inAt, outAt) * 100}%`,
                right: 0,
                backgroundColor: "rgba(0,0,0,0.55)",
                pointerEvents: "none",
              }}
            />
          </>
        ) : null}

        {live && scan != null ? (
          <Box
            sx={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: `${scan * 100}%`,
              width: 2,
              minWidth: 2,
              backgroundColor: ink,
              pointerEvents: "none",
            }}
          />
        ) : null}

        {letterScreen
          ? null
          : current.map((marker) => (
          <Box
            key={marker.id}
            sx={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: `calc(${marker.at * 100}% - 4px)`,
              width: 8,
              cursor: "ew-resize",
              zIndex: 2,
              "&::after": {
                content: '""',
                position: "absolute",
                top: 0,
                bottom: 0,
                left: "50%",
                width: 0,
                borderLeft: `2px solid ${ink}`,
              },
            }}
          />
        ))}

        {anchors.map((at, index) => (
          <Box
            key={`ancla-${index}`}
            sx={{
              position: "absolute",
              top: 0,
              left: `${at * 100}%`,
              width: 0,
              height: 0,
              borderLeft: "5px solid transparent",
              borderRight: "5px solid transparent",
              borderTop: `8px solid ${ink}`,
              transform: "translateX(-50%)",
              pointerEvents: "none",
              zIndex: 3,
            }}
          />
        ))}
      </Box>
    </Box>
  );
}

export default Display;
