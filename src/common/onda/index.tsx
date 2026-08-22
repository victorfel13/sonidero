import { Box } from "@mui/material";
import type { OndaWave } from "../motoronda";

type OndaProps = {
  color?: string;
  open?: boolean;
  wave?: OndaWave;
};

export function waveLabel(wave: OndaWave) {
  if (wave === "square") return "SQR";
  if (wave === "sawtooth") return "SAW";
  if (wave === "triangle") return "TRI";
  if (wave === "noise") return "NOI";
  return "SIN";
}

function Onda({ color = "#00acc1", open = false, wave = "sine" }: OndaProps) {
  return (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        flex: 1,
        backgroundColor: open ? `${color}55` : `${color}22`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "ui-monospace, Menlo, monospace",
        fontSize: 18,
        letterSpacing: 4,
        color,
      }}
    >
      {waveLabel(wave)}
    </Box>
  );
}

export default Onda;
