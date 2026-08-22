import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Box } from "@mui/material";

export type FadeingMode = "enviar" | "recibir";

type FadeingProps = {
  color?: string;
  mode?: FadeingMode;
  level?: number;
  horizontal?: boolean;
  onLevelChange?: (level: number) => void;
};

function clamp(n: number) {
  return Math.min(100, Math.max(0, n));
}

function Fadeing({
  color = "#ff3d9a",
  mode = "enviar",
  level,
  horizontal = false,
  onLevelChange,
}: FadeingProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const peak = useRef(0);
  const [localLevel, setLocalLevel] = useState(70);
  const sending = mode === "enviar";
  const controlled = level != null;
  const shown = controlled
    ? clamp(level)
    : sending
      ? localLevel
      : peak.current;
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!controlled) return;
    setLocalLevel(clamp(level ?? 0));
  }, [controlled, level]);

  useEffect(() => {
    if (sending || controlled) return;

    let frame = 0;

    function tick() {
      const spike = Math.random() < 0.1 ? 25 + Math.random() * 75 : Math.random() * 12;
      peak.current = Math.max(spike, peak.current * 0.86);
      setTick((n) => n + 1);
      frame = window.requestAnimationFrame(tick);
    }

    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [sending, controlled]);

  function levelFromPoint(clientX: number, clientY: number) {
    const track = trackRef.current;
    if (!track) return localLevel;
    const rect = track.getBoundingClientRect();
    if (horizontal) {
      if (rect.width <= 0) return localLevel;
      return clamp(((clientX - rect.left) / rect.width) * 100);
    }
    if (rect.height <= 0) return localLevel;
    return clamp(((rect.bottom - clientY) / rect.height) * 100);
  }

  function setSendLevel(next: number) {
    const value = Math.round(next);
    setLocalLevel(value);
    onLevelChange?.(value);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!sending || event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setSendLevel(levelFromPoint(event.clientX, event.clientY));
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!sending) return;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    setSendLevel(levelFromPoint(event.clientX, event.clientY));
  }

  return (
    <Box
      ref={trackRef}
      data-mode={mode}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        flex: 1,
        display: "flex",
        alignItems: horizontal ? "stretch" : "flex-end",
        justifyContent: "flex-start",
        cursor: sending ? (horizontal ? "ew-resize" : "ns-resize") : "grab",
        touchAction: sending ? "none" : "auto",
        userSelect: "none",
      }}
    >
      <Box
        sx={{
          width: horizontal ? `${shown}%` : "100%",
          height: horizontal ? "100%" : `${shown}%`,
          backgroundColor: color,
        }}
      />
    </Box>
  );
}

export default Fadeing;
