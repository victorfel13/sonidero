import { Box } from "@mui/material";

type ZonaProps = {
  color?: string;
  selected?: boolean;
};

function Zona({ color = "#fff", selected = false }: ZonaProps) {
  return (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        border: `1.5px dashed ${color}`,
        backgroundColor: selected ? `${color}22` : `${color}0d`,
        pointerEvents: "none",
      }}
    />
  );
}

export default Zona;
