import type { PointerEvent } from "react";
import { Box } from "@mui/material";

type SenalProps = {
  color?: string;
  on?: boolean;
  onSend?: () => void;
  onRelease?: () => void;
};

function Senal({
  color = "#fff",
  on = false,
  onSend,
  onRelease,
}: SenalProps) {
  return (
    <Box
      onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        onSend?.();
      }}
      onPointerUp={(event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        onRelease?.();
      }}
      onPointerCancel={onRelease}
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        flex: 1,
        backgroundColor: on ? color : `${color}40`,
        cursor: "pointer",
      }}
    />
  );
}

export default Senal;
