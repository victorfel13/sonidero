import type { PointerEvent } from "react";
import { Box } from "@mui/material";

export type PortDir = "in" | "out";

export type PortRef = {
  itemId: string;
  dir: PortDir;
  slot: string;
};

type NodoProps = {
  color: string;
  dir: PortDir;
  port: string;
  connected?: boolean;
  onPointerDown?: (event: PointerEvent<HTMLDivElement>) => void;
  sx?: object;
};

export function portKey(port: PortRef) {
  return `${port.itemId}:${port.dir}:${port.slot}`;
}

export function parsePort(value: string | undefined): PortRef | null {
  if (!value) return null;
  const [itemId, dir, ...rest] = value.split(":");
  const slot = rest.join(":");
  if (!itemId || (dir !== "in" && dir !== "out") || !slot) return null;
  return { itemId, dir, slot };
}

function Nodo({
  color,
  dir,
  port,
  connected = false,
  onPointerDown,
  sx,
}: NodoProps) {
  return (
    <Box
      data-port={port}
      data-port-dir={dir}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        event.preventDefault();
        onPointerDown?.(event);
      }}
      sx={{
        position: "absolute",
        width: 28,
        height: 28,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: "crosshair",
        zIndex: 4,
        pointerEvents: "auto",
        ...sx,
      }}
    >
      <Box
        sx={{
          width: 14,
          height: 14,
          border: `1.5px solid ${color}`,
          backgroundColor: connected || dir === "out" ? color : "#111",
          pointerEvents: "none",
        }}
      />
    </Box>
  );
}

export default Nodo;
