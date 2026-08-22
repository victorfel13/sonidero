import { Box } from "@mui/material";

type CarcasaProps = {
  color?: string;
  selected?: boolean;
};

function Carcasa({ color = "#fff", selected = false }: CarcasaProps) {
  return (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        backgroundColor: color,
        border: selected ? "1.5px solid #fff" : `1.5px solid ${color}`,
        pointerEvents: "none",
      }}
    />
  );
}

export default Carcasa;
