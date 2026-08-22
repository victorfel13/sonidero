import type { MouseEventHandler, PointerEventHandler } from "react";
import { Box, Button } from "@mui/material";

type PadsProps = {
  baseColor?: string;
  centerColor?: string;
  struck?: boolean;
  note?: string;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  onPointerDown?: PointerEventHandler<HTMLButtonElement>;
  onPointerUp?: PointerEventHandler<HTMLButtonElement>;
};

function Pads({
  baseColor = "#1a3d8f",
  centerColor = "#ff3d9a",
  struck = false,
  note,
  onClick,
  onPointerDown,
  onPointerUp,
}: PadsProps) {
  return (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        flex: 1,
        display: "flex",
      }}
    >
      <Button
        disableRipple
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        sx={{
          minWidth: 0,
          minHeight: 0,
          width: "100%",
          height: "100%",
          padding: 0,
          borderRadius: 0,
          backgroundColor: struck ? "transparent" : centerColor,
          border: "none",
          outline: "none",
          boxShadow: "none",
          position: "relative",
          "&:hover": {
            backgroundColor: struck ? "transparent" : centerColor,
          },
          "&:active": {
            backgroundColor: "transparent",
            "& .pad-dot": {
              backgroundColor: centerColor,
            },
          },
        }}
      >
        <Box
          className="pad-dot"
          sx={{
            width: 10,
            height: 10,
            borderRadius: "50%",
            backgroundColor: baseColor,
          }}
        />
        {note ? (
          <Box
            sx={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 4,
              fontSize: 10,
              letterSpacing: 0.8,
              fontFamily: "ui-monospace, Menlo, monospace",
              color: struck ? centerColor : baseColor,
              pointerEvents: "none",
            }}
          >
            {note}
          </Box>
        ) : null}
      </Button>
    </Box>
  );
}

export default Pads;
