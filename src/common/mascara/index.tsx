import { Box } from "@mui/material";

type MascaraProps = {
  color?: string;
  selected?: boolean;
  sealed?: boolean;
};

function Mascara({
  color = "#fff",
  selected = false,
  sealed = false,
}: MascaraProps) {
  return (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        backgroundColor: color,
        border: selected ? "1.5px solid #fff" : `1.5px solid ${color}`,
        boxShadow: sealed ? `inset 0 0 0 2px rgba(0,0,0,0.35)` : "none",
        pointerEvents: "none",
      }}
    />
  );
}

export default Mascara;
