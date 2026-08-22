import type { ChangeEvent, PointerEvent } from "react";
import { Box } from "@mui/material";

type TextoProps = {
  color?: string;
  value?: string;
  selected?: boolean;
  cols?: number;
  rows?: number;
  onChange?: (value: string) => void;
};

function Texto({
  color = "#fff",
  value = "",
  selected = false,
  cols = 4,
  rows = 2,
  onChange,
}: TextoProps) {
  const size = Math.max(
    14,
    Math.min(120, Math.min(cols * 8, rows * 22)),
  );

  return (
    <Box
      component="textarea"
      value={value}
      readOnly={!selected}
      spellCheck={false}
      onPointerDown={(event: PointerEvent<HTMLTextAreaElement>) => {
        if (!selected) return;
        event.stopPropagation();
      }}
      onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
        onChange?.(event.target.value);
      }}
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        flex: 1,
        resize: "none",
        border: `1.5px solid ${color}`,
        backgroundColor: `${color}14`,
        color,
        caretColor: color,
        fontFamily: "ui-monospace, Menlo, monospace",
        fontSize: size,
        fontWeight: 600,
        lineHeight: 1.15,
        letterSpacing: 0.4,
        padding: "6px 8px",
        outline: "none",
        overflow: "hidden",
        cursor: selected ? "text" : "inherit",
      }}
    />
  );
}

export default Texto;
