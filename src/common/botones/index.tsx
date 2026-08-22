import type { MouseEventHandler, ReactNode } from "react";
import { Box, Button } from "@mui/material";

type BotonProps = {
  color?: string;
  children?: ReactNode;
  filled?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
};

function Boton({
  color = "#fff",
  children,
  filled = true,
  onClick,
}: BotonProps) {
  return (
    <Button
      disableRipple
      onClick={onClick}
      sx={{
        minWidth: 0,
        width: "70%",
        maxWidth: 56,
        aspectRatio: "1 / 1",
        height: "auto",
        padding: 0,
        borderRadius: "22%",
        backgroundColor: filled ? color : "transparent",
        border: `1.5px solid ${color}`,
        color: filled ? "#111" : color,
        fontSize: 28,
        fontWeight: 200,
        lineHeight: 1,
        "&:hover": {
          backgroundColor: filled ? color : "transparent",
        },
        "&:active": {
          backgroundColor: "transparent",
          color: color,
          "& .boton-dot": {
            backgroundColor: color,
          },
        },
      }}
    >
      {children ?? (
        <Box
          className="boton-dot"
          sx={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            backgroundColor: filled ? "#111" : color,
          }}
        />
      )}
    </Button>
  );
}

export default Boton;
