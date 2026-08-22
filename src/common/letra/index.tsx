import type { ChangeEvent, PointerEvent } from "react";
import { Box } from "@mui/material";

type LetraProps = {
  color?: string;
  value?: string;
  selected?: boolean;
  on?: boolean;
  cols?: number;
  rows?: number;
  onChange?: (value: string) => void;
  onSend?: () => void;
  onRelease?: () => void;
};

function isLight(color: string) {
  const hex = color.replace("#", "");
  if (hex.length !== 6) return color === "#fff" || color === "#ffffff";
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 186;
}

function Letra({
  color = "#fff",
  value = "",
  selected = false,
  on = false,
  cols = 3,
  rows = 3,
  onChange,
  onSend,
  onRelease,
}: LetraProps) {
  const letter = (value ?? "").slice(0, 1);
  const ink = on ? (isLight(color) ? "#111" : "#fff") : color;
  const size = Math.max(18, Math.min(cols, rows) * 22);

  return (
    <Box
      onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        if (selected) return;
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        onSend?.();
      }}
      onPointerUp={(event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        onRelease?.();
      }}
      onPointerCancel={onRelease}
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        flex: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: on ? color : `${color}40`,
        cursor: selected ? "text" : "pointer",
      }}
    >
      <Box
        component="input"
        value={letter}
        readOnly={!selected}
        maxLength={1}
        spellCheck={false}
        onPointerDown={(event: PointerEvent<HTMLInputElement>) => {
          if (!selected) return;
          event.stopPropagation();
        }}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          onChange?.(event.target.value.slice(-1).toUpperCase());
        }}
        sx={{
          width: "100%",
          height: "100%",
          minWidth: 0,
          minHeight: 0,
          border: "none",
          backgroundColor: "transparent",
          color: ink,
          caretColor: ink,
          fontFamily: "ui-monospace, Menlo, monospace",
          fontSize: size,
          fontWeight: 700,
          lineHeight: 1,
          textAlign: "center",
          textTransform: "uppercase",
          outline: "none",
          padding: 0,
          cursor: selected ? "text" : "inherit",
        }}
      />
    </Box>
  );
}

export default Letra;
