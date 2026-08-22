import { useEffect, useState, type PointerEvent } from "react";
import { Box } from "@mui/material";
import { CLOCK_REC, isRecArmed } from "../corredora";

type RecProps = {
  color?: string;
  onToggle?: () => void;
};

function Rec({ color = "#f44336", onToggle }: RecProps) {
  const [armed, setArmed] = useState(isRecArmed);

  useEffect(() => {
    function onRec(event: Event) {
      setArmed(Boolean((event as CustomEvent<boolean>).detail));
    }
    window.addEventListener(CLOCK_REC, onRec);
    return () => window.removeEventListener(CLOCK_REC, onRec);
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
        backgroundColor: armed ? `${color}40` : `${color}18`,
        color,
        cursor: "pointer",
        fontFamily: "ui-monospace, Menlo, monospace",
        userSelect: "none",
      }}
    >
      <Box
        sx={{
          width: "32%",
          height: "32%",
          minWidth: 10,
          minHeight: 10,
          borderRadius: "50%",
          backgroundColor: color,
          boxShadow: armed ? `0 0 0 3px ${color}66` : "none",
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
        REC
      </Box>
    </Box>
  );
}

export default Rec;
