import { useEffect, useState, type PointerEvent } from "react";
import { Box } from "@mui/material";
import { CLOCK_PAUSE, isClockPaused } from "../corredora";

type PausaProps = {
  color?: string;
  onToggle?: () => void;
};

function Pausa({ color = "#fff", onToggle }: PausaProps) {
  const [paused, setPaused] = useState(isClockPaused);

  useEffect(() => {
    function onPause(event: Event) {
      setPaused(Boolean((event as CustomEvent<boolean>).detail));
    }
    window.addEventListener(CLOCK_PAUSE, onPause);
    return () => window.removeEventListener(CLOCK_PAUSE, onPause);
  }, []);

  return (
    <Box
      onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        onToggle?.();
      }}
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        flex: 1,
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "10%",
        backgroundColor: paused ? `${color}40` : `${color}18`,
        color,
        cursor: "pointer",
        fontFamily: "ui-monospace, Menlo, monospace",
        userSelect: "none",
      }}
    >
      <Box
        sx={{
          width: "12%",
          height: "36%",
          minWidth: 5,
          minHeight: 12,
          backgroundColor: color,
        }}
      />
      <Box
        sx={{
          width: "12%",
          height: "36%",
          minWidth: 5,
          minHeight: 12,
          backgroundColor: color,
        }}
      />
      <Box
        sx={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 4,
          fontSize: 9,
          letterSpacing: 1.2,
          textAlign: "center",
          opacity: 0.7,
          pointerEvents: "none",
        }}
      >
        PAUSA
      </Box>
    </Box>
  );
}

export default Pausa;
