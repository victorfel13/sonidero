import { Box } from "@mui/material";

type SegmentoProps = {
  color?: string;
  selected?: boolean;
};

function Segmento({ color = "#fff", selected = false }: SegmentoProps) {
  return (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        flex: 1,
        position: "relative",
        overflow: "hidden",
        backgroundColor: `${color}12`,
        border: selected ? "1.5px solid #fff" : `1.5px dashed ${color}`,
        fontFamily: "ui-monospace, Menlo, monospace",
        color,
        pointerEvents: "none",
      }}
    >
      <Box
        sx={{
          position: "absolute",
          left: "8%",
          right: "8%",
          top: "50%",
          height: 0,
          borderTop: `1.5px dashed ${color}`,
          opacity: 0.7,
          transform: "translateY(-50%)",
        }}
      />
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 11,
          letterSpacing: 2,
          textTransform: "uppercase",
          opacity: 0.85,
        }}
      >
        SEG
      </Box>
    </Box>
  );
}

export default Segmento;
