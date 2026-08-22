import { useEffect, useRef, useState } from "react";
import { Box } from "@mui/material";
import { peekSampleVoice } from "../motorsample";

export type Ancla = { id: string; at: number; locked?: boolean; span?: number };
export type SampleMode = "play" | "chop" | "loop";
export type SampleFit = "tono" | "grilla";

export function anclaSlot(id: string) {
  return `ancla:${id}`;
}

export function parseAnclaSlot(slot: string) {
  if (!slot.startsWith("ancla:")) return null;
  return slot.slice(6);
}

type SampleProps = {
  id?: string;
  color?: string;
  open?: boolean;
  name?: string;
  peaks?: Float32Array | null;
  steps?: number;
  viewStart?: number;
  viewEnd?: number;
  anchors?: { id: string; t: number; locked?: boolean }[];
  mode?: SampleMode;
  onPick?: () => void;
  onZoom?: (at: number, factor: number) => void;
  onMoveAnchor?: (id: string, t: number) => void;
  onLockAnchor?: (id: string) => void;
};

const PERIOD = 120;
const MID = 20;
const AMP = 18;

function sampleLabel(name?: string) {
  if (!name) return "SMP";
  const base = name.replace(/\.[^.]+$/, "");
  if (!base) return "SMP";
  return base.length > 18 ? `${base.slice(0, 18).toUpperCase()}…` : base.toUpperCase();
}

function wavePath(peaks: Float32Array) {
  const count = Math.max(2, peaks.length);
  const top: string[] = [];
  const bot: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const x = (i / (count - 1)) * PERIOD;
    const peak = Math.min(1, peaks[i] ?? 0);
    top.push(`${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${(MID - peak * AMP).toFixed(2)}`);
    bot.push(`L ${x.toFixed(2)} ${(MID + peak * AMP).toFixed(2)}`);
  }
  bot.reverse();
  return `${top.join(" ")} ${bot.join(" ")} Z`;
}

function Sample({
  id,
  color = "#ab47bc",
  open = false,
  name,
  peaks,
  steps = 1,
  viewStart = 0,
  viewEnd = 1,
  anchors = [],
  mode = "play",
  onPick,
  onZoom,
  onMoveAnchor,
  onLockAnchor,
}: SampleProps) {
  const live = Boolean(name && peaks && peaks.length > 0);
  const boxRef = useRef<HTMLDivElement>(null);
  const onZoomRef = useRef(onZoom);
  onZoomRef.current = onZoom;
  const liveRef = useRef(live);
  liveRef.current = live;
  const [scan, setScan] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!id) {
      setScan(null);
      return;
    }
    const sampleId = id;
    const from = viewStart;
    const to = viewEnd;
    let frame = 0;
    function tick() {
      const voice = peekSampleVoice(sampleId);
      const head = voice?.head();
      setPlaying(Boolean(voice?.playing));
      if (head == null) setScan(null);
      else {
        setScan(
          Math.min(1, Math.max(0, (head - from) / Math.max(0.001, to - from))),
        );
      }
      frame = window.requestAnimationFrame(tick);
    }
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [id, viewStart, viewEnd]);

  useEffect(() => {
    const node = boxRef.current;
    if (!node) return;

    function onWheel(event: WheelEvent) {
      if (!liveRef.current || !onZoomRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = node.getBoundingClientRect();
      const at =
        rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0.5;
      onZoomRef.current(
        Math.min(1, Math.max(0, at)),
        event.deltaY > 0 ? 1.14 : 0.86,
      );
    }

    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);

  return (
    <Box
      ref={boxRef}
      onDoubleClick={(event) => {
        event.stopPropagation();
        onPick?.();
      }}
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        flex: 1,
        backgroundColor: open || playing ? `${color}40` : `${color}18`,
        position: "relative",
        overflow: "hidden",
        fontFamily: "ui-monospace, Menlo, monospace",
        color,
        cursor: "pointer",
        touchAction: "none",
      }}
    >
      {live ? (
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
            d={wavePath(peaks as Float32Array)}
            fill={`${color}99`}
            stroke={color}
            strokeWidth={1.2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </Box>
      ) : (
        <Box
          sx={{
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 0.5,
          }}
        >
          <Box sx={{ fontSize: 18, letterSpacing: 4 }}>SMP</Box>
          <Box sx={{ fontSize: 9, letterSpacing: 1.2, opacity: 0.7 }}>LOAD</Box>
        </Box>
      )}

      {live && scan != null ? (
        <Box
          sx={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: `${scan * 100}%`,
            width: 2,
            minWidth: 2,
            backgroundColor: color,
            opacity: 0.85,
            pointerEvents: "none",
          }}
        />
      ) : null}

      {live
        ? anchors
            .filter((ancla) => ancla.t >= 0 && ancla.t <= 1)
            .map((ancla) => (
              <Box
                key={ancla.id}
                onPointerDown={(event) => {
                  if (event.button === 2) {
                    event.preventDefault();
                    event.stopPropagation();
                    onLockAnchor?.(ancla.id);
                    return;
                  }
                  if (event.button !== 0) return;
                  event.stopPropagation();
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={(event) => {
                  if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
                    return;
                  }
                  const box = boxRef.current;
                  if (!box) return;
                  const rect = box.getBoundingClientRect();
                  const t =
                    rect.width > 0
                      ? (event.clientX - rect.left) / rect.width
                      : ancla.t;
                  onMoveAnchor?.(ancla.id, Math.min(1, Math.max(0, t)));
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onLockAnchor?.(ancla.id);
                }}
                title={ancla.locked ? "Fijada · clic derecho suelta" : "Clic derecho fija"}
                sx={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: `${ancla.t * 100}%`,
                  width: 14,
                  transform: "translateX(-50%)",
                  cursor: "ew-resize",
                  zIndex: 2,
                }}
              >
                <Box
                  sx={{
                    position: "absolute",
                    top: 0,
                    bottom: 0,
                    left: "50%",
                    width: 0,
                    borderLeft: `2px ${ancla.locked ? "solid" : "dashed"} ${color}`,
                    opacity: 0.9,
                    pointerEvents: "none",
                  }}
                />
                <Box
                  sx={{
                    position: "absolute",
                    top: 2,
                    left: "50%",
                    width: 8,
                    height: 8,
                    transform: "translateX(-50%)",
                    backgroundColor: ancla.locked ? color : "#111",
                    border: `1.5px solid ${color}`,
                    pointerEvents: "none",
                  }}
                />
              </Box>
            ))
        : null}

      {live ? (
        <Box
          sx={{
            position: "absolute",
            left: 6,
            right: 6,
            bottom: 4,
            fontSize: 9,
            letterSpacing: 1.2,
            opacity: 0.7,
            pointerEvents: "none",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {sampleLabel(name)} · {mode.toUpperCase()}
        </Box>
      ) : null}
    </Box>
  );
}

export default Sample;
