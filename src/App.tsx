import { Box } from "@mui/material";
import Instrument from "./common/instrument";

function App() {
  return (
    <Box
      sx={{
        width: "100%",
        height: "100svh",
        minHeight: 0,
        px: 1.5,
        pt: 1,
        pb: 1,
      }}
    >
      <Instrument />
    </Box>
  );
}

export default App;
