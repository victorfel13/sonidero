import type { ReactNode } from "react";
import { Box } from "@mui/material";
import type { ItemKind } from "../item";

function Glyph({ d, extra }: { d?: string; extra?: ReactNode }) {
  return (
    <Box
      component="svg"
      viewBox="0 0 24 24"
      sx={{ width: 16, height: 16, display: "block" }}
    >
      {d ? (
        <path
          d={d}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
      {extra}
    </Box>
  );
}

export function KindIcon({ kind }: { kind: ItemKind }) {
  if (kind === "pad") {
    return <Glyph d="M6 6 H18 V18 H6 Z" />;
  }
  if (kind === "knob") {
    return (
      <Glyph
        extra={
          <>
            <circle
              cx="12"
              cy="12"
              r="7"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            />
            <path
              d="M12 5 V10"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </>
        }
      />
    );
  }
  if (kind === "fadeing") {
    return <Glyph d="M12 4 V20 M8 16 H16" />;
  }
  if (kind === "paro") {
    return <Glyph d="M8 6 L19 12 L8 18 Z" />;
  }
  if (kind === "pausa") {
    return <Glyph d="M8 6 H11 V18 H8 Z M13 6 H16 V18 H13 Z" />;
  }
  if (kind === "rec") {
    return (
      <Glyph
        extra={
          <circle
            cx="12"
            cy="12"
            r="6"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.7"
          />
        }
      />
    );
  }
  if (kind === "display") {
    return <Glyph d="M4 7 H20 V17 H4 Z M8 12 H16" />;
  }
  if (kind === "corredora") {
    return <Glyph d="M4 12 H20 M7 9 V15 M12 9 V15 M17 9 V15" />;
  }
  if (kind === "onda") {
    return <Glyph d="M3 12 Q7 4 11 12 T19 12" />;
  }
  if (kind === "sample") {
    return <Glyph d="M4 12 L8 6 L12 18 L16 8 L20 12" />;
  }
  if (kind === "segmento") {
    return <Glyph d="M5 8 H10 M14 8 H19 M5 16 H19" />;
  }
  if (kind === "cuadricula") {
    return <Glyph d="M5 5 H19 V19 H5 Z M5 12 H19 M12 5 V19" />;
  }
  if (kind === "senal") {
    return (
      <Glyph
        extra={
          <rect
            x="6"
            y="6"
            width="12"
            height="12"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.7"
          />
        }
      />
    );
  }
  if (kind === "letra") {
    return <Glyph d="M6 18 L12 6 L18 18 M9 13 H15" />;
  }
  if (kind === "texto") {
    return <Glyph d="M6 7 H18 M12 7 V18" />;
  }
  if (kind === "zona") {
    return (
      <Glyph
        extra={
          <rect
            x="5"
            y="5"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeDasharray="3 2"
          />
        }
      />
    );
  }
  if (kind === "carcasa") {
    return (
      <Glyph
        extra={
          <rect
            x="5"
            y="5"
            width="14"
            height="14"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.7"
          />
        }
      />
    );
  }
  if (kind === "mascara") {
    return (
      <Glyph
        extra={
          <rect
            x="5"
            y="5"
            width="14"
            height="14"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeDasharray="3 2"
          />
        }
      />
    );
  }
  return <Glyph d="M5 5 H19 V19 H5 Z" />;
}
