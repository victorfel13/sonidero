import type { PointerEvent } from "react";
import { Box } from "@mui/material";

export type PlayMode = "inicio" | "seguir";

type ParoProps = {
  color?: string;
  on?: boolean;
  mode?: PlayMode;
  onToggle?: () => void;
};

function Paro({
  color = "#fff",
  on = false,
  mode = "inicio",
  onToggle,
}: ParoProps) {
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
        backgroundColor: on ? `${color}40` : `${color}18`,
        color,
        cursor: "pointer",
        fontFamily: "ui-monospace, Menlo, monospace",
        userSelect: "none",
      }}
    >
      {on ? (
        <Box
          sx={{
            width: "28%",
            height: "28%",
            minWidth: 10,
            minHeight: 10,
            backgroundColor: color,
          }}
        />
      ) : (
        <Box
          sx={{
            width: 0,
            height: 0,
            borderTop: "9px solid transparent",
            borderBottom: "9px solid transparent",
            borderLeft: `16px solid ${color}`,
            marginLeft: "4px",
          }}
        />
      )}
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
        {on ? "STOP" : mode === "inicio" ? "INICIO" : "PLAY"}
      </Box>
    </Box>
  );
}

export default Paro;
