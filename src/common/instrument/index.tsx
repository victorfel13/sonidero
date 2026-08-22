import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { Box, Divider, Menu, MenuItem } from "@mui/material";
import Item, { isTapeKind, type ItemKind, type ItemRect } from "../item";
import type { KnobMode, KnobRole } from "../knobs";
import type { FadeingMode } from "../faders";
import {
  PASO_GATE,
  PASO_PLAY,
  PASO_STOP,
  BPM_DEFAULT,
  CELLS_PER_BAR,
  CELLS_PER_BEAT,
  CLOCK_TICK,
  resetClockTick,
  startMasterClock,
  stopMasterClock,
  resumeMasterClock,
  toggleMasterPause,
  toggleRecArmed,
  isRecArmed,
  setMasterBpm,
  clampBpm,
  formatBpm,
  parseBpm,
  parsePasoSlot,
  pasoSlot,
  fitPasoLane,
  laneHasHits,
  pasoStepsOf,
  pasoDivCells,
  type PasoDir,
  type PasoDiv,
  type PasoIo,
  type PasoMode,
} from "../corredora";
import {
  cellFromClock,
  cuadHeadFromTick,
  cuadIndex,
  cuadSlot,
  fitCuadHits,
  parseCuadSlot,
  stepCuadCell,
  type CuadDir,
} from "../cuadricula";
import { ligaHitsRect, ligaPath, portAnchor, type Liga } from "../liga";
import { parsePort, portKey, type PortRef } from "../nodo";
import {
  closeSample,
  decodeSampleFile,
  dropAllSampleVoices,
  dropMissingSampleVoices,
  dropSampleVoice,
  getAudioContext,
  getSampleVoice,
  killAllAudio,
  loadSample,
  cropSampleBuffer,
  copySampleRange,
  eraseSampleBuffer,
  shiftSampleBuffer,
  peekSampleVoice,
  restoreSampleBuffers,
  resumeAudioContext,
  runSample,
  snapshotSampleBuffers,
  stopSample,
  cueSample,
  unitToRate,
  widthToRate,
  makeSilence,
  fitBufferToSeconds,
  concatAudio,
  onSampleEnded,
} from "../motorsample";
import {
  fileAt,
  knobToUnit,
  sampleWindow,
  viewAt,
  zoomSpan,
  type DisplayScope,
  type KnobParam,
} from "../display";
import {
  closeOsc,
  dropAllOscVoices,
  dropMissingOscVoices,
  dropOscVoice,
  fadeToLevel,
  getOscVoice,
  knobToHz,
  openOsc,
  peekOscVoice,
  strikeOsc,
  type OndaHit,
  type OndaWave,
} from "../motoronda";
import { noteHz, notesInOctave, noteShiftOct } from "../notas";
import { anclaSlot, parseAnclaSlot, type Ancla, type SampleFit, type SampleMode } from "../sample";
import { KindIcon } from "../iconos";
import type { PlayMode } from "../paro";
import {
  decodeAudioBuffer,
  encodeAudioBuffer,
  readSavedBoard,
  writeSavedBoard,
} from "../archivo";

const COLS = 256;
const ROWS = 256;
const CELL = 40;
const WORLD_W = COLS * CELL;
const WORLD_H = ROWS * CELL;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 2;

const PALETTE = [
  "#ff3d9a",
  "#4caf50",
  "#f44336",
  "#ff9800",
  "#ab47bc",
  "#00acc1",
  "#fbc02d",
  "#3f51b5",
  "#ffffff",
];

function randomPaletteColor(except?: Iterable<string>) {
  const skip = new Set(except);
  const pool = PALETTE.filter((color) => !skip.has(color));
  const bag = pool.length > 0 ? pool : PALETTE;
  return bag[Math.floor(Math.random() * bag.length)];
}

type KindChoice = {
  key: string;
  id: ItemKind;
  label: string;
  wave?: OndaWave;
};

const CONTROLS: KindChoice[] = [
  { key: "pad", id: "pad", label: "Pad" },
  { key: "knob", id: "knob", label: "Knob" },
  { key: "fadeing", id: "fadeing", label: "Fade" },
  { key: "paro", id: "paro", label: "Play" },
  { key: "pausa", id: "pausa", label: "Pausa" },
  { key: "rec", id: "rec", label: "Rec" },
];

const DEVICES: KindChoice[] = [
  { key: "display", id: "display", label: "Disp" },
  { key: "corredora", id: "corredora", label: "Paso" },
  { key: "onda", id: "onda", label: "Sint" },
  { key: "sample", id: "sample", label: "Sample" },
  { key: "cuadricula", id: "cuadricula", label: "Cuad" },
  { key: "senal", id: "senal", label: "Señal" },
  { key: "letra", id: "letra", label: "Letra" },
];

const MARKS: KindChoice[] = [
  { key: "texto", id: "texto", label: "Texto" },
  { key: "zona", id: "zona", label: "Zona" },
  { key: "carcasa", id: "carcasa", label: "Carcasa" },
];

const TAPE_TOOLS: KindChoice[] = [
  { key: "segmento", id: "segmento", label: "Seg" },
];

const KINDS: KindChoice[] = [...CONTROLS, ...DEVICES, ...MARKS, ...TAPE_TOOLS];

const KIND_SPAN: Record<ItemKind, [number, number]> = {
  pad: [4, 5],
  knob: [6, 6],
  fadeing: [3, 6],
  paro: [3, 3],
  pausa: [3, 3],
  rec: [3, 3],
  display: [7, 7],
  corredora: [16, 2],
  onda: [7, 7],
  sample: [32, 5],
  segmento: [4, 5],
  cuadricula: [8, 8],
  senal: [3, 3],
  letra: [3, 3],
  texto: [4, 2],
  zona: [8, 6],
  carcasa: [8, 6],
  mascara: [2, 2],
};

type BoardMenu =
  | { type: "item"; id: string; x: number; y: number; at?: number }
  | { type: "spawn"; x: number; y: number; rect: ItemRect };

type Cell = { col: number; row: number };
type BoardTool = "cut" | "erase" | "knife" | "mask";

function ToolButton({
  active,
  label,
  onClick,
  children,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Box
      component="button"
      title={label}
      onClick={onClick}
      sx={{
        width: "100%",
        minWidth: 0,
        padding: "2px 0 0",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 0.35,
        color: active ? "#fff" : "rgba(255,255,255,0.88)",
        backgroundColor: "transparent",
        border: "none",
        borderBottom: active ? "1px solid #fff" : "1px solid transparent",
        cursor: "pointer",
      }}
    >
      <Box
        sx={{
          width: 26,
          height: 26,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          opacity: active ? 1 : 0.85,
        }}
      >
        {children}
      </Box>
      <Box
        sx={{
          fontSize: 8,
          fontWeight: 600,
          letterSpacing: 0.3,
          textTransform: "uppercase",
          fontFamily: "ui-monospace, Menlo, monospace",
          lineHeight: 1,
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </Box>
    </Box>
  );
}

type BoardItem = ItemRect & {
  id: string;
  color: string;
  kind: ItemKind;
  knobMode: KnobMode;
  fadeMode: FadeingMode;
  pasoMode: PasoMode;
  pasoDir: PasoDir;
  pasoRun: number;
  pasoIo: PasoIo;
  pasoDiv: PasoDiv;
  pasoHits: number[];
  cuadHits: number[];
  cuadDir: CuadDir;
  cuadDiv: PasoDiv;
  ondaWave: OndaWave;
  ondaHit: OndaHit;
  knobValue: number;
  fadeValue: number;
  padNote: number;
  sampleName?: string;
  knobParam: KnobParam;
  knobRole: KnobRole;
  labelText: string;
  dispIn: number;
  dispOut: number;
  dispZoom: number;
  anchors: Ancla[];
  sampleMode: SampleMode;
  sampleFit: SampleFit;
  tapeCols?: number;
  playOn: boolean;
  playMode: PlayMode;
  groupId?: string;
  masked: boolean;
  maskHost?: string;
  maskIds?: string[];
  sealed: boolean;
};

type HistorySnap = {
  items: BoardItem[];
  ligas: Liga[];
  buffers: Map<string, { name: string; buffer: AudioBuffer }>;
};

type ClipboardSnap = {
  items: BoardItem[];
  buffers: Map<string, { name: string; buffer: AudioBuffer }>;
};

const HISTORY_MAX = 80;

type MovePart = ItemRect & { id: string; kind: string };

type MoveDrag = {
  id: string;
  grabCol: number;
  grabRow: number;
  width: number;
  height: number;
  group: MovePart[];
};

type ResizeEdge = "n" | "s" | "e" | "w" | "se";

type ResizeDrag = {
  id: string;
  colStart: number;
  rowStart: number;
  colEnd: number;
  rowEnd: number;
  edge?: ResizeEdge;
  tapeCols?: number;
  lockPitch?: boolean;
};

function boardItem(
  id: string,
  kind: ItemKind,
  color: string,
  rect: ItemRect,
  extra: Partial<
    Pick<
      BoardItem,
      "pasoMode" | "pasoDir" | "pasoIo" | "pasoDiv" | "pasoHits" | "cuadHits" | "cuadDir" | "cuadDiv" | "ondaWave" | "ondaHit" | "knobValue" | "fadeValue" | "padNote" | "sampleName" | "knobParam" | "knobRole" | "anchors" | "sampleMode" | "sampleFit" | "tapeCols" | "labelText" | "playMode" | "groupId" | "masked" | "maskHost" | "maskIds" | "sealed"
    >
  > = {},
): BoardItem {
  return {
    id,
    kind,
    color,
    knobMode: "absoluto",
    fadeMode: "enviar",
    pasoMode: extra.pasoMode ?? "loop",
    pasoDir: extra.pasoDir ?? "adelante",
    pasoRun: 0,
    pasoIo: extra.pasoIo ?? "enviar",
    pasoDiv: extra.pasoDiv ?? "negra",
    pasoHits: extra.pasoHits ?? [],
    cuadHits: extra.cuadHits ?? [],
    cuadDir: extra.cuadDir ?? "derecha",
    cuadDiv: extra.cuadDiv ?? "negra",
    ondaWave: extra.ondaWave ?? "sine",
    ondaHit: extra.ondaHit ?? "sostener",
    knobValue: extra.knobValue ?? 50,
    fadeValue: extra.fadeValue ?? 70,
    padNote: extra.padNote ?? 48,
    sampleName: extra.sampleName,
    knobParam: extra.knobParam ?? "entrada",
    knobRole: extra.knobRole ?? "motor",
    labelText:
      extra.labelText ??
      (kind === "texto" ? "Aa" : kind === "letra" ? "A" : ""),
    dispIn: kind === "sample" ? 0 : 0.08,
    dispOut: kind === "sample" ? 1 : 0.92,
    dispZoom: 0,
    anchors: extra.anchors ?? [],
    sampleMode: extra.sampleMode ?? "play",
    sampleFit: extra.sampleFit ?? "tono",
    tapeCols:
      extra.tapeCols ??
      (kind === "sample" ? rect.colEnd - rect.colStart : undefined),
    playOn: false,
    playMode: extra.playMode ?? "inicio",
    groupId: extra.groupId,
    masked: extra.masked ?? false,
    maskHost: extra.maskHost,
    maskIds: extra.maskIds,
    sealed: extra.sealed ?? false,
    ...rect,
  };
}

function lastAnchorAt(anchors?: Ancla[]) {
  return anchors?.at(-1)?.at;
}

function modeOfSample(item: Pick<BoardItem, "sampleMode">) {
  return item.sampleMode ?? "play";
}

function hitsLane(length: number, on: number[]) {
  const hits = new Set(on);
  return Array.from({ length }, (_, index) => (hits.has(index) ? 1 : -1));
}

function demoCuadHits(cols = 8, rows = 8) {
  return Array.from({ length: cols * rows }, (_, index) => {
    const x = index % cols;
    const y = Math.floor(index / cols);
    return y === 0 || x === 0 ? 1 : -1;
  });
}

const HH_PASO = "hh-paso";
const SNR_PASO = "snr-paso";
const KICK_PASO = "kick-paso";
const HH_ONDA = "hh-onda";
const SNR_ONDA = "snr-onda";
const KICK_ONDA = "kick-onda";
const HH_FADE = "hh-fade";
const SNR_FADE = "snr-fade";
const KICK_FADE = "kick-fade";
const KICK_PITCH = "kick-pitch";
const GATE_PAD = "gate-pad";
const SCOPE_DISP = "scope-disp";
const TAPE_SAMPLE = "tape-sample";
const IN_KNOB = "in-knob";
const OUT_KNOB = "out-knob";
const ZOOM_KNOB = "zoom-knob";
const DEMO_PASO = "demo-paso";
const DEMO_SENAL = "demo-senal";
const DEMO_CUAD = "demo-cuad";
const DEMO_ONDA = "demo-onda";
const DEMO_FADE = "demo-fade";
const DEMO_TEXT = "demo-text";

const START_ITEMS: BoardItem[] = [
  boardItem(
    HH_PASO,
    "corredora",
    "#00acc1",
    { colStart: 3, colEnd: 19, rowStart: 2, rowEnd: 4 },
    {
      pasoMode: "loop",
      pasoIo: "enviar",
      pasoDiv: "semicorchea",
      pasoHits: hitsLane(16, [2, 6, 10, 14]),
      labelText: "HH",
    },
  ),
  boardItem(
    SNR_PASO,
    "corredora",
    "#ff9800",
    { colStart: 3, colEnd: 19, rowStart: 4, rowEnd: 6 },
    {
      pasoMode: "loop",
      pasoIo: "enviar",
      pasoDiv: "semicorchea",
      pasoHits: hitsLane(16, [4, 12]),
      labelText: "SNR",
    },
  ),
  boardItem(
    KICK_PASO,
    "corredora",
    "#ff3d9a",
    { colStart: 3, colEnd: 19, rowStart: 6, rowEnd: 8 },
    {
      pasoMode: "loop",
      pasoIo: "enviar",
      pasoDiv: "semicorchea",
      pasoHits: hitsLane(16, [0, 4, 8, 12]),
      labelText: "KICK",
    },
  ),
  boardItem(
    HH_ONDA,
    "onda",
    "#00acc1",
    { colStart: 21, colEnd: 27, rowStart: 2, rowEnd: 8 },
    { ondaWave: "noise", ondaHit: "golpe", labelText: "HH" },
  ),
  boardItem(
    HH_FADE,
    "fadeing",
    "#00acc1",
    { colStart: 27, colEnd: 30, rowStart: 2, rowEnd: 8 },
    { fadeValue: 28, labelText: "HH" },
  ),
  boardItem(
    SNR_ONDA,
    "onda",
    "#ff9800",
    { colStart: 21, colEnd: 27, rowStart: 8, rowEnd: 14 },
    { ondaWave: "square", ondaHit: "golpe", labelText: "SNR" },
  ),
  boardItem(
    SNR_FADE,
    "fadeing",
    "#ff9800",
    { colStart: 27, colEnd: 30, rowStart: 8, rowEnd: 14 },
    { fadeValue: 48, labelText: "SNR" },
  ),
  boardItem(
    KICK_ONDA,
    "onda",
    "#ff3d9a",
    { colStart: 21, colEnd: 28, rowStart: 14, rowEnd: 21 },
    { ondaWave: "sine", ondaHit: "golpe", labelText: "KICK" },
  ),
  boardItem(
    KICK_PITCH,
    "knob",
    "#ff3d9a",
    { colStart: 28, colEnd: 33, rowStart: 14, rowEnd: 19 },
    { knobValue: 8, labelText: "Tono" },
  ),
  boardItem(
    KICK_FADE,
    "fadeing",
    "#ff3d9a",
    { colStart: 33, colEnd: 36, rowStart: 14, rowEnd: 21 },
    { fadeValue: 82, labelText: "Kick" },
  ),
  boardItem(
    GATE_PAD,
    "pad",
    "#ff3d9a",
    { colStart: 3, colEnd: 7, rowStart: 9, rowEnd: 14 },
    { labelText: "Pad" },
  ),
  boardItem(SCOPE_DISP, "display", "#00acc1", {
    colStart: 8,
    colEnd: 15,
    rowStart: 9,
    rowEnd: 16,
  }, { labelText: "Disp" }),
  boardItem(TAPE_SAMPLE, "sample", "#ab47bc", {
    colStart: 3,
    colEnd: 35,
    rowStart: 17,
    rowEnd: 22,
  }, { labelText: "Sample" }),
  boardItem(
    IN_KNOB,
    "knob",
    "#ab47bc",
    { colStart: 36, colEnd: 42, rowStart: 17, rowEnd: 23 },
    { knobValue: 50, labelText: "In" },
  ),
  boardItem(
    OUT_KNOB,
    "knob",
    "#ab47bc",
    { colStart: 42, colEnd: 48, rowStart: 17, rowEnd: 23 },
    { knobValue: 50, labelText: "Out" },
  ),
  boardItem(
    ZOOM_KNOB,
    "knob",
    "#ab47bc",
    { colStart: 48, colEnd: 54, rowStart: 17, rowEnd: 23 },
    { knobValue: 50, labelText: "Zoom" },
  ),
  boardItem(
    DEMO_TEXT,
    "texto",
    "#7c4dff",
    { colStart: 3, colEnd: 15, rowStart: 24, rowEnd: 26 },
    { labelText: "Paso → Señal → Cuad" },
  ),
  boardItem(
    DEMO_PASO,
    "corredora",
    "#7c4dff",
    { colStart: 3, colEnd: 19, rowStart: 26, rowEnd: 28 },
    {
      pasoMode: "loop",
      pasoIo: "enviar",
      pasoDiv: "negra",
      pasoHits: hitsLane(4, [0, 1, 2, 3]),
      labelText: "PULSO",
    },
  ),
  boardItem(
    DEMO_SENAL,
    "senal",
    "#7c4dff",
    { colStart: 20, colEnd: 23, rowStart: 26, rowEnd: 29 },
    { labelText: "Señal" },
  ),
  boardItem(
    DEMO_CUAD,
    "cuadricula",
    "#7c4dff",
    { colStart: 3, colEnd: 11, rowStart: 29, rowEnd: 37 },
    { cuadHits: demoCuadHits(), cuadDir: "derecha", cuadDiv: "negra", labelText: "Cuad" },
  ),
  boardItem(
    DEMO_ONDA,
    "onda",
    "#7c4dff",
    { colStart: 12, colEnd: 19, rowStart: 29, rowEnd: 36 },
    { ondaWave: "square", ondaHit: "golpe", labelText: "Caja" },
  ),
  boardItem(
    DEMO_FADE,
    "fadeing",
    "#7c4dff",
    { colStart: 19, colEnd: 22, rowStart: 29, rowEnd: 36 },
    { fadeValue: 52, labelText: "Caja" },
  ),
];

const START_LIGAS: Liga[] = [
  {
    id: "liga-hh-paso",
    from: { itemId: HH_PASO, dir: "out", slot: "main" },
    to: { itemId: HH_ONDA, dir: "in", slot: "main" },
  },
  {
    id: "liga-hh-fade",
    from: { itemId: HH_FADE, dir: "out", slot: "main" },
    to: { itemId: HH_ONDA, dir: "in", slot: "main" },
  },
  {
    id: "liga-snr-paso",
    from: { itemId: SNR_PASO, dir: "out", slot: "main" },
    to: { itemId: SNR_ONDA, dir: "in", slot: "main" },
  },
  {
    id: "liga-snr-fade",
    from: { itemId: SNR_FADE, dir: "out", slot: "main" },
    to: { itemId: SNR_ONDA, dir: "in", slot: "main" },
  },
  {
    id: "liga-kick-paso",
    from: { itemId: KICK_PASO, dir: "out", slot: "main" },
    to: { itemId: KICK_ONDA, dir: "in", slot: "main" },
  },
  {
    id: "liga-kick-fade",
    from: { itemId: KICK_FADE, dir: "out", slot: "main" },
    to: { itemId: KICK_ONDA, dir: "in", slot: "main" },
  },
  {
    id: "liga-kick-pitch",
    from: { itemId: KICK_PITCH, dir: "out", slot: "main" },
    to: { itemId: KICK_ONDA, dir: "in", slot: "main" },
  },
  {
    id: "liga-pad-kick",
    from: { itemId: GATE_PAD, dir: "out", slot: "main" },
    to: { itemId: KICK_ONDA, dir: "in", slot: "main" },
  },
  {
    id: "liga-kick-disp",
    from: { itemId: KICK_ONDA, dir: "out", slot: "main" },
    to: { itemId: SCOPE_DISP, dir: "in", slot: "main" },
  },
  {
    id: "liga-demo-paso-senal",
    from: { itemId: DEMO_PASO, dir: "out", slot: "main" },
    to: { itemId: DEMO_SENAL, dir: "in", slot: "main" },
  },
  {
    id: "liga-demo-paso-cuad",
    from: { itemId: DEMO_PASO, dir: "out", slot: "main" },
    to: { itemId: DEMO_CUAD, dir: "in", slot: "main" },
  },
  {
    id: "liga-demo-senal-onda",
    from: { itemId: DEMO_SENAL, dir: "out", slot: "main" },
    to: { itemId: DEMO_ONDA, dir: "in", slot: "main" },
  },
  {
    id: "liga-demo-fade-onda",
    from: { itemId: DEMO_FADE, dir: "out", slot: "main" },
    to: { itemId: DEMO_ONDA, dir: "in", slot: "main" },
  },
];

function withDemoItems(items: BoardItem[]) {
  const cleaned = items.map((item) => {
    let next = item.masked && !item.maskHost ? { ...item, masked: false } : item;
    if (next.kind === "sample" && next.tapeCols == null) {
      next = { ...next, tapeCols: next.colEnd - next.colStart };
    }
    return next;
  });
  if (cleaned.some((item) => item.id === DEMO_PASO)) return cleaned;
  return [...cleaned, ...START_ITEMS.filter((item) => item.id.startsWith("demo-"))];
}

function withDemoLigas(ligas: Liga[]) {
  let next = ligas.some((liga) => liga.id === "liga-demo-paso-senal")
    ? ligas
    : [
        ...ligas,
        ...START_LIGAS.filter((liga) => liga.id.startsWith("liga-demo-")),
      ];
  if (
    next.some((liga) => liga.id === "liga-demo-senal-cuad") &&
    !next.some((liga) => liga.id === "liga-demo-paso-cuad")
  ) {
    next = [
      ...next.filter((liga) => liga.id !== "liga-demo-senal-cuad"),
      {
        id: "liga-demo-paso-cuad",
        from: { itemId: DEMO_PASO, dir: "out", slot: "main" },
        to: { itemId: DEMO_CUAD, dir: "in", slot: "main" },
      },
    ];
  }
  return next;
}

const gridSx = {
  display: "grid",
  gridTemplateColumns: `repeat(${COLS}, ${CELL}px)`,
  gridTemplateRows: `repeat(${ROWS}, ${CELL}px)`,
  width: WORLD_W,
  height: WORLD_H,
  gap: 0,
};

const menuItemSx = {
  fontSize: 11,
  letterSpacing: 1,
  textTransform: "uppercase",
  fontFamily: "ui-monospace, Menlo, monospace",
};

const sectionTitleSx = {
  fontSize: 8,
  letterSpacing: 1.6,
  fontWeight: 700,
  color: "rgba(255,255,255,0.82)",
  fontFamily: "ui-monospace, Menlo, monospace",
};

const zoomBtnSx = {
  width: 28,
  height: 24,
  padding: 0,
  border: "none",
  backgroundColor: "transparent",
  color: "inherit",
  cursor: "pointer",
  fontFamily: "inherit",
  fontSize: 14,
  lineHeight: 1,
};

function clampRect(rect: ItemRect): ItemRect {
  const colStart = clampCell(rect.colStart, COLS);
  const rowStart = clampCell(rect.rowStart, ROWS);
  return {
    colStart,
    rowStart,
    colEnd: Math.min(COLS + 1, Math.max(colStart + 1, rect.colEnd)),
    rowEnd: Math.min(ROWS + 1, Math.max(rowStart + 1, rect.rowEnd)),
  };
}

function fitKindRect(kind: ItemKind, rect: ItemRect): ItemRect {
  const cols = rect.colEnd - rect.colStart;
  const rows = rect.rowEnd - rect.rowStart;
  if (cols > 1 || rows > 1) return clampRect(rect);
  const [width, height] = KIND_SPAN[kind];
  return clampRect({
    colStart: rect.colStart,
    rowStart: rect.rowStart,
    colEnd: rect.colStart + width,
    rowEnd: rect.rowStart + height,
  });
}

function isVoiceKind(kind: ItemKind) {
  return kind === "onda" || kind === "sample";
}

function isGateKind(kind: ItemKind) {
  return kind === "pad" || kind === "senal" || kind === "letra";
}

function isFreeItem(kind: string) {
  return isTapeKind(kind);
}

function canRenderTape(items: BoardItem[]) {
  return (
    items.length >= 2 &&
    items.some((item) => item.kind === "sample") &&
    items.every((item) => isTapeKind(item.kind))
  );
}

function clampCell(n: number, max: number) {
  return Math.min(max, Math.max(1, n));
}

function toRect(start: Cell, end: Cell): ItemRect {
  return {
    colStart: Math.min(start.col, end.col),
    colEnd: Math.max(start.col, end.col) + 1,
    rowStart: Math.min(start.row, end.row),
    rowEnd: Math.max(start.row, end.row) + 1,
  };
}

function occupies(item: { kind: string; masked?: boolean }) {
  if (item.masked) return false;
  return (
    item.kind !== "zona" && item.kind !== "carcasa" && item.kind !== "mascara"
  );
}

function expandMoveIds(startIds: string[], items: BoardItem[]) {
  const ids = new Set(startIds);
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of [...ids]) {
      const item = items.find((entry) => entry.id === id);
      if (!item) continue;
      if (item.groupId) {
        for (const other of items) {
          if (other.groupId === item.groupId && !ids.has(other.id)) {
            ids.add(other.id);
            grew = true;
          }
        }
      }
      const hostId = item.kind === "mascara" ? item.id : item.maskHost;
      if (hostId) {
        if (!ids.has(hostId)) {
          ids.add(hostId);
          grew = true;
        }
        for (const other of items) {
          if (
            (other.maskHost === hostId || other.id === hostId) &&
            !ids.has(other.id)
          ) {
            ids.add(other.id);
            grew = true;
          }
        }
      }
    }
  }
  return [...ids];
}

function rectInWorld(rect: ItemRect) {
  return (
    rect.colStart >= 1 &&
    rect.rowStart >= 1 &&
    rect.colEnd <= COLS + 1 &&
    rect.rowEnd <= ROWS + 1
  );
}

function overlaps(a: ItemRect, b: ItemRect) {
  return (
    a.colStart < b.colEnd &&
    a.colEnd > b.colStart &&
    a.rowStart < b.rowEnd &&
    a.rowEnd > b.rowStart
  );
}

function samePort(a: PortRef, b: PortRef) {
  return a.itemId === b.itemId && a.dir === b.dir && a.slot === b.slot;
}

function unwrapAngle(prev: number, target: number, span = 360) {
  const wrapped = ((prev % span) + span) % span;
  let delta = target - wrapped;
  if (delta > span / 2) delta -= span;
  if (delta < -span / 2) delta += span;
  return prev + delta;
}

function knobUnit(
  knob: Pick<BoardItem, "knobMode" | "knobValue">,
  value = knob.knobValue,
) {
  if (knob.knobMode === "relativo") {
    const deg = ((value % 360) + 360) % 360;
    return deg / 360;
  }
  return knobToUnit(value);
}

function knobFromUnit(
  knob: Pick<BoardItem, "knobMode" | "knobValue">,
  unit: number,
) {
  const t = Math.min(1, Math.max(0, unit));
  if (knob.knobMode === "relativo") return unwrapAngle(knob.knobValue, t * 360);
  return t * 100;
}

function resizeRect(drag: ResizeDrag, cell: Cell, fine = false): ItemRect {
  const edge = drag.edge ?? "se";
  let { colStart, rowStart, colEnd, rowEnd } = drag;

  if (edge === "w") {
    colStart = Math.min(colEnd - 1, Math.max(1, cell.col));
  } else if (edge === "e" || edge === "se") {
    colEnd = fine
      ? Math.max(colStart + 1, Math.min(COLS + 1, cell.col))
      : Math.max(colStart + 1, Math.min(COLS + 1, cell.col + 1));
  }

  if (edge === "n") {
    const next = Math.floor(cell.row);
    rowStart = Math.min(Math.round(rowEnd) - 1, Math.max(1, next));
  } else if (edge === "s" || edge === "se") {
    rowEnd = Math.max(
      Math.round(rowStart) + 1,
      Math.min(ROWS + 1, Math.floor(cell.row) + 1),
    );
  }

  return { colStart, rowStart, colEnd, rowEnd };
}

function moveRect(drag: MoveDrag, cell: Cell, snapRow = false): ItemRect {
  const colStart = clampCell(cell.col - drag.grabCol, COLS - drag.width + 1);
  const rowRaw = cell.row - drag.grabRow;
  const rowStart = clampCell(
    snapRow ? Math.floor(rowRaw) : rowRaw,
    ROWS - drag.height + 1,
  );

  return {
    colStart,
    colEnd: colStart + drag.width,
    rowStart,
    rowEnd: rowStart + drag.height,
  };
}

function shiftRect(rect: ItemRect, dCol: number, dRow: number): ItemRect {
  return {
    colStart: rect.colStart + dCol,
    colEnd: rect.colEnd + dCol,
    rowStart: rect.rowStart + dRow,
    rowEnd: rect.rowEnd + dRow,
  };
}

function clampGroupDelta(group: MovePart[], dCol: number, dRow: number) {
  let minCol = Number.NEGATIVE_INFINITY;
  let maxCol = Number.POSITIVE_INFINITY;
  let minRow = Number.NEGATIVE_INFINITY;
  let maxRow = Number.POSITIVE_INFINITY;
  for (const part of group) {
    const width = part.colEnd - part.colStart;
    const height = part.rowEnd - part.rowStart;
    minCol = Math.max(minCol, 1 - part.colStart);
    maxCol = Math.min(maxCol, COLS - width + 1 - part.colStart);
    minRow = Math.max(minRow, 1 - part.rowStart);
    maxRow = Math.min(maxRow, ROWS - height + 1 - part.rowStart);
  }
  return {
    dCol: Math.min(maxCol, Math.max(minCol, dCol)),
    dRow: Math.min(maxRow, Math.max(minRow, dRow)),
  };
}

function Instrument() {
  const boardRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const panDrag = useRef<{
    pointerId: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const spaceHeld = useRef(false);
  const [hand, setHand] = useState(false);
  const [zoom, setZoom] = useState(() => {
    const saved = readSavedBoard();
    const value = saved?.zoom;
    return typeof value === "number" && Number.isFinite(value)
      ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value))
      : 1;
  });
  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  const [bpm, setBpm] = useState(() => {
    const saved = readSavedBoard();
    return typeof saved?.bpm === "number" ? clampBpm(saved.bpm) : BPM_DEFAULT;
  });
  const bpmRef = useRef(BPM_DEFAULT);
  bpmRef.current = bpm;
  const [bpmText, setBpmText] = useState<string | null>(null);
  const skipBpmCommit = useRef(false);
  const beatDotRef = useRef<HTMLDivElement>(null);
  const [showLigas, setShowLigas] = useState(true);
  const [fullScreen, setFullScreen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const sampleFileRef = useRef<HTMLInputElement>(null);
  const sampleLoadId = useRef<string | null>(null);
  const sampleWidthRef = useRef(new Map<string, number>());
  const skipTrigger = useRef(false);
  const itemsRef = useRef<BoardItem[]>([]);
  const pulseFromRef = useRef<(id: string) => void>(() => {});
  const [padHeld, setPadHeld] = useState<Record<string, boolean>>({});
  const padHeldRef = useRef(padHeld);
  padHeldRef.current = padHeld;
  const [senalBlink, setSenalBlink] = useState<Record<string, boolean>>({});
  const senalBlinkTimer = useRef<Record<string, number>>({});
  const [ondaHeld, setOndaHeld] = useState<Record<string, boolean>>({});
  const [pasoStep, setPasoStep] = useState<Record<string, number>>({});
  const pasoStepRef = useRef(pasoStep);
  pasoStepRef.current = pasoStep;
  const holdersRef = useRef(new Map<string, Set<string>>());
  const cuadHeadRef = useRef<Record<string, { x: number; y: number }>>({});
  const [cuadHead, setCuadHead] = useState<Record<string, { x: number; y: number }>>({});
  cuadHeadRef.current = cuadHead;
  const cuadLiveRef = useRef(new Set<string>());
  const cuadOnRef = useRef(new Set<string>());
  const [placing, setPlacing] = useState(false);
  const [boardTool, setBoardTool] = useState<BoardTool | null>(null);
  const maskBindRef = useRef<string[]>([]);
  const eraseStroke = useRef(false);
  const lastAnchorMove = useRef<string | null>(null);
  const [items, setItems] = useState<BoardItem[]>(() => {
    const saved = readSavedBoard();
    return withDemoItems(
      Array.isArray(saved?.items) ? (saved.items as BoardItem[]) : START_ITEMS,
    );
  });
  itemsRef.current = items;
  const [ligas, setLigas] = useState<Liga[]>(() => {
    const saved = readSavedBoard();
    return withDemoLigas(
      Array.isArray(saved?.ligas) ? (saved.ligas as Liga[]) : START_LIGAS,
    );
  });
  const ligasRef = useRef<Liga[]>([]);
  ligasRef.current = ligas;
  const historyRef = useRef<HistorySnap[]>([]);
  const futureRef = useRef<HistorySnap[]>([]);
  const pendingSnapRef = useRef<HistorySnap | null>(null);
  const clipboardRef = useRef<ClipboardSnap | null>(null);
  const restoringRef = useRef(false);
  const [selectedLigaIds, setSelectedLigaIds] = useState<string[]>([]);
  const selectedLigaIdsRef = useRef<string[]>([]);
  selectedLigaIdsRef.current = selectedLigaIds;
  const [patchDrag, setPatchDrag] = useState<{
    from: PortRef;
    x: number;
    y: number;
    moveId?: string;
    originalFrom?: PortRef;
    originalTo?: PortRef;
  } | null>(null);
  const patchDragRef = useRef(patchDrag);
  patchDragRef.current = patchDrag;
  const cableGrabRef = useRef<{ ligaId: string; x: number; y: number } | null>(
    null,
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedIdsRef = useRef<string[]>([]);
  selectedIdsRef.current = selectedIds;
  const [saveFlash, setSaveFlash] = useState<"ok" | "fail" | null>(null);
  const saveBoardRef = useRef<() => void>(() => {});
  const connectedPorts = useMemo(() => {
    const keys = new Set<string>();
    for (const liga of ligas) {
      keys.add(portKey(liga.from));
      keys.add(portKey(liga.to));
    }
    return keys;
  }, [ligas]);
  const displayScopes = useMemo(() => {
    const map = new Map<string, DisplayScope>();

    function scopeFor(id: string, color: string) {
      const current = map.get(id) ?? { color };
      map.set(id, current);
      return current;
    }

    for (const liga of ligas) {
      const from = items.find((item) => item.id === liga.from.itemId);
      const to = items.find((item) => item.id === liga.to.itemId);
      if (!from || to?.kind !== "display") continue;
      const sampleFeed =
        from.kind === "sample"
          ? from
          : items.find((item) => {
              return ligas.some(
                (entry) =>
                  entry.to.itemId === to.id &&
                  entry.from.itemId === item.id &&
                  item.kind === "sample",
              );
            });
      const win = resolveWindow(to, sampleFeed);

      if (from.kind === "sample") {
        const voice = peekSampleVoice(from.id);
        const scope = scopeFor(to.id, from.color);
        scope.color = from.color;
        scope.wave = "sample";
        scope.open = Boolean(ondaHeld[from.id] || voice?.playing);
        scope.hz = (voice?.rate ?? 1) * 220;
        scope.peaks = voice?.preview(160, win.viewStart, win.viewEnd) ?? null;
        scope.sampleId = from.id;
        scope.viewStart = win.viewStart;
        scope.viewEnd = win.viewEnd;
        scope.inAt = viewAt(win.start, win);
        scope.outAt = viewAt(win.end, win);
        scope.anchors = (from.anchors ?? [])
          .map((ancla) => viewAt(ancla.at, win))
          .filter((at) => at > 0 && at < 1);
      }

      if (from.kind === "onda") {
        const scope = scopeFor(to.id, from.color);
        scope.color = from.color;
        scope.wave = from.ondaWave;
        scope.open = Boolean(ondaHeld[from.id]);
        scope.hz = peekOscVoice(from.id)?.frequency;
      }

      if (from.kind === "corredora") {
        const scope = scopeFor(to.id, from.color);
        const steps = Math.max(1, from.colEnd - from.colStart);
        const step =
          pasoStep[from.id] ?? (from.pasoMode === "loop" ? 0 : -1);
        if (sampleFeed) {
          scope.sampleId = sampleFeed.id;
          scope.viewStart = win.viewStart;
          scope.viewEnd = win.viewEnd;
        } else if (step < 0) {
          scope.scan = null;
        } else {
          scope.scan = step / steps;
        }
        scope.inAt = viewAt(win.start, win);
        scope.outAt = viewAt(win.end, win);
        if (!scope.wave) scope.color = from.color;
      }

      if (from.kind === "knob") {
        const scope = scopeFor(to.id, to.color);
        scope.inAt = viewAt(win.start, win);
        scope.outAt = viewAt(win.end, win);
      }

      if (from.kind === "letra") {
        const scope = scopeFor(to.id, from.color);
        const ch = (from.labelText ?? "").slice(0, 1).toUpperCase();
        const on = Boolean(padHeld[from.id] || senalBlink[from.id]);
        scope.letters = [
          ...(scope.letters ?? []),
          { ch, color: from.color, on, col: from.colStart, row: from.rowStart },
        ];
        if (!scope.wave) scope.color = from.color;
      }
    }

    for (const scope of map.values()) {
      if (!scope.letters) continue;
      scope.letters = [...scope.letters]
        .sort(
          (a, b) =>
            (a.col ?? 0) - (b.col ?? 0) || (a.row ?? 0) - (b.row ?? 0),
        )
        .map(({ ch, color, on }) => ({ ch, color, on }));
    }

    return map;
  }, [items, ligas, ondaHeld, pasoStep, padHeld, senalBlink]);
  const [draftKind, setDraftKind] = useState<ItemKind>("pad");
  const [draftWave, setDraftWave] = useState<OndaWave>("sine");
  const [draftColor, setDraftColor] = useState(PALETTE[0]);
  const [dragStart, setDragStart] = useState<Cell | null>(null);
  const [dragCurrent, setDragCurrent] = useState<Cell | null>(null);
  const [moveDrag, setMoveDrag] = useState<MoveDrag | null>(null);
  const [resizeDrag, setResizeDrag] = useState<ResizeDrag | null>(null);
  const [menu, setMenu] = useState<BoardMenu | null>(null);
  const lastEmptyRect = useRef<ItemRect | null>(null);

  const selectedId = selectedIds[selectedIds.length - 1] ?? null;
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const menuTarget =
    menu?.type === "item"
      ? (items.find((item) => item.id === menu.id) ?? null)
      : null;
  const preview =
    menu?.type === "spawn"
      ? fitKindRect(draftKind, menu.rect)
      : boardTool === "knife"
        ? null
        : dragStart && dragCurrent
          ? toRect(dragStart, dragCurrent)
          : null;
  const previewBlocked =
    preview != null &&
    occupies({ kind: draftKind }) &&
    items.some((item) => occupies(item) && overlaps(item, preview));

  function cellFromPoint(clientX: number, clientY: number): Cell | null {
    const board = boardRef.current;
    if (!board) return null;

    const rect = board.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return null;

    return {
      col: clampCell(Math.floor((x / rect.width) * COLS) + 1, COLS),
      row: clampCell(Math.floor((y / rect.height) * ROWS) + 1, ROWS),
    };
  }

  function fineCellFromPoint(clientX: number, clientY: number): Cell | null {
    const point = pointFromClient(clientX, clientY);
    if (!point) return null;
    return {
      col: point.x + 1,
      row: clampCell(Math.floor(point.y) + 1, ROWS),
    };
  }

  function pointFromClient(clientX: number, clientY: number) {
    const board = boardRef.current;
    if (!board) return null;
    const rect = board.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * COLS,
      y: ((clientY - rect.top) / rect.height) * ROWS,
    };
  }

  function ligasInRect(rect: ItemRect) {
    const hits: string[] = [];
    for (const liga of ligasRef.current) {
      const fromItem = itemsRef.current.find((item) => item.id === liga.from.itemId);
      const toItem = itemsRef.current.find((item) => item.id === liga.to.itemId);
      if (!fromItem || !toItem) continue;
      const from = portAnchor(fromItem, liga.from);
      const to = portAnchor(toItem, liga.to);
      if (!from || !to) continue;
      if (ligaHitsRect(from, to, rect)) hits.push(liga.id);
    }
    return hits;
  }

  function takeSnap(): HistorySnap {
    return {
      items: structuredClone(itemsRef.current),
      ligas: structuredClone(ligasRef.current),
      buffers: snapshotSampleBuffers(),
    };
  }

  function pushHistory() {
    if (restoringRef.current) return;
    const snap = pendingSnapRef.current ?? takeSnap();
    pendingSnapRef.current = null;
    historyRef.current.push(snap);
    if (historyRef.current.length > HISTORY_MAX) historyRef.current.shift();
    futureRef.current = [];
  }

  function beginHistory() {
    if (restoringRef.current || pendingSnapRef.current) return;
    pendingSnapRef.current = takeSnap();
  }

  function commitHistory() {
    if (!pendingSnapRef.current) return;
    pushHistory();
  }

  function discardPendingHistory() {
    pendingSnapRef.current = null;
  }

  function applySnap(snap: HistorySnap) {
    restoringRef.current = true;
    discardPendingHistory();
    const items = structuredClone(snap.items);
    const ligas = structuredClone(snap.ligas);
    itemsRef.current = items;
    ligasRef.current = ligas;
    restoreSampleBuffers(new Map(snap.buffers));
    dropMissingSampleVoices(
      new Set(
        items.filter((item) => item.kind === "sample").map((item) => item.id),
      ),
    );
    setItems(items);
    setLigas(ligas);
    setSelectedIds([]);
    setSelectedLigaIds([]);
    setPatchDrag(null);
    setMoveDrag(null);
    setResizeDrag(null);
    setDragStart(null);
    setDragCurrent(null);
    restoringRef.current = false;
  }

  function undoBoard() {
    const snap = historyRef.current.pop();
    if (!snap) return;
    futureRef.current.push(takeSnap());
    applySnap(snap);
  }

  function redoBoard() {
    const snap = futureRef.current.pop();
    if (!snap) return;
    historyRef.current.push(takeSnap());
    applySnap(snap);
  }

  function saveBoard() {
    const buffers: Record<string, ReturnType<typeof encodeAudioBuffer>> = {};
    for (const [id, entry] of snapshotSampleBuffers()) {
      buffers[id] = encodeAudioBuffer(entry.name, entry.buffer);
    }
    const ok = writeSavedBoard({
      v: 1,
      items: itemsRef.current,
      ligas: ligasRef.current,
      bpm: bpmRef.current,
      zoom: zoomRef.current,
      buffers,
    });
    setSaveFlash(ok ? "ok" : "fail");
    window.setTimeout(() => setSaveFlash(null), 1400);
  }

  saveBoardRef.current = saveBoard;

  function updateSelected(patch: Partial<Pick<BoardItem, "color" | "kind">>) {
    if (selectedIds.length === 0) {
      if (patch.kind) setDraftKind(patch.kind);
      if (patch.color) setDraftColor(patch.color);
      return;
    }

    pushHistory();
    setItems((current) =>
      current.map((item) => {
        if (!selectedIds.includes(item.id)) return item;
        if (patch.kind && patch.kind !== item.kind && isVoiceKind(item.kind)) {
          dropItemAudio(item.id);
        }
        return { ...item, ...patch };
      }),
    );
  }

  function randomizeSelectedColors() {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) {
      setDraftColor(randomPaletteColor([draftColor]));
      return;
    }
    pushHistory();
    const used = new Set<string>();
    const assigned = new Map<string, string>();
    for (const item of itemsRef.current) {
      if (!ids.includes(item.id)) continue;
      const color = randomPaletteColor([...used, item.color]);
      used.add(color);
      assigned.set(item.id, color);
    }
    setItems((current) =>
      current.map((item) => {
        const color = assigned.get(item.id);
        return color ? { ...item, color } : item;
      }),
    );
  }

  function pickKind(choice: KindChoice) {
    if (placing || selectedIds.length === 0) {
      setDraftKind(choice.id);
      if (choice.wave) setDraftWave(choice.wave);
      setBoardTool(null);
      setPlacing(true);
      return;
    }

    pushHistory();
    setItems((current) =>
      current.map((item) => {
        if (!selectedIds.includes(item.id)) return item;
        if (item.kind !== choice.id) {
          if (isVoiceKind(item.kind) || isVoiceKind(choice.id)) {
            dropItemAudio(item.id);
          }
        }
        return {
          ...item,
          kind: choice.id,
          ...(choice.wave ? { ondaWave: choice.wave } : {}),
          ...(choice.id === "texto" && !item.labelText
            ? { labelText: "Aa" }
            : {}),
          ...(choice.id === "letra" && !item.labelText
            ? { labelText: "A" }
            : {}),
        };
      }),
    );
  }

  function placeKind(choice: KindChoice, raw: ItemRect) {
    const rect = fitKindRect(choice.id, raw);
    const blocked =
      occupies({ kind: choice.id }) &&
      itemsRef.current.some((item) => occupies(item) && overlaps(item, rect));
    if (blocked) return false;
    pushHistory();
    const id = crypto.randomUUID();
    setItems((current) => [
      ...current,
      boardItem(id, choice.id, draftColor, rect, {
        ondaWave: choice.id === "onda" ? (choice.wave ?? draftWave) : undefined,
      }),
    ]);
    setSelectedIds([id]);
    setDraftKind(choice.id);
    if (choice.wave) setDraftWave(choice.wave);
    setBoardTool(null);
    setPlacing(true);
    return true;
  }

  function copySelected() {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    const picked = itemsRef.current.filter((item) => ids.includes(item.id));
    if (picked.length === 0) return;
    const buffers = snapshotSampleBuffers();
    const clipBuffers = new Map<string, { name: string; buffer: AudioBuffer }>();
    for (const item of picked) {
      if (item.kind !== "sample") continue;
      const cached = buffers.get(item.id);
      if (cached) clipBuffers.set(item.id, cached);
    }
    clipboardRef.current = {
      items: structuredClone(picked),
      buffers: clipBuffers,
    };
  }

  function pasteOffset(copies: BoardItem[]) {
    const others = itemsRef.current;
    function blocked(dCol: number, dRow: number) {
      return copies.some((part) => {
        const rect = shiftRect(part, dCol, dRow);
        if (!rectInWorld(rect)) return true;
        if (!occupies(part)) return false;
        return others.some(
          (item) => occupies(item) && overlaps(item, rect),
        );
      });
    }
    for (let n = 1; n <= 48; n += 1) {
      const tries = [
        { dCol: n, dRow: n },
        { dCol: n, dRow: 0 },
        { dCol: 0, dRow: n },
      ];
      for (const tryOffset of tries) {
        if (!blocked(tryOffset.dCol, tryOffset.dRow)) return tryOffset;
      }
    }
    return null;
  }

  function pasteClipboard() {
    const clip = clipboardRef.current;
    if (!clip || clip.items.length === 0) return;
    const groupMap = new Map<string, string>();
    const idMap = new Map<string, string>();
    const copies = clip.items.map((item) => {
      const id = crypto.randomUUID();
      idMap.set(item.id, id);
      const groupId = item.groupId
        ? (groupMap.get(item.groupId) ??
          groupMap.set(item.groupId, crypto.randomUUID()).get(item.groupId)!)
        : undefined;
      return {
        ...structuredClone(item),
        id,
        playOn: false,
        pasoRun: 0,
        groupId,
        anchors: (item.anchors ?? []).map((ancla) => ({
          ...ancla,
          id: crypto.randomUUID(),
        })),
      };
    });
    for (const item of copies) {
      item.maskHost = item.maskHost ? idMap.get(item.maskHost) : undefined;
      item.maskIds = item.maskIds
        ?.map((id) => idMap.get(id))
        .filter((id): id is string => Boolean(id));
    }
    const offset = pasteOffset(clip.items);
    if (!offset) return;
    pushHistory();
    const placed = copies.map((item, index) => ({
      ...item,
      ...shiftRect(clip.items[index], offset.dCol, offset.dRow),
    }));
    for (let i = 0; i < placed.length; i += 1) {
      const source = clip.items[i];
      const next = placed[i];
      if (next.kind !== "sample") continue;
      const cached = clip.buffers.get(source.id);
      if (!cached) continue;
      loadSample(next.id, cached.name, cached.buffer);
    }
    itemsRef.current = [...itemsRef.current, ...placed];
    setItems(itemsRef.current);
    setSelectedIds(placed.map((item) => item.id));
    setSelectedLigaIds([]);
    setPlacing(false);
  }

  async function onSampleFile(file: File | undefined) {
    const id = sampleLoadId.current;
    if (!file || !id) return;
    try {
      const decoded = await decodeSampleFile(file);
      pushHistory();
      loadSample(id, decoded.name, decoded.buffer);
      patchItem(id, { sampleName: decoded.name });
    } catch {
      // unsupported or empty file
    }
  }

  function pickSample(id: string) {
    sampleLoadId.current = id;
    sampleFileRef.current?.click();
  }

  function pickTool(tool: BoardTool) {
    setPlacing(false);
    setDragStart(null);
    setDragCurrent(null);
    const next = boardTool === tool ? null : tool;
    setBoardTool(next);
    if (next === "mask") {
      maskBindRef.current = [...selectedIdsRef.current];
    }
    if (next === "cut") {
      for (const id of selectedIdsRef.current) cutSample(id);
    }
    if (next === "erase") {
      for (const id of selectedIdsRef.current) {
        const item = itemsRef.current.find((entry) => entry.id === id);
        if (item?.kind === "sample" && item.sampleName) {
          eraseSampleRegion(item.id);
        }
      }
    }
  }

  function groupSelected() {
    const ids = selectedIdsRef.current;
    const picked = itemsRef.current.filter((item) => ids.includes(item.id));
    if (picked.length < 2) return;
    const currentId = picked[0]?.groupId;
    const same =
      Boolean(currentId) && picked.every((item) => item.groupId === currentId);
    if (same) {
      pushHistory();
      setItems((current) =>
        current.map((item) =>
          ids.includes(item.id) ? { ...item, groupId: undefined } : item,
        ),
      );
      return;
    }
    if (canRenderTape(picked)) {
      renderTape(picked);
      return;
    }
    pushHistory();
    const groupId = crypto.randomUUID();
    setItems((current) =>
      current.map((item) =>
        ids.includes(item.id) ? { ...item, groupId } : item,
      ),
    );
  }

  function renderTape(picked: BoardItem[]) {
    const parts = [...picked].sort(
      (a, b) => a.colStart - b.colStart || a.rowStart - b.rowStart,
    );
    const samples = snapshotSampleBuffers();
    const ref = parts.find(
      (item) => item.kind === "sample" && samples.get(item.id),
    );
    if (!ref) return;
    const refBuf = samples.get(ref.id);
    if (!refBuf) return;
    const refWidth = Math.max(0.001, ref.colEnd - ref.colStart);
    const timePerCell =
      refBuf.buffer.duration / sampleRateFor(ref) / refWidth;
    const chunks: AudioBuffer[] = [];
    for (const part of parts) {
      const width = Math.max(0.001, part.colEnd - part.colStart);
      const seconds = Math.max(0.01, width * timePerCell);
      if (part.kind === "segmento") {
        chunks.push(makeSilence(seconds, refBuf.buffer));
        continue;
      }
      const cached = samples.get(part.id);
      chunks.push(
        cached
          ? fitBufferToSeconds(cached.buffer, seconds)
          : makeSilence(seconds, refBuf.buffer),
      );
    }
    const bounced = concatAudio(chunks);
    const totalWidth = parts.reduce(
      (sum, part) => sum + Math.max(1, part.colEnd - part.colStart),
      0,
    );
    const colStart = Math.min(...parts.map((part) => part.colStart));
    const rowStart = Math.min(...parts.map((part) => part.rowStart));
    const rowEnd = Math.max(...parts.map((part) => part.rowEnd));
    const rect = clampRect({
      colStart,
      rowStart,
      colEnd: colStart + totalWidth,
      rowEnd,
    });
    const looping = parts.some(
      (part) => part.kind === "sample" && modeOfSample(part) === "loop",
    );
    pushHistory();
    const id = crypto.randomUUID();
    loadSample(id, ref.sampleName ?? "render", bounced);
    const drop = new Set(parts.map((part) => part.id));
    for (const partId of drop) dropItemAudio(partId);
    ligasRef.current = ligasRef.current.filter(
      (liga) => !drop.has(liga.from.itemId) && !drop.has(liga.to.itemId),
    );
    setLigas(ligasRef.current);
    itemsRef.current = [
      ...itemsRef.current.filter((item) => !drop.has(item.id)),
      boardItem(id, "sample", ref.color, rect, {
        sampleName: ref.sampleName ?? "render",
        tapeCols: rect.colEnd - rect.colStart,
        sampleFit: "grilla",
        sampleMode: looping ? "loop" : (ref.sampleMode ?? "play"),
        labelText: ref.labelText,
        groupId: undefined,
      }),
    ];
    setItems(itemsRef.current);
    setSelectedIds([id]);
    setSelectedLigaIds([]);
  }

  function pickSegmento() {
    setDraftKind("segmento");
    setBoardTool(null);
    setSelectedIds([]);
    setDragStart(null);
    setDragCurrent(null);
    setPlacing(true);
  }

  function maskBindIds(rect: ItemRect, extraIds: string[]) {
    const extra = extraIds.filter((id) => {
      const item = itemsRef.current.find((entry) => entry.id === id);
      return item != null && item.kind !== "mascara";
    });
    const overlap = itemsRef.current
      .filter(
        (item) =>
          item.kind !== "mascara" && occupies(item) && overlaps(item, rect),
      )
      .map((item) => item.id);
    return expandMoveIds([...extra, ...overlap], itemsRef.current).filter(
      (id) => itemsRef.current.find((item) => item.id === id)?.kind !== "mascara",
    );
  }

  function placeMask(rect: ItemRect) {
    const box = fitKindRect("mascara", rect);
    const bound = maskBindIds(box, maskBindRef.current);
    pushHistory();
    const id = crypto.randomUUID();
    const groupId =
      bound
        .map((itemId) => itemsRef.current.find((item) => item.id === itemId)?.groupId)
        .find(Boolean) ?? crypto.randomUUID();
    setItems((current) => [
      ...current.map((item) =>
        bound.includes(item.id) ? { ...item, groupId } : item,
      ),
      boardItem(id, "mascara", draftColor, box, {
        groupId,
        maskIds: bound,
        sealed: false,
      }),
    ]);
    setSelectedIds([id]);
  }

  function toggleEnmascarar(hostId: string) {
    const host = itemsRef.current.find((item) => item.id === hostId);
    if (!host || host.kind !== "mascara") return;
    pushHistory();
    let members = expandMoveIds(host.maskIds ?? [], itemsRef.current).filter(
      (id) => id !== hostId && itemsRef.current.find((item) => item.id === id)?.kind !== "mascara",
    );
    if (members.length === 0) {
      members = maskBindIds(
        host,
        selectedIdsRef.current.filter((id) => id !== hostId),
      );
    }
    const next = !host.sealed;
    const groupId = host.groupId ?? crypto.randomUUID();
    setItems((current) =>
      current.map((item) => {
        if (item.id === hostId) {
          return { ...item, sealed: next, maskIds: members, groupId };
        }
        if (members.includes(item.id)) {
          return {
            ...item,
            masked: next,
            maskHost: next ? hostId : undefined,
            groupId,
          };
        }
        if (!next && item.maskHost === hostId) {
          return { ...item, masked: false, maskHost: undefined };
        }
        return item;
      }),
    );
  }

  function tapeForWidth(sample: BoardItem, nextWidth: number) {
    const prev = Math.max(0.001, sample.colEnd - sample.colStart);
    const native = sample.tapeCols ?? prev;
    return native * (Math.max(0.001, nextWidth) / prev);
  }

  function cutSample(sampleId: string) {
    const sample = itemsRef.current.find((item) => item.id === sampleId);
    if (!sample || sample.kind !== "sample" || !sample.sampleName) return;
    const win = resolveSampleWindow(sample);
    const span = Math.max(0.001, win.end - win.start);
    pushHistory();
    if (!cropSampleBuffer(sampleId, win.start, win.end)) return;
    const anchors = (sample.anchors ?? [])
      .map((ancla) => ({ ...ancla, at: (ancla.at - win.start) / span }))
      .filter((ancla) => ancla.at >= 0 && ancla.at <= 1);
    const keep = new Set(anchors.map((ancla) => ancla.id));
    ligasRef.current = ligasRef.current.filter((liga) => {
      const cue = parseAnclaSlot(liga.to.slot);
      if (liga.to.itemId !== sampleId || !cue) return true;
      return keep.has(cue);
    });
    setLigas(ligasRef.current);
    const nextWidth = Math.max(1, (sample.colEnd - sample.colStart) * span);
    const next = {
      dispIn: 0,
      dispOut: 1,
      dispZoom: 0,
      anchors,
      colEnd: sample.colStart + nextWidth,
      tapeCols: tapeForWidth(sample, nextWidth),
      sampleFit: sample.sampleFit ?? "tono",
    };
    patchItem(sampleId, next);
    applySamplePitch({ ...sample, ...next });
  }

  function findFreeRect(width: number, height: number, near?: ItemRect) {
    function tryPlace(colStart: number, rowStart: number) {
      const rect: ItemRect = {
        colStart,
        colEnd: colStart + width,
        rowStart,
        rowEnd: rowStart + height,
      };
      if (
        rect.colStart < 1 ||
        rect.rowStart < 1 ||
        rect.colEnd > COLS + 1 ||
        rect.rowEnd > ROWS + 1
      ) {
        return null;
      }
      const blocked = itemsRef.current.some(
        (item) => occupies(item) && overlaps(item, rect),
      );
      return blocked ? null : rect;
    }

    if (near) {
      const right = tryPlace(near.colEnd, near.rowStart);
      if (right) return right;
      const below = tryPlace(near.colStart, near.rowEnd);
      if (below) return below;
    }

    for (let row = 1; row <= ROWS; row += 1) {
      for (let col = 1; col <= COLS; col += 1) {
        const hit = tryPlace(col, row);
        if (hit) return hit;
      }
    }
    return null;
  }

  function fileAtFromCol(sample: BoardItem, col: number) {
    const width = Math.max(1, sample.colEnd - sample.colStart);
    const t = Math.min(1, Math.max(0, (col - sample.colStart) / width));
    const win = resolveSampleWindow(sample);
    return win.start + t * (win.end - win.start);
  }

  function cellsOnLine(start: Cell, end: Cell) {
    const steps = Math.max(
      Math.abs(end.col - start.col),
      Math.abs(end.row - start.row),
      1,
    );
    const cells: Cell[] = [];
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      cells.push({
        col: Math.round(start.col + (end.col - start.col) * t),
        row: Math.round(start.row + (end.row - start.row) * t),
      });
    }
    return cells;
  }

  function splitSampleAtCol(sampleId: string, col: number, record = true) {
    const sample = itemsRef.current.find((item) => item.id === sampleId);
    if (!sample || sample.kind !== "sample" || !sample.sampleName) return;
    const width = sample.colEnd - sample.colStart;
    if (width < 2) return;
    const cutCol = Math.min(
      sample.colEnd - 1,
      Math.max(sample.colStart + 1, col),
    );
    const cut = Math.min(0.98, Math.max(0.02, fileAtFromCol(sample, cutCol)));
    const right = copySampleRange(sampleId, cut, 1);
    if (!right) return;
    if (record) pushHistory();
    if (!cropSampleBuffer(sampleId, 0, cut)) return;
    stopSample(sampleId);

    const leftAnchors = (sample.anchors ?? [])
      .filter((ancla) => ancla.at < cut - 0.01)
      .map((ancla) => ({ ...ancla, at: ancla.at / cut }));
    const keep = new Set(leftAnchors.map((ancla) => ancla.id));
    ligasRef.current = ligasRef.current.filter((liga) => {
      const cue = parseAnclaSlot(liga.to.slot);
      if (liga.to.itemId !== sampleId || !cue) return true;
      return keep.has(cue);
    });
    setLigas(ligasRef.current);

    const rightId = crypto.randomUUID();
    loadSample(rightId, right.name, right.buffer);
    const leftRect = {
      colStart: sample.colStart,
      colEnd: cutCol,
      rowStart: sample.rowStart,
      rowEnd: sample.rowEnd,
    };
    const rightRect = {
      colStart: cutCol,
      colEnd: sample.colEnd,
      rowStart: sample.rowStart,
      rowEnd: sample.rowEnd,
    };
    const leftW = leftRect.colEnd - leftRect.colStart;
    const rightW = rightRect.colEnd - rightRect.colStart;
    const leftTape = tapeForWidth(sample, leftW);
    const rightTape = tapeForWidth(sample, rightW);
    const next = [
      ...itemsRef.current.map((item) =>
        item.id === sampleId
          ? {
              ...item,
              ...leftRect,
              dispIn: 0,
              dispOut: 1,
              dispZoom: 0,
              anchors: leftAnchors,
              tapeCols: leftTape,
              sampleFit: sample.sampleFit ?? "tono",
            }
          : item,
      ),
      {
        ...sample,
        id: rightId,
        sampleName: right.name,
        dispIn: 0,
        dispOut: 1,
        dispZoom: 0,
        anchors: (sample.anchors ?? [])
          .filter((ancla) => ancla.at > cut + 0.01)
          .map((ancla) => ({
            id: crypto.randomUUID(),
            at: (ancla.at - cut) / Math.max(0.001, 1 - cut),
          })),
        playOn: false,
        tapeCols: rightTape,
        sampleFit: sample.sampleFit ?? "tono",
        ...rightRect,
      },
    ];
    itemsRef.current = next;
    setItems(next);
    setSelectedIds([sampleId, rightId]);
  }

  function sliceWithKnife(start: Cell, end: Cell) {
    const seen = new Set<string>();
    const cuts: { id: string; col: number }[] = [];
    for (const cell of cellsOnLine(start, end)) {
      const sample = itemsRef.current.find(
        (item) =>
          item.kind === "sample" &&
          item.sampleName &&
          cell.col >= item.colStart &&
          cell.col < item.colEnd &&
          cell.row >= item.rowStart &&
          cell.row < item.rowEnd,
      );
      if (!sample || seen.has(sample.id)) continue;
      seen.add(sample.id);
      cuts.push({ id: sample.id, col: cell.col });
    }
    if (cuts.length === 0) return;
    pushHistory();
    for (const cut of cuts) splitSampleAtCol(cut.id, cut.col, false);
  }

  function eraseSampleRegion(sampleId: string) {
    const sample = itemsRef.current.find((item) => item.id === sampleId);
    if (!sample || sample.kind !== "sample" || !sample.sampleName) return;
    const win = resolveSampleWindow(sample);
    pushHistory();
    if (!eraseSampleBuffer(sampleId, win.start, win.end)) return;
    patchItem(sampleId, { dispIn: sample.dispIn, dispOut: sample.dispOut });
  }

  function applyTool(
    item: BoardItem,
    event?: PointerEvent<HTMLDivElement>,
  ) {
    if (boardTool === "knife") {
      if (item.kind === "sample" && item.sampleName && event) {
        const cell = cellFromPoint(event.clientX, event.clientY);
        if (cell) splitSampleAtCol(item.id, cell.col);
      }
      return true;
    }
    if (boardTool === "cut") {
      cutSample(item.id);
      return true;
    }
    if (boardTool !== "erase") return false;
    if (item.kind === "corredora") {
      const cell = event ? cellFromPoint(event.clientX, event.clientY) : null;
      if (cell) {
        const cells = pasoDivCells(item.pasoDiv ?? "semicorchea");
        clearPasoHit(
          item.id,
          Math.floor((cell.col - item.colStart) / cells),
        );
      }
      return true;
    }
    if (item.kind === "cuadricula") {
      const cell = event ? cellFromPoint(event.clientX, event.clientY) : null;
      if (cell) {
        clearCuadHit(
          item.id,
          cell.col - item.colStart,
          cell.row - item.rowStart,
        );
      }
      return true;
    }
    if (item.kind === "sample" && item.sampleName) {
      eraseSampleRegion(item.id);
      return true;
    }
    selectedIdsRef.current = [item.id];
    setSelectedIds([item.id]);
    deleteSelected();
    return true;
  }

  function deleteSelected() {
    const ligaIds = selectedLigaIdsRef.current;
    const removed = selectedIdsRef.current;
    if (ligaIds.length === 0 && removed.length === 0) return;
    pushHistory();
    if (removed.length > 0) {
      const drop = new Set(removed);
      itemsRef.current = itemsRef.current
        .filter((item) => !drop.has(item.id))
        .map((item) =>
          item.maskHost && drop.has(item.maskHost)
            ? { ...item, masked: false, maskHost: undefined }
            : item,
        );
      ligasRef.current = ligasRef.current.filter(
        (liga) => !drop.has(liga.from.itemId) && !drop.has(liga.to.itemId),
      );
      for (const id of removed) dropItemAudio(id);
      const liveVoices = new Set(
        itemsRef.current
          .filter((item) => isVoiceKind(item.kind))
          .map((item) => item.id),
      );
      if (liveVoices.size === 0) {
        holdersRef.current.clear();
        dropAllOscVoices();
        dropMissingSampleVoices(new Set());
      } else {
        dropMissingOscVoices(
          new Set(
            itemsRef.current
              .filter((item) => item.kind === "onda")
              .map((item) => item.id),
          ),
        );
        dropMissingSampleVoices(
          new Set(
            itemsRef.current
              .filter((item) => item.kind === "sample")
              .map((item) => item.id),
          ),
        );
      }
    }
    if (ligaIds.length > 0) {
      const drop = new Set(ligaIds);
      ligasRef.current = ligasRef.current.filter((liga) => !drop.has(liga.id));
    }
    setItems(itemsRef.current);
    setLigas(ligasRef.current);
    setSelectedIds([]);
    setSelectedLigaIds([]);
    pruneOndaHolds();
  }

  function pairPorts(start: PortRef, end: PortRef | null) {
    if (!end || start.itemId === end.itemId) return null;
    const from =
      start.dir === "in" && end.dir === "out" ? end : start;
    const to = from === start ? end : start;
    if (from.dir !== "out" || to.dir !== "in") return null;
    return { from, to };
  }

  function restoreMovedLiga(drag: {
    moveId?: string;
    originalFrom?: PortRef;
    originalTo?: PortRef;
  }) {
    if (!drag.moveId || !drag.originalFrom || !drag.originalTo) return;
    if (ligasRef.current.some((liga) => liga.id === drag.moveId)) return;
    ligasRef.current = [
      ...ligasRef.current,
      {
        id: drag.moveId,
        from: drag.originalFrom,
        to: drag.originalTo,
      },
    ];
    setLigas(ligasRef.current);
    discardPendingHistory();
  }

  function unplugLiga(
    liga: Liga,
    keep: PortRef,
    point: { x: number; y: number },
  ) {
    beginHistory();
    ligasRef.current = ligasRef.current.filter((entry) => entry.id !== liga.id);
    setLigas(ligasRef.current);
    pruneOndaHolds();
    setSelectedLigaIds([]);
    setPatchDrag({
      from: keep,
      x: point.x,
      y: point.y,
      moveId: liga.id,
      originalFrom: liga.from,
      originalTo: liga.to,
    });
  }

  function connectPorts(start: PortRef, end: PortRef | null, move?: {
    moveId?: string;
    originalFrom?: PortRef;
    originalTo?: PortRef;
  }) {
    const pair = pairPorts(start, end);
    if (move?.moveId && move.originalFrom && move.originalTo) {
      if (!pair) {
        restoreMovedLiga(move);
        return;
      }
      const same =
        samePort(pair.from, move.originalFrom) &&
        samePort(pair.to, move.originalTo);
      if (same) {
        restoreMovedLiga(move);
        return;
      }
      const dup = ligasRef.current.find(
        (liga) =>
          samePort(liga.from, pair.from) && samePort(liga.to, pair.to),
      );
      if (dup) {
        commitHistory();
        pruneOndaHolds();
        return;
      }
      commitHistory();
      ligasRef.current = [
        ...ligasRef.current,
        { id: move.moveId, from: pair.from, to: pair.to },
      ];
      setLigas(ligasRef.current);
      applyLigaConnect(pair.from, pair.to, false);
      return;
    }

    if (!pair) return;
    const { from, to } = pair;

    const exists = ligasRef.current.find(
      (liga) =>
        (samePort(liga.from, from) && samePort(liga.to, to)) ||
        (samePort(liga.from, to) && samePort(liga.to, from)),
    );

    pushHistory();
    ligasRef.current = exists
      ? ligasRef.current.filter((liga) => liga.id !== exists.id)
      : [...ligasRef.current, { id: crypto.randomUUID(), from, to }];
    setLigas(ligasRef.current);
    applyLigaConnect(from, to, Boolean(exists));
  }

  function applyLigaConnect(from: PortRef, to: PortRef, exists: boolean) {
    const fromItem = itemsRef.current.find((item) => item.id === from.itemId);
    const toItem = itemsRef.current.find((item) => item.id === to.itemId);
    if (
      fromItem?.kind === "knob" &&
      (toItem?.kind === "sample" || toItem?.kind === "onda")
    ) {
      applyOndaFrom(fromItem, toItem.id);
    }
    if (
      fromItem?.kind === "corredora" &&
      (toItem?.kind === "knob" || toItem?.kind === "fadeing")
    ) {
      const step =
        pasoStep[fromItem.id] ?? (fromItem.pasoMode === "loop" ? 0 : -1);
      const slotStep = parsePasoSlot(from.slot);
      if (slotStep == null || slotStep === step) {
        drivePasoCv(fromItem, toItem, step);
      }
    }
    if (fromItem?.kind === "corredora" && toItem?.kind === "sample") {
      if (exists) stopSample(toItem.id);
      else {
        const step =
          pasoStep[fromItem.id] ?? (fromItem.pasoMode === "loop" ? 0 : -1);
        const slotStep = parsePasoSlot(from.slot);
        if (step >= 0 && (slotStep == null || slotStep === step)) {
          const cueId = parseAnclaSlot(to.slot);
          if (cueId) playSampleCue(toItem.id, cueId);
          else playSampleWindow(toItem.id);
        }
      }
    }
    if (fromItem?.kind === "corredora" && toItem?.kind === "display") {
      const sample = sampleOnDisplay(toItem.id);
      if (sample) {
        if (exists) stopSample(sample.id);
        else {
          const step =
            pasoStep[fromItem.id] ?? (fromItem.pasoMode === "loop" ? 0 : -1);
          const slotStep = parsePasoSlot(from.slot);
          if (step >= 0 && (slotStep == null || slotStep === step)) {
            playSampleWindow(sample.id, toItem.id);
          }
        }
      }
    }
  }

  function portFromPoint(clientX: number, clientY: number): PortRef | null {
    const stack = document.elementsFromPoint(clientX, clientY);
    for (const node of stack) {
      if (!(node instanceof Element)) continue;
      const parsed = parsePort(
        node.getAttribute("data-port") ??
          node.closest("[data-port]")?.getAttribute("data-port") ??
          undefined,
      );
      if (parsed) return parsed;
    }
    return null;
  }

  function onPatchStart(port: PortRef, event: PointerEvent<HTMLDivElement>) {
    if (placing || boardTool) return;
    const point = pointFromClient(event.clientX, event.clientY);
    if (!point) return;

    skipTrigger.current = true;
    boardRef.current?.setPointerCapture(event.pointerId);
    cableGrabRef.current = null;

    if (!event.shiftKey) {
      const plugged = ligasRef.current.filter(
        (liga) => samePort(liga.from, port) || samePort(liga.to, port),
      );
      const liga =
        plugged.find((entry) => selectedLigaIdsRef.current.includes(entry.id)) ??
        plugged[plugged.length - 1];
      if (liga) {
        const keep = samePort(liga.from, port) ? liga.to : liga.from;
        unplugLiga(liga, keep, point);
        return;
      }
    }

    setSelectedLigaIds([]);
    setPatchDrag({ from: port, x: point.x, y: point.y });
  }

  function syncOndaHeld() {
    const next: Record<string, boolean> = {};
    for (const [id, keys] of holdersRef.current) {
      if (keys.size > 0) next[id] = true;
    }
    setOndaHeld(next);
  }

  function holdOnda(ondaId: string, key: string) {
    const item = itemsRef.current.find((entry) => entry.id === ondaId);
    if (!item || !isVoiceKind(item.kind)) return;
    if (item.kind === "onda") getOscVoice(ondaId);
    else getSampleVoice(ondaId);
    let keys = holdersRef.current.get(ondaId);
    if (!keys) {
      keys = new Set();
      holdersRef.current.set(ondaId, keys);
    }
    keys.add(key);
    if (item.kind === "sample") fireSample(item.id);
    else if ((item.ondaHit ?? "sostener") === "golpe") void strikeOsc(ondaId);
    else void openOsc(ondaId);
    syncOndaHeld();
  }

  function releaseOnda(ondaId: string, key: string) {
    const keys = holdersRef.current.get(ondaId);
    if (!keys) return;
    keys.delete(key);
    if (keys.size === 0) {
      holdersRef.current.delete(ondaId);
      closeOsc(ondaId);
      closeSample(ondaId);
    }
    syncOndaHeld();
  }

  function pruneOndaHolds() {
    const live = new Set(
      itemsRef.current
        .filter((item) => isVoiceKind(item.kind))
        .map((item) => item.id),
    );

    dropMissingOscVoices(
      new Set(
        itemsRef.current
          .filter((item) => item.kind === "onda")
          .map((item) => item.id),
      ),
    );
    dropMissingSampleVoices(
      new Set(
        itemsRef.current
          .filter((item) => item.kind === "sample")
          .map((item) => item.id),
      ),
    );

    for (const [ondaId, keys] of holdersRef.current) {
      if (!live.has(ondaId)) {
        holdersRef.current.delete(ondaId);
        continue;
      }
      for (const key of [...keys]) {
        const parts = key.replace(/^hand:/, "").split(":");
        const linked = ligasRef.current.some(
          (liga) =>
            liga.to.itemId === ondaId &&
            parts.some((part) => part === liga.from.itemId),
        );
        if (!linked) keys.delete(key);
      }
      if (keys.size === 0) {
        holdersRef.current.delete(ondaId);
        closeOsc(ondaId);
        closeSample(ondaId);
      }
    }
    syncOndaHeld();
  }

  function dropItemAudio(id: string) {
    dropOscVoice(id);
    dropSampleVoice(id);
    holdersRef.current.delete(id);
    for (const [ondaId, keys] of holdersRef.current) {
      for (const key of [...keys]) {
        if (key.split(":").includes(id)) keys.delete(key);
      }
      if (keys.size === 0) {
        holdersRef.current.delete(ondaId);
        closeOsc(ondaId);
        closeSample(ondaId);
      }
    }
    setPadHeld((current) => {
      if (!(id in current)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
    syncOndaHeld();
  }

  function sampleRateFor(sample: BoardItem) {
    const cols = sample.colEnd - sample.colStart;
    const native = sample.tapeCols ?? cols;
    return widthToRate(cols, native);
  }

  function knobMulInto(targetId: string) {
    let mul = 1;
    for (const liga of ligasRef.current) {
      if (liga.to.itemId !== targetId) continue;
      const source = itemsRef.current.find(
        (item) => item.id === liga.from.itemId,
      );
      if (source?.kind !== "knob") continue;
      if ((source.knobRole ?? "motor") !== "motor") continue;
      mul *= unitToRate(knobUnit(source));
    }
    return mul;
  }

  function applySamplePitch(sample: BoardItem, noteMul = 1) {
    const voice = peekSampleVoice(sample.id);
    if (!voice) return;
    const next = sampleRateFor(sample) * knobMulInto(sample.id) * noteMul;
    if (Math.abs(voice.rate - next) < 0.0005) return;
    voice.setRate(next);
  }

  function applyOndaFrom(source: BoardItem, targetId: string, value?: number) {
    const target = itemsRef.current.find((item) => item.id === targetId);
    const role = source.kind === "knob" ? (source.knobRole ?? "motor") : null;
    const unit =
      source.kind === "knob" ? knobUnit(source, value ?? source.knobValue) : 0;

    if (target?.kind === "sample") {
      if (source.kind === "knob") {
        if (role === "nivel") {
          peekSampleVoice(targetId)?.setLevel(fadeToLevel(unit * 100));
          return;
        }
        if (role === "marca") return;
        applySamplePitch(target);
        return;
      }
      const voice = peekSampleVoice(targetId);
      if (!voice) return;
      if (source.kind === "fadeing") {
        voice.setLevel(fadeToLevel(value ?? source.fadeValue));
      }
      return;
    }

    const voice = peekOscVoice(targetId);
    if (!voice) return;
    if (source.kind === "knob") {
      if (role === "nivel") {
        voice.setLevel(fadeToLevel(unit * 100));
        return;
      }
      if (role === "marca") return;
      voice.setFrequency(knobToHz(1 + unit * 99));
      return;
    }
    if (source.kind === "fadeing") {
      voice.setLevel(fadeToLevel(value ?? source.fadeValue));
    }
  }

  function applyPadPitch(pad: BoardItem, ondaId: string) {
    const target = itemsRef.current.find((item) => item.id === ondaId);
    const hz = noteHz(pad.padNote ?? 48);
    if (target?.kind === "sample") {
      applySamplePitch(target, hz / noteHz(48));
      return;
    }
    peekOscVoice(ondaId)?.setFrequency(hz);
  }

  function sendPadPitch(padId: string, midi?: number) {
    const pad = itemsRef.current.find((item) => item.id === padId);
    if (!pad || pad.kind !== "pad") return;
    const note = midi ?? pad.padNote ?? 48;
    for (const liga of ligasRef.current) {
      if (liga.from.itemId !== padId) continue;
      const voice = itemsRef.current.find(
        (item) => item.id === liga.to.itemId && isVoiceKind(item.kind),
      );
      if (!voice) continue;
      applyPadPitch({ ...pad, padNote: note }, voice.id);
    }
  }

  function triggerFrom(corredoraId: string, step: number) {
    const corredora = itemsRef.current.find((item) => item.id === corredoraId);
    if (!corredora) return;

    const cells = pasoDivCells(corredora.pasoDiv ?? "semicorchea");
    const colStart = step < 0 ? -1 : corredora.colStart + step * cells;
    const colEnd = step < 0 ? -1 : colStart + cells;
    const heldPads: Record<string, boolean> = {};
    pasoStepRef.current = { ...pasoStepRef.current, [corredoraId]: step };
    setPasoStep((current) =>
      current[corredoraId] === step ? current : { ...current, [corredoraId]: step },
    );

    const steps = pasoStepsOf(corredora);
    const lane = fitPasoLane(corredora.pasoHits, steps);
    if ((corredora.pasoIo ?? "enviar") === "recibir" || isRecArmed()) {
      if (step >= 0) capturePaso(corredora, step);
    }
    const patterned =
      (corredora.pasoIo ?? "enviar") === "enviar" && laneHasHits(lane);
    const hit = step >= 0 ? lane[step] : -1;

    for (const liga of ligasRef.current) {
      if (liga.from.itemId !== corredoraId || liga.from.dir !== "out") continue;
      const target = itemsRef.current.find((item) => item.id === liga.to.itemId);
      if (!target) continue;

      const slotStep = parsePasoSlot(liga.from.slot);
      const clocked = step >= 0 && (slotStep == null || slotStep === step);
      const gated = clocked && hit >= 0;

      if (target.kind === "senal" || target.kind === "letra") {
        const sitsOnPaso = overlaps(corredora, target);
        const under =
          step >= 0 && target.colStart < colEnd && target.colEnd > colStart;
        const seated = sitsOnPaso && under && hit >= 0;
        heldPads[target.id] = Boolean(heldPads[target.id]) || gated || seated;
        continue;
      }

      if (target.kind === "pad") {
        const sitsOnPaso = overlaps(corredora, target);
        const under =
          step >= 0 && target.colStart < colEnd && target.colEnd > colStart;
        const on =
          slotStep != null
            ? gated
            : sitsOnPaso
              ? under && hit >= 0
              : gated;
        heldPads[target.id] = Boolean(heldPads[target.id]) || on;
        continue;
      }

      if (target.kind === "onda") {
        const key =
          slotStep != null ? `${corredoraId}:${pasoSlot(slotStep)}` : corredoraId;
        if (gated) holdOnda(target.id, key);
        else releaseOnda(target.id, key);
      }

      if (target.kind === "sample") {
        const cueId = parseAnclaSlot(liga.to.slot);
        if (!gated) {
          if (step < 0) stopSample(target.id);
        } else if (cueId) playSampleCue(target.id, cueId);
        else playSampleWindow(target.id);
      }

      if (target.kind === "display") {
        if (!gated && step >= 0) continue;
        for (const feed of ligasRef.current) {
          if (feed.to.itemId !== target.id) continue;
          const source = itemsRef.current.find(
            (item) => item.id === feed.from.itemId,
          );
          if (source?.kind === "sample") {
            if (step < 0) stopSample(source.id);
            else {
              playSampleWindow(source.id, target.id);
            }
          }
        }
      }

      if (target.kind === "knob" || target.kind === "fadeing") {
        if (gated) drivePasoCv(corredora, target, step, lane);
      }

      if (target.kind === "paro") {
        if (gated) stopParo(target.id);
      }

      if (target.kind === "pausa") {
        if (gated) toggleMasterPause();
      }

      if (target.kind === "rec") {
        if (gated) toggleRecArmed();
      }

      if (target.kind === "cuadricula") {
        const row = parseCuadSlot(liga.to.slot);
        if (row != null) {
          if (gated) clockCuad(target.id, liga.to.slot);
          continue;
        }
        if (patterned && clocked) cuadLiveRef.current.add(target.id);
        else {
          cuadLiveRef.current.delete(target.id);
          emitCuad(target.id, false);
        }
      }
    }

    for (const [padId, on] of Object.entries(heldPads)) {
      if (on) sendFrom(padId);
      else releaseFrom(padId);
    }

    setPadHeld((current) => ({ ...current, ...heldPads }));
  }

  function armPaso(id: string) {
    setItems((current) =>
      current.map((item) =>
        item.id === id && item.kind === "corredora"
          ? {
              ...item,
              pasoMode: "lineal",
              pasoRun: (item.pasoRun ?? 0) + 1,
            }
          : item,
      ),
    );
  }

  function sendPasoFrom(sourceId: string) {
    for (const liga of ligasRef.current) {
      if (liga.from.itemId !== sourceId) continue;
      const target = itemsRef.current.find((item) => item.id === liga.to.itemId);
      if (target?.kind === "corredora") {
        window.dispatchEvent(
          new CustomEvent(PASO_GATE, { detail: target.id }),
        );
      }
      if (target?.kind === "cuadricula") {
        clockCuad(target.id, liga.to.slot);
      }
    }
  }

  function forEachPadVoice(
    padId: string,
    fn: (voice: BoardItem, cueId: string | null) => void,
  ) {
    const seen = new Set<string>();
    for (const liga of ligasRef.current) {
      let voice: BoardItem | undefined;
      let cueId: string | null = null;
      if (liga.from.itemId === padId) {
        voice = itemsRef.current.find(
          (item) => item.id === liga.to.itemId && isVoiceKind(item.kind),
        );
        cueId = parseAnclaSlot(liga.to.slot);
      } else if (liga.to.itemId === padId) {
        voice = itemsRef.current.find(
          (item) => item.id === liga.from.itemId && isVoiceKind(item.kind),
        );
        cueId = parseAnclaSlot(liga.from.slot);
      }
      if (!voice || seen.has(voice.id)) continue;
      seen.add(voice.id);
      fn(voice, cueId);
    }
  }

  function haltVoice(id: string) {
    holdersRef.current.delete(id);
    closeOsc(id);
    closeSample(id);
    stopSample(id);
    syncOndaHeld();
  }

  function haltPaso(id: string) {
    window.dispatchEvent(new CustomEvent(PASO_STOP, { detail: id }));
    triggerFrom(id, -1);
  }

  function haltFrom(sourceId: string, seen = new Set<string>()) {
    if (seen.has(sourceId)) return;
    seen.add(sourceId);
    for (const liga of ligasRef.current) {
      if (liga.from.itemId !== sourceId) continue;
      const target = itemsRef.current.find((item) => item.id === liga.to.itemId);
      if (!target) continue;
      if (target.kind === "sample" || target.kind === "onda") haltVoice(target.id);
      else if (target.kind === "corredora") haltPaso(target.id);
      else if (target.kind === "cuadricula") {
        if (parseCuadSlot(liga.to.slot) == null) {
          cuadLiveRef.current.delete(target.id);
        }
        emitCuad(target.id, false);
      }
      else if (isGateKind(target.kind)) releaseFrom(target.id, seen);
      else if (target.kind === "paro") {
        patchItem(target.id, { playOn: false });
        haltFrom(target.id, seen);
      }
    }
  }

  function startFrom(sourceId: string) {
    for (const liga of ligasRef.current) {
      if (liga.from.itemId !== sourceId) continue;
      const target = itemsRef.current.find((item) => item.id === liga.to.itemId);
      if (!target) continue;
      if (target.kind === "corredora") {
        window.dispatchEvent(new CustomEvent(PASO_PLAY, { detail: target.id }));
      } else if (target.kind === "cuadricula") {
        const row = parseCuadSlot(liga.to.slot);
        if (row != null) clockCuad(target.id, liga.to.slot);
        else {
          cuadLiveRef.current.add(target.id);
          const analog = cuadAnalog(target.id);
          if (analog.knobs.length > 0 || analog.fades.length > 0) {
            readCuad(target.id);
          }
        }
      } else if (target.kind === "sample") {
        fireSample(target.id);
      } else if (target.kind === "onda") {
        holdOnda(target.id, `play:${sourceId}`);
      } else if (target.kind === "pausa") {
        toggleMasterPause();
      } else if (target.kind === "rec") {
        toggleRecArmed();
      } else if (isGateKind(target.kind)) {
        sendFrom(target.id);
      }
    }
  }

  function rewindTransport() {
    resetClockTick();
    const heads: Record<string, { x: number; y: number }> = {};
    for (const item of itemsRef.current) {
      if (item.kind !== "cuadricula") continue;
      heads[item.id] = { x: 0, y: 0 };
    }
    cuadHeadRef.current = heads;
    setCuadHead(heads);
    for (const id of [...cuadLiveRef.current]) {
      setCuadCell(id, 0, 0);
    }
  }

  function toggleParo(id: string) {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item || item.kind !== "paro") return;
    const next = !item.playOn;
    patchItem(id, { playOn: next });
    if (next) {
      if ((item.playMode ?? "inicio") === "inicio") rewindTransport();
      resumeMasterClock();
      startFrom(id);
    } else haltFrom(id);
  }

  function stopParo(id: string) {
    patchItem(id, { playOn: false });
    haltFrom(id);
  }

  function blinkSenal(id: string) {
    window.clearTimeout(senalBlinkTimer.current[id]);
    setSenalBlink((current) =>
      current[id] ? current : { ...current, [id]: true },
    );
    senalBlinkTimer.current[id] = window.setTimeout(() => {
      setSenalBlink((current) =>
        current[id] ? { ...current, [id]: false } : current,
      );
    }, 90);
  }

  function pulsePad(padId: string) {
    const wasHeld = Boolean(padHeldRef.current[padId]);
    sendFrom(padId);
    if (!wasHeld) releaseFrom(padId);
  }

  function pulseFrom(sourceId: string) {
    sendPasoFrom(sourceId);
    for (const liga of ligasRef.current) {
      if (liga.from.itemId !== sourceId || liga.from.dir !== "out") continue;
      const target = itemsRef.current.find((item) => item.id === liga.to.itemId);
      if (!target || liga.to.dir !== "in") continue;
      if (isGateKind(target.kind)) {
        pulsePad(target.id);
        continue;
      }
      if (target.kind === "paro") {
        stopParo(target.id);
        continue;
      }
      if (target.kind === "pausa") {
        toggleMasterPause();
        continue;
      }
      if (target.kind === "rec") {
        toggleRecArmed();
        continue;
      }
      if (target.kind === "sample") {
        const cueId = parseAnclaSlot(liga.to.slot);
        if (cueId) playSampleCue(target.id, cueId);
        else fireSample(target.id);
        continue;
      }
      if (target.kind === "onda") {
        const key = `end:${sourceId}`;
        holdOnda(target.id, key);
        releaseOnda(target.id, key);
        continue;
      }
    }
  }

  pulseFromRef.current = pulseFrom;

  function sendFrom(sourceId: string, seen = new Set<string>()) {
    if (seen.has(sourceId)) return;
    seen.add(sourceId);
    const source = itemsRef.current.find((item) => item.id === sourceId);
    if (!source) return;

    sendPasoFrom(sourceId);

    if (isGateKind(source.kind)) {
      if (source.kind === "senal" || source.kind === "letra") blinkSenal(sourceId);
      padHeldRef.current = { ...padHeldRef.current, [sourceId]: true };
      setPadHeld((current) =>
        current[sourceId] ? current : { ...current, [sourceId]: true },
      );
      stampPasoFrom(sourceId);
      forEachPadVoice(sourceId, (target, cueId) => {
        if (target.kind === "sample") {
          if (cueId) playSampleCue(target.id, cueId);
          else fireSample(target.id);
          if (source.kind === "pad") applyPadPitch(source, target.id);
          return;
        }
        holdOnda(target.id, `hand:${sourceId}`);
        if (source.kind === "pad") applyPadPitch(source, target.id);
      });
      for (const liga of ligasRef.current) {
        if (liga.from.itemId !== sourceId && liga.to.itemId !== sourceId) {
          continue;
        }
        const otherId =
          liga.from.itemId === sourceId ? liga.to.itemId : liga.from.itemId;
        const other = itemsRef.current.find((item) => item.id === otherId);
        if (other?.kind === "paro") stopParo(other.id);
        if (liga.from.itemId === sourceId && other && isGateKind(other.kind)) {
          sendFrom(other.id, seen);
        }
      }
      return;
    }

    for (const liga of ligasRef.current) {
      if (liga.from.itemId !== sourceId) continue;
      const target = itemsRef.current.find(
        (item) => item.id === liga.to.itemId,
      );
      if (target?.kind === "paro") {
        stopParo(target.id);
        continue;
      }
      if (target?.kind === "pausa") {
        toggleMasterPause();
        continue;
      }
      if (target?.kind === "rec") {
        toggleRecArmed();
        continue;
      }
      if (target && isGateKind(target.kind) && target.kind !== "pad") {
        sendFrom(target.id, seen);
        continue;
      }
      if (!target || !isVoiceKind(target.kind)) continue;
      const cueId = parseAnclaSlot(liga.to.slot);
      if (target.kind === "sample") {
        if (cueId) playSampleCue(target.id, cueId);
        else fireSample(target.id);
        continue;
      }
      if (source.kind === "corredora") {
        holdOnda(target.id, `hand:${sourceId}`);
        continue;
      }
      applyOndaFrom(source, target.id);
    }
  }

  function releaseFrom(sourceId: string, seen = new Set<string>()) {
    if (seen.has(sourceId)) return;
    seen.add(sourceId);
    const source = itemsRef.current.find((item) => item.id === sourceId);
    if (source && isGateKind(source.kind)) {
      padHeldRef.current = { ...padHeldRef.current, [sourceId]: false };
      setPadHeld((current) =>
        current[sourceId] === false ? current : { ...current, [sourceId]: false },
      );
      forEachPadVoice(sourceId, (target) => {
        if (target.kind === "sample") {
          if (modeOfSample(target) === "loop") stopSample(target.id);
          return;
        }
        releaseOnda(target.id, `hand:${sourceId}`);
      });
      for (const liga of ligasRef.current) {
        if (liga.from.itemId !== sourceId) continue;
        const target = itemsRef.current.find((item) => item.id === liga.to.itemId);
        if (target && isGateKind(target.kind)) {
          releaseFrom(target.id, seen);
        }
      }
      return;
    }

    for (const liga of ligasRef.current) {
      if (liga.from.itemId !== sourceId) continue;
      const target = itemsRef.current.find(
        (item) => item.id === liga.to.itemId,
      );
      if (target?.kind === "sample") {
        if (modeOfSample(target) === "loop") stopSample(target.id);
        continue;
      }
      if (target && isVoiceKind(target.kind)) {
        releaseOnda(target.id, `hand:${sourceId}`);
      }
    }
  }

  function resolveWindow(display: BoardItem, sample?: BoardItem | null) {
    const owner = sample ?? display;
    return sampleWindow({
      dispIn: owner.dispIn,
      dispOut: owner.dispOut,
      dispZoom: owner.dispZoom,
      dispAnchor: lastAnchorAt(owner.anchors) ?? lastAnchorAt(sample?.anchors),
    });
  }

  function resolveSampleWindow(sample: BoardItem) {
    return resolveWindow(sample, sample);
  }

  function windowOfDisplay(displayId: string, sample?: BoardItem | null) {
    const display = itemsRef.current.find((item) => item.id === displayId);
    if (!display) return sampleWindow({ dispAnchor: lastAnchorAt(sample?.anchors) });
    return resolveWindow(display, sample);
  }

  function windowForSample(sampleId: string, displayId?: string) {
    const sample = itemsRef.current.find((item) => item.id === sampleId);
    if (!sample) return sampleWindow({});
    if (displayId) {
      const display = itemsRef.current.find((item) => item.id === displayId);
      if (display) return resolveWindow(display, sample);
    }
    return resolveSampleWindow(sample);
  }

  function sampleOnDisplay(displayId: string) {
    for (const liga of ligasRef.current) {
      if (liga.to.itemId !== displayId) continue;
      const source = itemsRef.current.find(
        (item) => item.id === liga.from.itemId,
      );
      if (source?.kind === "sample") return source;
    }
    return null;
  }

  function toggleAnchor(sampleId: string, at: number) {
    const sample = itemsRef.current.find((item) => item.id === sampleId);
    if (!sample) return;
    pushHistory();
    const current = sample.anchors ?? [];
    const hit = current.findIndex((ancla) => Math.abs(ancla.at - at) < 0.02);
    if (hit >= 0) {
      const removed = current[hit];
      patchItem(sampleId, {
        anchors: current.filter((_, index) => index !== hit),
      });
      ligasRef.current = ligasRef.current.filter(
        (liga) =>
          !(
            liga.to.itemId === sampleId &&
            liga.to.slot === anclaSlot(removed.id)
          ),
      );
      setLigas(ligasRef.current);
      return;
    }
    patchItem(sampleId, {
      anchors: [
        ...current,
        { id: crypto.randomUUID(), at: Math.min(1, Math.max(0, at)) },
      ].sort((a, b) => a.at - b.at),
    });
  }

  function lockAnchor(sampleId: string, anclaId: string) {
    const sample = itemsRef.current.find((item) => item.id === sampleId);
    if (!sample || sample.kind !== "sample") return;
    const current = sample.anchors ?? [];
    const ancla = current.find((entry) => entry.id === anclaId);
    if (!ancla) return;
    pushHistory();
    const range = cueRange(sample, anclaId);
    patchItem(sampleId, {
      anchors: current.map((entry) => {
        if (entry.id !== anclaId) return entry;
        if (entry.locked) return { ...entry, locked: false, span: undefined };
        return {
          ...entry,
          locked: true,
          span: range ? Math.max(0.001, range.end - range.start) : 0.08,
        };
      }),
    });
  }

  function moveAnchor(sampleId: string, anclaId: string, viewT: number) {
    const sample = itemsRef.current.find((item) => item.id === sampleId);
    if (!sample || sample.kind !== "sample") return;
    const current = sample.anchors ?? [];
    const ancla = current.find((entry) => entry.id === anclaId);
    if (!ancla) return;
    const win = resolveSampleWindow(sample);
    const nextAt = Math.min(
      1,
      Math.max(0, win.start + viewT * Math.max(0.001, win.end - win.start)),
    );
    if (Math.abs(nextAt - ancla.at) < 0.0005) return;
    const key = `${sampleId}:${anclaId}`;
    if (lastAnchorMove.current !== key) {
      pushHistory();
      lastAnchorMove.current = key;
    }
    if (ancla.locked && (ancla.span ?? 0) > 0) {
      const span = ancla.span ?? 0.08;
      const from = ancla.at;
      const to = Math.min(1, from + span);
      const delta = Math.min(1 - to, Math.max(-from, nextAt - from));
      const dest = from + delta;
      shiftSampleBuffer(sampleId, from, to, delta);
      patchItem(sampleId, {
        anchors: current.map((entry) => {
          if (entry.id === anclaId) return { ...entry, at: dest };
          if (entry.at >= from && entry.at <= to) {
            return { ...entry, at: Math.min(1, Math.max(0, entry.at + delta)) };
          }
          return entry;
        }),
      });
      return;
    }
    patchItem(sampleId, {
      anchors: current
        .map((entry) => (entry.id === anclaId ? { ...entry, at: nextAt } : entry))
        .sort((a, b) => a.at - b.at),
    });
  }

  function fileAtOnSample(sample: BoardItem, clientX: number) {
    const point = pointFromClient(clientX, 0);
    if (!point) return 0.5;
    const left = sample.colStart - 1;
    const width = Math.max(1, sample.colEnd - sample.colStart);
    const t = Math.min(1, Math.max(0, (point.x - left) / width));
    const win = resolveSampleWindow(sample);
    return win.start + t * (win.end - win.start);
  }

  function cueRange(sample: BoardItem, anclaId: string) {
    const sorted = [...(sample.anchors ?? [])].sort((a, b) => a.at - b.at);
    const index = sorted.findIndex((ancla) => ancla.id === anclaId);
    if (index < 0) return null;
    const start = sorted[index].at;
    if (sorted[index].locked && (sorted[index].span ?? 0) > 0) {
      const end = Math.min(1, start + (sorted[index].span ?? 0));
      return { start, end: Math.max(start + 0.001, end) };
    }
    const toOut = Math.max(start + 0.001, sample.dispOut ?? 1);
    const toNext = sorted[index + 1]?.at ?? toOut;
    const mode = modeOfSample(sample);
    const end = mode === "play" ? toOut : Math.max(start + 0.001, toNext);
    return { start, end };
  }

  function fireSample(sampleId: string, displayId?: string, cueId?: string) {
    const sample = itemsRef.current.find((item) => item.id === sampleId);
    if (!sample || sample.kind !== "sample") return;
    const mode = modeOfSample(sample);

    if (cueId) {
      const range = cueRange(sample, cueId);
      if (!range) return;
      cueSample(sampleId, range.start, range.end, mode === "loop");
      return;
    }

    const win = windowForSample(sampleId, displayId);
    if (mode === "chop") {
      cueSample(sampleId, win.start, win.end, false);
      return;
    }
    runSample(sampleId, win.start, win.end, mode === "loop");
  }

  function playSampleCue(sampleId: string, anclaId: string) {
    fireSample(sampleId, undefined, anclaId);
  }

  function playSampleWindow(sampleId: string, displayId?: string) {
    fireSample(sampleId, displayId);
  }

  function pasoDriving(itemId: string) {
    for (const liga of ligasRef.current) {
      if (liga.to.itemId !== itemId) continue;
      const from = itemsRef.current.find((item) => item.id === liga.from.itemId);
      if (from?.kind !== "corredora") continue;
      const step =
        pasoStep[from.id] ?? (from.pasoMode === "loop" ? 0 : -1);
      if (step >= 0) return from;
    }
    return null;
  }

  function transportSample(sampleId: string, viaId?: string) {
    const paso =
      (viaId ? pasoDriving(viaId) : null) ?? pasoDriving(sampleId);
    if (!paso) return;
    playSampleWindow(sampleId);
  }

  function unitFromCv(source: BoardItem, value?: number) {
    if (source.kind === "knob") {
      return knobUnit(source, value ?? source.knobValue);
    }
    if (source.kind === "fadeing") {
      return (value ?? source.fadeValue) / 100;
    }
    return null;
  }

  function cvIntoPasoStep(
    paso: BoardItem,
    step: number,
    live?: { id: string; unit: number },
  ) {
    if (step < 0) return null;
    for (const liga of ligasRef.current) {
      if (liga.to.itemId !== paso.id) continue;
      if (parsePasoSlot(liga.to.slot) !== step) continue;
      const source = itemsRef.current.find(
        (item) => item.id === liga.from.itemId,
      );
      if (!source) continue;
      if (live && source.id === live.id) return live.unit;
      const unit = unitFromCv(source);
      if (unit != null) return unit;
    }
    return null;
  }

  function emitPasoCv(
    paso: BoardItem,
    step: number,
    lane?: number[],
    live?: { id: string; unit: number },
  ) {
    for (const liga of ligasRef.current) {
      if (liga.from.itemId !== paso.id || liga.from.dir !== "out") continue;
      const target = itemsRef.current.find(
        (item) => item.id === liga.to.itemId,
      );
      if (!target || (target.kind !== "knob" && target.kind !== "fadeing")) {
        continue;
      }
      const slotStep = parsePasoSlot(liga.from.slot);
      if (slotStep != null && slotStep !== step) continue;
      drivePasoCv(paso, target, step, lane, live);
    }
  }

  function feedPasoIns(sourceId: string, value: number) {
    const source = itemsRef.current.find((item) => item.id === sourceId);
    if (!source) return;
    const unit = unitFromCv(source, value);
    if (unit == null) return;
    const live = { id: sourceId, unit };
    for (const liga of ligasRef.current) {
      if (liga.from.itemId !== sourceId) continue;
      const target = itemsRef.current.find(
        (item) => item.id === liga.to.itemId,
      );
      if (target?.kind !== "corredora") continue;
      const slot = parsePasoSlot(liga.to.slot);
      if (slot == null) continue;
      const current =
        pasoStepRef.current[target.id] ??
        (target.pasoMode === "loop" ? 0 : -1);
      if (current !== slot) continue;
      emitPasoCv(target, current, undefined, live);
    }
  }

  function drivePasoCv(
    paso: BoardItem,
    target: BoardItem,
    step: number,
    lane?: number[],
    live?: { id: string; unit: number },
  ) {
    const steps = pasoStepsOf(paso);
    const hits = lane ?? fitPasoLane(paso.pasoHits, steps);
    const plugged = cvIntoPasoStep(paso, step, live);
    const stored = step >= 0 ? hits[step] ?? -1 : -1;
    const unit = plugged ?? (stored >= 0 ? stored : null);
    if (unit == null) return;
    if (target.kind === "knob") {
      const next = knobFromUnit(target, unit);
      patchItem(target.id, { knobValue: next });
      sendCv(target.id, next, true);
      return;
    }
    if (target.kind === "fadeing") {
      const next = unit * 100;
      patchItem(target.id, { fadeValue: next });
      sendCv(target.id, next, true);
    }
  }

  function writePasoHit(id: string, step: number, unit: number) {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item || item.kind !== "corredora") return;
    if ((item.pasoIo ?? "enviar") !== "recibir" && !isRecArmed()) return;
    const steps = pasoStepsOf(item);
    if (step < 0 || step >= steps) return;
    const lane = fitPasoLane(item.pasoHits, steps);
    const next = Math.min(1, Math.max(0, unit));
    if (Math.abs(lane[step] - next) < 0.001) return;
    lane[step] = next;
    const items = itemsRef.current.map((entry) =>
      entry.id === id ? { ...entry, pasoHits: lane } : entry,
    );
    itemsRef.current = items;
    setItems(items);
  }

  function capturePaso(paso: BoardItem, step: number) {
    let analog: number | null = null;
    let gate = false;
    for (const liga of ligasRef.current) {
      if (liga.to.itemId !== paso.id) continue;
      const source = itemsRef.current.find(
        (item) => item.id === liga.from.itemId,
      );
      if (!source) continue;
      if (source.kind === "pad" && padHeldRef.current[source.id]) gate = true;
      if (source.kind === "knob") analog = knobUnit(source);
      if (source.kind === "fadeing") analog = source.fadeValue / 100;
    }
    if (gate) writePasoHit(paso.id, step, 1);
    else if (analog != null) writePasoHit(paso.id, step, analog);
  }

  function stampPasoFrom(sourceId: string, value?: number) {
    const source = itemsRef.current.find((item) => item.id === sourceId);
    if (!source) return;
    for (const liga of ligasRef.current) {
      if (liga.from.itemId !== sourceId) continue;
      const target = itemsRef.current.find(
        (item) => item.id === liga.to.itemId,
      );
      if (target?.kind !== "corredora") continue;
      const step =
        pasoStepRef.current[target.id] ??
        (target.pasoMode === "loop" ? 0 : -1);
      if (source.kind === "pad") writePasoHit(target.id, step, 1);
      else if (source.kind === "knob") {
        writePasoHit(
          target.id,
          step,
          knobUnit(source, value ?? source.knobValue),
        );
      } else if (source.kind === "fadeing") {
        writePasoHit(target.id, step, (value ?? source.fadeValue) / 100);
      }
    }
  }

  function togglePasoHit(id: string, index: number) {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item || item.kind !== "corredora") return;
    const steps = pasoStepsOf(item);
    if (index < 0 || index >= steps) return;
    const lane = fitPasoLane(item.pasoHits, steps);
    lane[index] = lane[index] >= 0 ? -1 : 1;
    patchItem(id, { pasoHits: lane });
  }

  function toggleCuadHit(id: string, x: number, y: number) {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item || item.kind !== "cuadricula") return;
    const cols = Math.max(1, item.colEnd - item.colStart);
    const rows = Math.max(1, item.rowEnd - item.rowStart);
    if (x < 0 || y < 0 || x >= cols || y >= rows) return;
    const lane = fitCuadHits(item.cuadHits, cols, rows);
    const index = cuadIndex(x, y, cols);
    lane[index] = lane[index] >= 0 ? -1 : 1;
    patchItem(id, { cuadHits: lane });
  }

  function clearPasoHit(id: string, index: number) {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item || item.kind !== "corredora") return;
    const steps = pasoStepsOf(item);
    if (index < 0 || index >= steps) return;
    const lane = fitPasoLane(item.pasoHits, steps);
    if (lane[index] < 0) return;
    if (!eraseStroke.current) {
      pushHistory();
      eraseStroke.current = true;
    }
    lane[index] = -1;
    patchItem(id, { pasoHits: lane });
  }

  function clearCuadHit(id: string, x: number, y: number) {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item || item.kind !== "cuadricula") return;
    const cols = Math.max(1, item.colEnd - item.colStart);
    const rows = Math.max(1, item.rowEnd - item.rowStart);
    if (x < 0 || y < 0 || x >= cols || y >= rows) return;
    const lane = fitCuadHits(item.cuadHits, cols, rows);
    const index = cuadIndex(x, y, cols);
    if (lane[index] < 0) return;
    if (!eraseStroke.current) {
      pushHistory();
      eraseStroke.current = true;
    }
    lane[index] = -1;
    patchItem(id, { cuadHits: lane });
  }

  function cuadSize(item: BoardItem) {
    return {
      cols: Math.max(1, item.colEnd - item.colStart),
      rows: Math.max(1, item.rowEnd - item.rowStart),
    };
  }

  function cuadAnalog(id: string) {
    const knobs: BoardItem[] = [];
    const fades: BoardItem[] = [];
    for (const liga of ligasRef.current) {
      if (liga.to.itemId !== id || liga.to.dir !== "in") continue;
      if (liga.to.slot !== "main") continue;
      const source = itemsRef.current.find((item) => item.id === liga.from.itemId);
      if (source?.kind === "knob") knobs.push(source);
      if (source?.kind === "fadeing") fades.push(source);
    }
    return { knobs, fades };
  }

  function emitCuadSlot(id: string, slot: string, on: boolean) {
    const key = `${id}:${slot}`;
    const was = cuadOnRef.current.has(key);
    if (on === was) return;
    if (on) cuadOnRef.current.add(key);
    else cuadOnRef.current.delete(key);
    const hold = `cuad:${key}`;
    for (const liga of ligasRef.current) {
      if (liga.from.itemId !== id || liga.from.dir !== "out") continue;
      if (liga.from.slot !== slot) continue;
      const target = itemsRef.current.find((item) => item.id === liga.to.itemId);
      if (!target) continue;
      if (isGateKind(target.kind)) {
        if (on) sendFrom(target.id);
        else releaseFrom(target.id);
        continue;
      }
      if (target.kind === "onda") {
        if (on) holdOnda(target.id, hold);
        else releaseOnda(target.id, hold);
        continue;
      }
      if (target.kind === "sample") {
        if (on) {
          const cueId = parseAnclaSlot(liga.to.slot);
          if (cueId) playSampleCue(target.id, cueId);
          else fireSample(target.id);
        } else if (modeOfSample(target) === "loop") {
          stopSample(target.id);
        }
        continue;
      }
      if (target.kind === "corredora") {
        if (on) {
          window.dispatchEvent(new CustomEvent(PASO_GATE, { detail: target.id }));
        }
        continue;
      }
      if (target.kind === "paro" && on) stopParo(target.id);
      if (target.kind === "pausa" && on) toggleMasterPause();
      if (target.kind === "rec" && on) toggleRecArmed();
    }
  }

  function emitCuad(id: string, on: boolean) {
    if (!on) {
      for (const key of [...cuadOnRef.current]) {
        if (!key.startsWith(`${id}:`)) continue;
        emitCuadSlot(id, key.slice(id.length + 1), false);
      }
      return;
    }
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item || item.kind !== "cuadricula") return;
    const head = cuadHeadRef.current[id] ?? { x: 0, y: 0 };
    emitCuadSlot(id, cuadSlot(head.y), true);
    emitCuadSlot(id, "main", true);
  }

  function setCuadCell(id: string, x: number, y: number) {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item || item.kind !== "cuadricula") return;
    const { cols, rows } = cuadSize(item);
    const next = {
      x: Math.min(cols - 1, Math.max(0, x)),
      y: Math.min(rows - 1, Math.max(0, y)),
    };
    const prev = cuadHeadRef.current[id];
    const same = prev?.x === next.x && prev?.y === next.y;
    if (!same) {
      cuadHeadRef.current = { ...cuadHeadRef.current, [id]: next };
      setCuadHead((current) =>
        current[id]?.x === next.x && current[id]?.y === next.y
          ? current
          : { ...current, [id]: next },
      );
    }
    const lane = fitCuadHits(item.cuadHits, cols, rows);
    const hit = lane[cuadIndex(next.x, next.y, cols)] ?? -1;
    const fire = hit >= 0;
    const nextSlot = cuadSlot(next.y);
    if (prev && prev.y !== next.y) emitCuadSlot(id, cuadSlot(prev.y), false);
    if (same) return;
    emitCuadSlot(id, nextSlot, fire);
    emitCuadSlot(id, "main", fire);
  }

  function clockCuad(id: string, slot: string) {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item || item.kind !== "cuadricula") return;
    const span = pasoDivCells(item.cuadDiv ?? "negra");
    const row = parseCuadSlot(slot);
    if (row != null) {
      const { cols, rows } = cuadSize(item);
      const y = Math.min(rows - 1, Math.max(0, row));
      const here = cuadHeadRef.current[id] ?? { x: 0, y };
      const x = here.y === y ? (here.x + span) % cols : 0;
      setCuadCell(id, x, y);
      return;
    }
    const analog = cuadAnalog(id);
    if (analog.knobs.length > 0 || analog.fades.length > 0) readCuad(id);
    else stepCuad(id, span);
  }

  function stepCuad(id: string, stride?: number) {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item || item.kind !== "cuadricula") return;
    const { cols, rows } = cuadSize(item);
    const here = cuadHeadRef.current[id] ?? { x: 0, y: 0 };
    const n = Math.max(1, stride ?? pasoDivCells(item.cuadDiv ?? "negra"));
    let next = here;
    for (let i = 0; i < n; i += 1) {
      next = stepCuadCell(
        next.x,
        next.y,
        cols,
        rows,
        item.cuadDir ?? "derecha",
      );
    }
    setCuadCell(id, next.x, next.y);
  }

  function readCuad(id: string) {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item || item.kind !== "cuadricula") return;
    const analog = cuadAnalog(id);
    if (analog.knobs.length === 0 && analog.fades.length === 0) return;
    const { cols, rows } = cuadSize(item);
    if (analog.knobs.length >= 2) {
      const x = Math.round(knobUnit(analog.knobs[0]) * (cols - 1));
      const y = Math.round(knobUnit(analog.knobs[1]) * (rows - 1));
      setCuadCell(id, x, y);
      return;
    }
    const angle =
      analog.knobs.length > 0
        ? knobUnit(analog.knobs[0])
        : analog.fades[0].fadeValue / 100;
    const radius =
      analog.knobs.length > 0 && analog.fades.length > 0
        ? analog.fades[0].fadeValue / 100
        : analog.knobs.length > 0
          ? 1
          : analog.fades[0].fadeValue / 100;
    const cell = cellFromClock(cols, rows, angle, radius);
    setCuadCell(id, cell.x, cell.y);
  }

  function sendCv(sourceId: string, value: number, fromPaso = false) {
    const source = itemsRef.current.find((item) => item.id === sourceId);
    if (!source) return;
    if (!fromPaso) {
      stampPasoFrom(sourceId, value);
      feedPasoIns(sourceId, value);
    }
    for (const liga of ligasRef.current) {
      if (liga.from.itemId !== sourceId) continue;
      const target = itemsRef.current.find(
        (item) => item.id === liga.to.itemId,
      );
      if (target && isVoiceKind(target.kind)) {
        applyOndaFrom(source, target.id, value);
      }
      if (target?.kind === "cuadricula" && parseCuadSlot(liga.to.slot) == null) {
        readCuad(target.id);
      }
    }
  }

  function patchItem(id: string, patch: Partial<BoardItem>) {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }

  function commitItem(id: string, patch: Partial<BoardItem>) {
    pushHistory();
    patchItem(id, patch);
  }

  function applyZoom(next: number, clientX?: number, clientY?: number) {
    const view = viewRef.current;
    const prev = zoomRef.current;
    const z = Math.min(
      ZOOM_MAX,
      Math.max(ZOOM_MIN, Math.round(next * 100) / 100),
    );
    zoomRef.current = z;
    setZoom(z);
    if (!view || z === prev) return;

    const rect = view.getBoundingClientRect();
    const cx = clientX ?? rect.left + rect.width / 2;
    const cy = clientY ?? rect.top + rect.height / 2;
    const wx = (cx - rect.left + view.scrollLeft) / prev;
    const wy = (cy - rect.top + view.scrollTop) / prev;
    requestAnimationFrame(() => {
      view.scrollLeft = wx * z - (cx - rect.left);
      view.scrollTop = wy * z - (cy - rect.top);
    });
  }

  function nudgeZoom(dir: number) {
    applyZoom(zoomRef.current * (dir > 0 ? 1.15 : 1 / 1.15));
  }

  function applyBpm(next: number) {
    const value = clampBpm(next);
    bpmRef.current = value;
    setMasterBpm(value);
    setBpm(value);
    setBpmText(null);
  }

  function nudgeBpm(dir: number, fine = false) {
    applyBpm(bpmRef.current + dir * (fine ? 0.1 : 1));
  }

  function commitBpmText(text: string) {
    const next = parseBpm(text);
    setBpmText(null);
    if (next == null) return;
    applyBpm(next);
  }

  function startPan(event: PointerEvent<HTMLDivElement>) {
    const view = viewRef.current;
    if (!view) return;
    panDrag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: view.scrollLeft,
      top: view.scrollTop,
    };
    view.setPointerCapture(event.pointerId);
    setHand(true);
    event.preventDefault();
    event.stopPropagation();
  }

  function movePan(event: PointerEvent<HTMLDivElement>) {
    const pan = panDrag.current;
    const view = viewRef.current;
    if (!pan || !view || event.pointerId !== pan.pointerId) return;
    view.scrollLeft = pan.left - (event.clientX - pan.x);
    view.scrollTop = pan.top - (event.clientY - pan.y);
  }

  function endPan(event: PointerEvent<HTMLDivElement>) {
    const pan = panDrag.current;
    if (!pan || event.pointerId !== pan.pointerId) return;
    panDrag.current = null;
    setHand(spaceHeld.current);
  }

  function onBoardPointerDown(event: PointerEvent<HTMLDivElement>) {
    void resumeAudioContext();
    if (event.button === 1 || (event.button === 0 && spaceHeld.current)) {
      startPan(event);
      return;
    }
    if (event.button !== 0) return;
    if (boardTool && boardTool !== "knife" && boardTool !== "mask") return;
    if (patchDrag || moveDrag || resizeDrag) return;
    const cell = cellFromPoint(event.clientX, event.clientY);
    if (!cell) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    if (placing) setSelectedIds([]);
    setDragStart(cell);
    setDragCurrent(cell);
  }

  function onItemGrab(
    item: BoardItem,
    event: PointerEvent<HTMLDivElement>,
  ) {
    void resumeAudioContext();
    if (placing || boardTool) return;
    const cell = isFreeItem(item.kind)
      ? fineCellFromPoint(event.clientX, event.clientY)
      : cellFromPoint(event.clientX, event.clientY);
    if (!cell) return;

    beginHistory();
    skipTrigger.current = false;
    boardRef.current?.setPointerCapture(event.pointerId);
    const selected = selectedIdsRef.current.includes(item.id)
      ? selectedIdsRef.current
      : [item.id];
    const moveIds = expandMoveIds(selected, itemsRef.current);
    const group = itemsRef.current
      .filter((entry) => moveIds.includes(entry.id))
      .map((entry) => {
        if (!isFreeItem(entry.kind)) {
          return {
            id: entry.id,
            kind: entry.kind,
            colStart: entry.colStart,
            colEnd: entry.colEnd,
            rowStart: entry.rowStart,
            rowEnd: entry.rowEnd,
          };
        }
        const rowStart = Math.round(entry.rowStart);
        const height = Math.max(1, Math.round(entry.rowEnd) - rowStart);
        return {
          id: entry.id,
          kind: entry.kind,
          colStart: entry.colStart,
          colEnd: entry.colEnd,
          rowStart,
          rowEnd: rowStart + height,
        };
      });
    const origin = group.find((part) => part.id === item.id) ?? item;
    setMoveDrag({
      id: item.id,
      grabCol: cell.col - origin.colStart,
      grabRow: cell.row - origin.rowStart,
      width: origin.colEnd - origin.colStart,
      height: origin.rowEnd - origin.rowStart,
      group,
    });
  }

  function onItemResize(
    item: BoardItem,
    event: PointerEvent<HTMLDivElement>,
    edge: "n" | "s" | "e" | "w" | "se" = "se",
  ) {
    if (placing || boardTool) return;
    beginHistory();
    boardRef.current?.setPointerCapture(event.pointerId);
    setResizeDrag({
      id: item.id,
      colStart: item.colStart,
      rowStart: item.rowStart,
      colEnd: item.colEnd,
      rowEnd: item.rowEnd,
      edge: isFreeItem(item.kind) ? edge : "se",
      tapeCols: item.tapeCols ?? item.colEnd - item.colStart,
      lockPitch:
        item.kind === "sample" &&
        ((item.sampleFit ?? "tono") === "grilla") !== event.altKey,
    });
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (panDrag.current) {
      movePan(event);
      return;
    }
    const drag = patchDragRef.current;
    if (drag) {
      const point = pointFromClient(event.clientX, event.clientY);
      if (!point) return;
      setPatchDrag({ ...drag, x: point.x, y: point.y });
      return;
    }

    const grab = cableGrabRef.current;
    if (grab) {
      const point = pointFromClient(event.clientX, event.clientY);
      if (!point) return;
      if (Math.hypot(point.x - grab.x, point.y - grab.y) < 0.35) return;
      const liga = ligasRef.current.find((entry) => entry.id === grab.ligaId);
      cableGrabRef.current = null;
      if (!liga) return;
      const fromItem = itemsRef.current.find((item) => item.id === liga.from.itemId);
      const toItem = itemsRef.current.find((item) => item.id === liga.to.itemId);
      if (!fromItem || !toItem) return;
      const from = portAnchor(fromItem, liga.from);
      const to = portAnchor(toItem, liga.to);
      if (!from || !to) return;
      const unplugFrom =
        Math.hypot(point.x - from.x, point.y - from.y) <
        Math.hypot(point.x - to.x, point.y - to.y);
      skipTrigger.current = true;
      unplugLiga(liga, unplugFrom ? liga.to : liga.from, point);
      return;
    }

    const fine =
      (resizeDrag != null &&
        isFreeItem(
          itemsRef.current.find((item) => item.id === resizeDrag.id)?.kind ?? "",
        )) ||
      (moveDrag != null &&
        isFreeItem(
          itemsRef.current.find((item) => item.id === moveDrag.id)?.kind ?? "",
        ));
    const cell = fine
      ? fineCellFromPoint(event.clientX, event.clientY)
      : cellFromPoint(event.clientX, event.clientY);
    if (!cell) return;

    if (dragStart) {
      setDragCurrent(cell);
      return;
    }

    if (resizeDrag) {
      const current = items.find((item) => item.id === resizeDrag.id);
      const next = resizeRect(
        resizeDrag,
        cell,
        current != null && isFreeItem(current.kind),
      );
      if (!current) return;
      if (
        next.colStart === current.colStart &&
        next.colEnd === current.colEnd &&
        next.rowStart === current.rowStart &&
        next.rowEnd === current.rowEnd
      ) {
        return;
      }
      const blocked =
        occupies(current) &&
        items.some(
          (item) =>
            item.id !== resizeDrag.id &&
            occupies(item) &&
            overlaps(item, next),
        );
      if (blocked) return;
      const origW = Math.max(0.001, resizeDrag.colEnd - resizeDrag.colStart);
      const nextW = next.colEnd - next.colStart;
      const lockPitch =
        current.kind === "sample" &&
        Boolean(resizeDrag.lockPitch) &&
        (resizeDrag.edge === "e" || resizeDrag.edge === "w");
      const tapeCols = lockPitch
        ? (resizeDrag.tapeCols ?? origW) * (nextW / origW)
        : current.tapeCols;
      commitHistory();
      setItems((currentItems) =>
        currentItems.map((item) =>
          item.id === resizeDrag.id
            ? { ...item, ...next, ...(lockPitch ? { tapeCols } : {}) }
            : item,
        ),
      );
      return;
    }

    if (!moveDrag) return;

    const leader = moveDrag.group.find((part) => part.id === moveDrag.id);
    if (!leader) return;
    const want = moveRect(
      moveDrag,
      cell,
      isFreeItem(leader.kind),
    );
    const { dCol, dRow } = clampGroupDelta(
      moveDrag.group,
      want.colStart - leader.colStart,
      want.rowStart - leader.rowStart,
    );

    const current = items.find((item) => item.id === moveDrag.id);
    if (
      current &&
      current.colStart === leader.colStart + dCol &&
      current.rowStart === leader.rowStart + dRow
    ) {
      return;
    }

    const moving = new Set(moveDrag.group.map((part) => part.id));
    const nextParts = moveDrag.group.map((part) => ({
      ...part,
      ...shiftRect(part, dCol, dRow),
    }));
    const blocked = nextParts.some(
      (part) =>
        occupies(part) &&
        items.some(
          (item) =>
            !moving.has(item.id) && occupies(item) && overlaps(item, part),
        ),
    );
    if (blocked) return;

    skipTrigger.current = true;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }

    const byId = new Map(nextParts.map((part) => [part.id, part]));
    commitHistory();
    setItems((currentItems) =>
      currentItems.map((item) => {
        const next = byId.get(item.id);
        if (!next) return item;
        return {
          ...item,
          colStart: next.colStart,
          colEnd: next.colEnd,
          rowStart: next.rowStart,
          rowEnd: next.rowEnd,
        };
      }),
    );
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    eraseStroke.current = false;
    lastAnchorMove.current = null;
    if (panDrag.current) {
      endPan(event);
      return;
    }
    const drag = patchDragRef.current;
    if (drag) {
      connectPorts(drag.from, portFromPoint(event.clientX, event.clientY), {
        moveId: drag.moveId,
        originalFrom: drag.originalFrom,
        originalTo: drag.originalTo,
      });
      setPatchDrag(null);
      skipTrigger.current = false;
      setDragStart(null);
      setDragCurrent(null);
      setMoveDrag(null);
      setResizeDrag(null);
      return;
    }
    cableGrabRef.current = null;

    if (dragStart && dragCurrent) {
      if (boardTool === "knife") {
        sliceWithKnife(dragStart, dragCurrent);
        skipTrigger.current = false;
        setDragStart(null);
        setDragCurrent(null);
        setMoveDrag(null);
        setResizeDrag(null);
        return;
      }
      if (boardTool === "mask") {
        placeMask(toRect(dragStart, dragCurrent));
        skipTrigger.current = false;
        setDragStart(null);
        setDragCurrent(null);
        setMoveDrag(null);
        setResizeDrag(null);
        return;
      }
      const rect = toRect(dragStart, dragCurrent);

      if (placing) {
        const choice =
          KINDS.find((kind) => kind.id === draftKind) ?? CONTROLS[0];
        placeKind(choice, rect);
        lastEmptyRect.current = rect;
      } else {
        const hits = (() => {
          const all = itemsRef.current.filter(
            (item) => !item.masked && overlaps(item, rect),
          );
          const solid = all.filter(occupies);
          return (solid.length > 0 ? solid : all).map((item) => item.id);
        })();
        if (hits.length === 0) lastEmptyRect.current = rect;
        const cableHits = showLigas ? ligasInRect(rect) : [];
        if (event.shiftKey) {
          const extra = new Set(selectedIdsRef.current);
          for (const id of hits) extra.add(id);
          setSelectedIds([...extra]);
          const cables = new Set(selectedLigaIdsRef.current);
          for (const id of cableHits) cables.add(id);
          setSelectedLigaIds([...cables]);
        } else {
          setSelectedIds(hits);
          setSelectedLigaIds(cableHits);
        }
      }
    }

    skipTrigger.current = false;
    setDragStart(null);
    setDragCurrent(null);
    setMoveDrag(null);
    setResizeDrag(null);
    discardPendingHistory();
  }

  useEffect(() => {
    onSampleEnded((id) => pulseFromRef.current(id));
    return () => onSampleEnded(null);
  }, []);

  useEffect(() => {
    setItems((current) => withDemoItems(current));
    setLigas((current) => withDemoLigas(current));
  }, []);

  useEffect(() => {
    const saved = readSavedBoard();
    if (!saved?.buffers || Object.keys(saved.buffers).length === 0) return;
    const ctx = getAudioContext();
    const next = new Map<string, { name: string; buffer: AudioBuffer }>();
    for (const [id, entry] of Object.entries(saved.buffers)) {
      try {
        next.set(id, decodeAudioBuffer(ctx, entry));
      } catch {
        // skip a bad sample
      }
    }
    if (next.size > 0) restoreSampleBuffers(next);
  }, []);

  useEffect(() => {
    setMasterBpm(bpm);
    startMasterClock();
  }, [bpm]);

  useEffect(() => {
    function sync() {
      setFullScreen(
        Boolean(
          document.fullscreenElement ??
            (document as Document & { webkitFullscreenElement?: Element })
              .webkitFullscreenElement,
        ),
      );
    }
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync);
    };
  }, []);

  useEffect(() => {
    startMasterClock();
    function onTick(event: Event) {
      const tick = (event as CustomEvent<number>).detail;
      if (tick % CELLS_PER_BEAT !== 0) return;
      const node = beatDotRef.current;
      if (!node) return;
      node.style.opacity = "1";
      window.setTimeout(() => {
        if (node === beatDotRef.current) node.style.opacity = "0.22";
      }, 70);
    }
    window.addEventListener(CLOCK_TICK, onTick);
    return () => {
      window.removeEventListener(CLOCK_TICK, onTick);
      stopMasterClock();
    };
  }, []);

  useEffect(() => {
    function onTick(event: Event) {
      const tick = (event as CustomEvent<number>).detail;
      for (const id of [...cuadLiveRef.current]) {
        const analog = cuadAnalog(id);
        if (analog.knobs.length > 0 || analog.fades.length > 0) {
          readCuad(id);
          continue;
        }
        const item = itemsRef.current.find((entry) => entry.id === id);
        if (!item || item.kind !== "cuadricula") continue;
        const { cols, rows } = cuadSize(item);
        const span = pasoDivCells(item.cuadDiv ?? "negra");
        const next = cuadHeadFromTick(
          tick,
          cols,
          rows,
          item.cuadDir ?? "derecha",
          span,
        );
        const prev = cuadHeadRef.current[id];
        if (prev?.x === next.x && prev?.y === next.y) continue;
        setCuadCell(id, next.x, next.y);
      }
    }
    window.addEventListener(CLOCK_TICK, onTick);
    return () => window.removeEventListener(CLOCK_TICK, onTick);
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        event.target instanceof HTMLElement &&
        /input|textarea|select/i.test(event.target.tagName)
      ) {
        return;
      }
      if (event.key === "Escape") {
        const drag = patchDragRef.current;
        if (drag?.moveId) restoreMovedLiga(drag);
        cableGrabRef.current = null;
        setPlacing(false);
        setBoardTool(null);
        setSelectedIds([]);
        setSelectedLigaIds([]);
        setPatchDrag(null);
        setMoveDrag(null);
        setResizeDrag(null);
        setMenu(null);
      }

      if (
        (event.key === "Backspace" || event.key === "Delete") &&
        (selectedIds.length > 0 || selectedLigaIds.length > 0)
      ) {
        event.preventDefault();
        deleteSelected();
      }
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedIds, selectedLigaIds]);

  useEffect(() => {
    setLigas((current) => {
      const next = current.filter((liga) => {
        const fromItem = items.find((item) => item.id === liga.from.itemId);
        const toItem = items.find((item) => item.id === liga.to.itemId);
        return (
          fromItem != null &&
          toItem != null &&
          portAnchor(fromItem, liga.from) != null &&
          portAnchor(toItem, liga.to) != null
        );
      });
      return next.length === current.length ? current : next;
    });
  }, [items]);

  useEffect(() => {
    const oscIds = new Set(
      items.filter((item) => item.kind === "onda").map((item) => item.id),
    );
    const sampleIds = new Set(
      items.filter((item) => item.kind === "sample").map((item) => item.id),
    );

    if (oscIds.size === 0 && sampleIds.size === 0) {
      holdersRef.current.clear();
      dropAllOscVoices();
      dropMissingSampleVoices(new Set());
      setOndaHeld({});
      return;
    }

    for (const id of oscIds) {
      const item = items.find((entry) => entry.id === id);
      if (!item) continue;
      getOscVoice(id).setWave(item.ondaWave);
    }
    for (const id of sampleIds) {
      const item = items.find((entry) => entry.id === id);
      if (!item) continue;
      getSampleVoice(id);
      const width = item.colEnd - item.colStart;
      if (sampleWidthRef.current.get(id) !== width) {
        sampleWidthRef.current.set(id, width);
        applySamplePitch(item);
      }
    }
    for (const id of [...sampleWidthRef.current.keys()]) {
      if (!sampleIds.has(id)) sampleWidthRef.current.delete(id);
    }

    dropMissingOscVoices(oscIds);
    dropMissingSampleVoices(sampleIds);

    for (const liga of ligas) {
      const source = items.find((item) => item.id === liga.from.itemId);
      const target = items.find((item) => item.id === liga.to.itemId);
      if (!source || !target || !isVoiceKind(target.kind)) continue;
      if (source.kind === "knob" || source.kind === "fadeing") {
        applyOndaFrom(source, target.id);
      }
      if (source.kind === "pad") {
        const holding = holdersRef.current.get(target.id);
        const padOn = Boolean(
          holding && [...holding].some((key) => key.includes(source.id)),
        );
        if (padOn) applyPadPitch(source, target.id);
      }
    }

    pruneOndaHolds();
  }, [items, ligas]);

  useEffect(() => {
    function typing(target: EventTarget | null) {
      return (
        target instanceof HTMLElement &&
        /input|textarea|select/i.test(target.tagName)
      );
    }
    function onKeyDown(event: KeyboardEvent) {
      if (typing(event.target)) return;
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "z"
      ) {
        event.preventDefault();
        if (event.shiftKey) redoBoard();
        else undoBoard();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redoBoard();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "a") {
        event.preventDefault();
        setPlacing(false);
        if (selectedLigaIdsRef.current.length > 0 || event.shiftKey) {
          setSelectedIds([]);
          setSelectedLigaIds(ligasRef.current.map((liga) => liga.id));
          return;
        }
        setSelectedLigaIds([]);
        setSelectedIds(itemsRef.current.map((item) => item.id));
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveBoardRef.current();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "c") {
        event.preventDefault();
        copySelected();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "v") {
        event.preventDefault();
        pasteClipboard();
        return;
      }
      if (event.code === "Space" && !event.repeat) {
        event.preventDefault();
        spaceHeld.current = true;
        setHand(true);
        return;
      }
      if (event.code === "Equal" || event.code === "NumpadAdd") {
        event.preventDefault();
        nudgeZoom(1);
        return;
      }
      if (event.code === "Minus" || event.code === "NumpadSubtract") {
        event.preventDefault();
        nudgeZoom(-1);
        return;
      }
      if (event.code === "Digit0" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        applyZoom(1);
      }
    }
    function onKeyUp(event: KeyboardEvent) {
      if (event.code !== "Space") return;
      spaceHeld.current = false;
      if (!panDrag.current) setHand(false);
    }
    function onBlur() {
      spaceHeld.current = false;
      if (!panDrag.current) setHand(false);
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    function onWheel(event: WheelEvent) {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
      applyZoom(
        zoomRef.current * Math.pow(2, -event.deltaY / 280),
        event.clientX,
        event.clientY,
      );
    }
    view.addEventListener("wheel", onWheel, { passive: false });
    return () => view.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    return () => {
      dropAllOscVoices();
      dropAllSampleVoices();
      killAllAudio();
    };
  }, []);

  function onBoardContextMenu(event: MouseEvent<HTMLDivElement>) {
    event.preventDefault();
    const cell = cellFromPoint(event.clientX, event.clientY);
    if (!cell) return;

    const hits = itemsRef.current.filter(
      (item) =>
        !item.masked &&
        cell.col >= item.colStart &&
        cell.col < item.colEnd &&
        cell.row >= item.rowStart &&
        cell.row < item.rowEnd,
    );
    const rank = (kind: string) =>
      kind === "carcasa"
        ? 0
        : kind === "zona"
          ? 1
          : kind === "mascara"
            ? 4
            : isTapeKind(kind)
              ? 3
              : 2;
    const hit = [...hits].sort((a, b) => rank(b.kind) - rank(a.kind))[0];

    if (hit?.kind === "sample" || hit?.kind === "segmento") {
      if (
        !selectedIdsRef.current.includes(hit.id) ||
        selectedIdsRef.current.length <= 1
      ) {
        setSelectedIds([hit.id]);
      }
      setMenu({
        type: "item",
        id: hit.id,
        x: event.clientX,
        y: event.clientY,
        at:
          hit.kind === "sample" && hit.sampleName
            ? fileAtOnSample(hit, event.clientX)
            : undefined,
      });
      return;
    }

    if (hit) {
      if (
        hit.kind !== "knob" &&
        hit.kind !== "fadeing" &&
        hit.kind !== "corredora" &&
        hit.kind !== "cuadricula" &&
        hit.kind !== "onda" &&
        hit.kind !== "pad" &&
        hit.kind !== "paro" &&
        hit.kind !== "mascara"
      ) {
        setMenu(null);
        return;
      }
      if (!selectedIdsRef.current.includes(hit.id)) {
        setSelectedIds([hit.id]);
      }
      setMenu({ type: "item", id: hit.id, x: event.clientX, y: event.clientY });
      return;
    }

    const live =
      dragStart && dragCurrent ? toRect(dragStart, dragCurrent) : null;
    const stored = lastEmptyRect.current;
    const insideStored =
      stored &&
      cell.col >= stored.colStart &&
      cell.col < stored.colEnd &&
      cell.row >= stored.rowStart &&
      cell.row < stored.rowEnd;
    const rect =
      live ??
      (insideStored ? stored : { colStart: cell.col, rowStart: cell.row, colEnd: cell.col + 1, rowEnd: cell.row + 1 });

    setDragStart(null);
    setDragCurrent(null);
    setSelectedIds([]);
    setSelectedLigaIds([]);
    setMenu({ type: "spawn", x: event.clientX, y: event.clientY, rect });
  }

  return (
    <Box
      ref={rootRef}
      sx={{
        display: "grid",
        gridTemplateColumns: "124px 1fr",
        gridTemplateRows: "36px 1fr",
        width: "100%",
        height: "100%",
        minHeight: 0,
        gap: 1,
        backgroundColor: "#000",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 1,
          fontFamily: "ui-monospace, Menlo, monospace",
          fontSize: 11,
          fontWeight: 400,
          letterSpacing: 1.6,
          color: "rgba(255,255,255,0.72)",
        }}
      >
        SONIDERO
        <Box
          ref={beatDotRef}
          title="Pulso"
          sx={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            backgroundColor: "#fff",
            opacity: 0.22,
            transition: "opacity 50ms linear",
          }}
        />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-end",
          paddingRight: 0.5,
        }}
      >
        <Box
          component="button"
          title="Guardar en este navegador"
          onClick={saveBoard}
          sx={{
            padding: "4px 8px",
            border: "1px solid #2a2a2a",
            borderRadius: 0.5,
            backgroundColor: "transparent",
            color:
              saveFlash === "fail"
                ? "#f44336"
                : saveFlash === "ok"
                  ? "#fff"
                  : "rgba(255,255,255,0.62)",
            cursor: "pointer",
            fontFamily: "ui-monospace, Menlo, monospace",
            fontSize: 9,
            letterSpacing: 1.2,
            textTransform: "uppercase",
          }}
        >
          {saveFlash === "ok"
            ? "Guardado"
            : saveFlash === "fail"
              ? "Error"
              : "Guardar"}
        </Box>
      </Box>
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 1.25,
          paddingTop: 0.25,
          paddingInline: 0.75,
          minHeight: 0,
          overflowY: "auto",
        }}
      >
        <Box
          component="button"
          title="Colocar"
          onClick={() => {
            setPlacing((value) => !value);
            setBoardTool(null);
            setSelectedIds([]);
            setDragStart(null);
            setDragCurrent(null);
            setMoveDrag(null);
          }}
          sx={{
            width: 28,
            height: 28,
            flexShrink: 0,
            padding: 0,
            border: `1px solid ${placing ? "#fff" : "rgba(255,255,255,0.45)"}`,
            borderRadius: "6px",
            backgroundColor: placing ? "#fff" : "transparent",
            color: placing ? "#111" : "rgba(255,255,255,0.85)",
            fontSize: 18,
            fontWeight: 200,
            lineHeight: 1,
            cursor: "pointer",
            fontFamily: "ui-monospace, Menlo, monospace",
          }}
        >
          +
        </Box>

        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 1,
            width: "100%",
          }}
        >
          {(
            [
              { label: "CTRL", kinds: CONTROLS, cols: 3 },
              { label: "DEV", kinds: DEVICES, cols: 2 },
              { label: "MARK", kinds: MARKS, cols: 3 },
            ] as const
          ).map((group) => (
            <Box
              key={group.label}
              sx={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 0.5,
                width: "100%",
              }}
            >
              <Box sx={sectionTitleSx}>
                {group.label}
              </Box>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: `repeat(${group.cols}, 1fr)`,
                  justifyItems: "center",
                  columnGap: 0.25,
                  rowGap: 0.5,
                  width: "100%",
                }}
              >
                {group.kinds.map((kind) => {
                  const currentKind = selected?.kind ?? draftKind;
                  const active = kind.id === currentKind;
                  return (
                    <ToolButton
                      key={kind.key}
                      label={kind.label}
                      active={active}
                      onClick={() => pickKind(kind)}
                    >
                      <KindIcon kind={kind.id} />
                    </ToolButton>
                  );
                })}
              </Box>
            </Box>
          ))}
        </Box>

        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 0.5,
            width: "100%",
          }}
        >
          <Box sx={sectionTitleSx}>
            TOOLS
          </Box>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              justifyItems: "center",
              columnGap: 0.25,
              width: "100%",
            }}
          >
          <ToolButton
            label="Tijera"
            active={boardTool === "cut"}
            onClick={() => pickTool("cut")}
          >
            <Box
              component="svg"
              viewBox="0 0 24 24"
              sx={{ width: 16, height: 16 }}
            >
              <circle cx="6" cy="7" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.7" />
              <circle cx="6" cy="17" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.7" />
              <path
                d="M8.2 8.4 L20 19 M8.2 15.6 L20 5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </Box>
          </ToolButton>
          <ToolButton
            label="Cuchilla"
            active={boardTool === "knife"}
            onClick={() => pickTool("knife")}
          >
            <Box
              component="svg"
              viewBox="0 0 24 24"
              sx={{ width: 16, height: 16 }}
            >
              <path
                d="M4 18 L16 6 L19 9 L7 21 Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
              <path
                d="M16 6 L18 4 L21 7 L19 9"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
            </Box>
          </ToolButton>
          <ToolButton
            label="Borrador"
            active={boardTool === "erase"}
            onClick={() => pickTool("erase")}
          >
            <Box
              component="svg"
              viewBox="0 0 24 24"
              sx={{ width: 16, height: 16 }}
            >
              <path
                d="M4.8 14.2 L12.2 6.8 A2.2 2.2 0 0 1 15.3 6.8 L18.4 9.9 A2.2 2.2 0 0 1 18.4 13 L8.6 22.8 H4.8 Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
              <path
                d="M10.2 8.8 L16.4 15"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </Box>
          </ToolButton>
          <ToolButton
            label="Grupo"
            active={false}
            onClick={groupSelected}
          >
            <Box
              component="svg"
              viewBox="0 0 24 24"
              sx={{ width: 16, height: 16 }}
            >
              <path
                d="M5 7 H14 V16 H5 Z M10 10 H19 V19 H10"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
            </Box>
          </ToolButton>
          <ToolButton
            label="Seg"
            active={
              selected?.kind === "segmento" ||
              (placing && draftKind === "segmento")
            }
            onClick={pickSegmento}
          >
            <KindIcon kind="segmento" />
          </ToolButton>
          <ToolButton
            label="Máscara"
            active={boardTool === "mask"}
            onClick={() => pickTool("mask")}
          >
            <Box
              component="svg"
              viewBox="0 0 24 24"
              sx={{ width: 16, height: 16 }}
            >
              <rect
                x="5"
                y="5"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeDasharray="3 2"
              />
              <path
                d="M9 12 H15"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </Box>
          </ToolButton>
          </Box>
        </Box>

        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 0.6,
            width: "100%",
            paddingBottom: 0.5,
          }}
        >
          <Box sx={sectionTitleSx}>
            COLOR
          </Box>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 12px)",
              gap: 0.75,
              justifyContent: "center",
            }}
          >
          {PALETTE.map((color) => {
            const active = (selected?.color ?? draftColor) === color;
            const white = color === "#ffffff";
            return (
              <Box
                key={color}
                onClick={() => updateSelected({ color })}
                sx={{
                  width: 12,
                  height: 12,
                  borderRadius: "50%",
                  backgroundColor: color,
                  outline: active ? "1px solid #fff" : "1px solid transparent",
                  outlineOffset: 1,
                  boxShadow: white ? "inset 0 0 0 1px rgba(0,0,0,0.45)" : "none",
                  cursor: "pointer",
                }}
              />
            );
          })}
          <Box
            title="Color random"
            onClick={randomizeSelectedColors}
            sx={{
              width: 12,
              height: 12,
              borderRadius: "50%",
              border: "1px solid rgba(255,255,255,0.4)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "rgba(255,255,255,0.7)",
            }}
          >
            <Box
              component="svg"
              viewBox="0 0 12 12"
              sx={{ width: 7, height: 7, display: "block" }}
            >
              <path
                d="M2 3.5 H6 M8.5 2 L10.5 3.5 L8.5 5 M10 8.5 H6 M3.5 10 L1.5 8.5 L3.5 7"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Box>
          </Box>
          </Box>
        </Box>

        {selectedIds.length > 0 || selectedLigaIds.length > 0 ? (
          <Box
            onClick={deleteSelected}
            sx={{
              fontSize: 18,
              lineHeight: 1,
              color: "#fff",
              cursor: "pointer",
              fontFamily: "ui-monospace, Menlo, monospace",
              marginTop: "auto",
            }}
          >
            ×
          </Box>
        ) : null}
      </Box>

      <Box
        sx={{
          position: "relative",
          minWidth: 0,
          minHeight: 0,
        }}
      >
      <Box
        ref={viewRef}
        onPointerDownCapture={(event) => {
          if (event.button === 1 || (event.button === 0 && spaceHeld.current)) {
            startPan(event);
          }
        }}
        onPointerMove={movePan}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        sx={{
          position: "relative",
          width: "100%",
          height: "100%",
          minWidth: 0,
          minHeight: 0,
          overflow: "auto",
          overscrollBehavior: "none",
          backgroundColor: "#000",
          cursor: hand ? "grab" : undefined,
          "&:active": hand ? { cursor: "grabbing" } : undefined,
          "&::-webkit-scrollbar": {
            width: 10,
            height: 10,
          },
          "&::-webkit-scrollbar-thumb": {
            backgroundColor: "#2a2a2a",
          },
          "&::-webkit-scrollbar-corner": {
            backgroundColor: "#000",
          },
        }}
      >
      <Box
        sx={{
          width: WORLD_W * zoom,
          height: WORLD_H * zoom,
          position: "relative",
        }}
      >
      <Box
        ref={boardRef}
        onPointerDown={onBoardPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={onBoardContextMenu}
        sx={{
          position: "relative",
          width: WORLD_W,
          height: WORLD_H,
          transform: `scale(${zoom})`,
          transformOrigin: "0 0",
          touchAction: "none",
          userSelect: "none",
          cursor: hand
            ? "grab"
            : placing || boardTool || patchDrag
              ? "crosshair"
              : moveDrag
                ? "grabbing"
                : "default",
          backgroundColor: "#1a1a1a",
          backgroundImage: [
            "linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px)",
            "linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)",
            "linear-gradient(to right, rgba(255,255,255,0.1) 1px, transparent 1px)",
            "linear-gradient(to bottom, rgba(255,255,255,0.1) 1px, transparent 1px)",
            "linear-gradient(to right, rgba(255,255,255,0.18) 1px, transparent 1px)",
            "linear-gradient(to bottom, rgba(255,255,255,0.18) 1px, transparent 1px)",
          ].join(", "),
          backgroundSize: [
            `${CELL}px ${CELL}px`,
            `${CELL}px ${CELL}px`,
            `${CELL * CELLS_PER_BEAT}px ${CELL * CELLS_PER_BEAT}px`,
            `${CELL * CELLS_PER_BEAT}px ${CELL * CELLS_PER_BEAT}px`,
            `${CELL * CELLS_PER_BAR}px ${CELL * CELLS_PER_BAR}px`,
            `${CELL * CELLS_PER_BAR}px ${CELL * CELLS_PER_BAR}px`,
          ].join(", "),
        }}
      >
        <Box
          onPointerDown={(event) => {
            if (placing) {
              return;
            }
            if (event.target === event.currentTarget) {
              setSelectedIds([]);
              setSelectedLigaIds([]);
            }
          }}
          sx={{
            ...gridSx,
            position: "absolute",
            inset: 0,
            overflow: "visible",
            zIndex: 5,
            pointerEvents: "none",
            "& > *": {
              pointerEvents:
                placing || boardTool === "knife" || boardTool === "mask"
                  ? "none"
                  : "auto",
            },
          }}
        >
          {[...items]
            .sort((a, b) => {
              const rank = (kind: string) =>
                kind === "carcasa"
                  ? 0
                  : kind === "zona"
                    ? 1
                    : kind === "mascara"
                      ? 4
                      : isTapeKind(kind)
                        ? 3
                        : 2;
              return rank(a.kind) - rank(b.kind);
            })
            .map((item) => (
            <Item
              key={item.id}
              {...item}
              selected={selectedIds.includes(item.id)}
              connected={connectedPorts}
              cvIn={ligas.some((liga) => liga.to.itemId === item.id)}
              allowTrigger={() => !skipTrigger.current}
              onSelect={(event) => {
                if (applyTool(item, event)) {
                  event.stopPropagation();
                  return;
                }
                if (event.shiftKey) {
                  setSelectedIds((current) =>
                    current.includes(item.id)
                      ? current.filter((id) => id !== item.id)
                      : [...current, item.id],
                  );
                  return;
                }
                setSelectedLigaIds([]);
                if (
                  selectedIdsRef.current.includes(item.id) &&
                  selectedIdsRef.current.length > 1
                ) {
                  return;
                }
                setSelectedIds([item.id]);
              }}
              onGrab={(event) => onItemGrab(item, event)}
              onResize={(event, edge) => onItemResize(item, event, edge)}
              onPatchStart={onPatchStart}
              onSend={() => sendFrom(item.id)}
              onTogglePlay={
                item.kind === "paro"
                  ? () => toggleParo(item.id)
                  : item.kind === "pausa"
                    ? () => toggleMasterPause()
                    : item.kind === "rec"
                      ? () => toggleRecArmed()
                      : undefined
              }
              onText={
                item.kind === "texto" || item.kind === "letra"
                  ? (value) => patchItem(item.id, { labelText: value })
                  : undefined
              }
              playOn={item.kind === "paro" ? Boolean(item.playOn) : undefined}
              playMode={item.kind === "paro" ? item.playMode : undefined}
              onRelease={
                isGateKind(item.kind) || item.kind === "corredora"
                  ? () => releaseFrom(item.id)
                  : undefined
              }
              onCv={
                item.kind === "knob" || item.kind === "fadeing"
                  ? (value) => {
                      patchItem(
                        item.id,
                        item.kind === "knob"
                          ? { knobValue: value }
                          : { fadeValue: value },
                      );
                      sendCv(item.id, value);
                    }
                  : undefined
              }
              onArm={
                item.kind === "corredora"
                  ? () => armPaso(item.id)
                  : undefined
              }
              onTogglePaso={
                item.kind === "corredora"
                  ? (step) =>
                      boardTool === "erase"
                        ? clearPasoHit(item.id, step)
                        : togglePasoHit(item.id, step)
                  : undefined
              }
              onToggleCuad={
                item.kind === "cuadricula"
                  ? (x, y) =>
                      boardTool === "erase"
                        ? clearCuadHit(item.id, x, y)
                        : toggleCuadHit(item.id, x, y)
                  : undefined
              }
              erase={boardTool === "erase"}
              cuadHead={
                item.kind === "cuadricula"
                  ? cuadHead[item.id] ?? { x: 0, y: 0 }
                  : undefined
              }
              held={Boolean(padHeld[item.id] || senalBlink[item.id])}
              gated={Boolean(ondaHeld[item.id])}
              scope={
                item.kind === "display"
                  ? displayScopes.get(item.id) ?? null
                  : null
              }
              onStep={
                item.kind === "corredora"
                  ? (step) => triggerFrom(item.id, step)
                  : undefined
              }
              onPickSample={
                item.kind === "sample" ? () => pickSample(item.id) : undefined
              }
              samplePeaks={
                item.kind === "sample"
                  ? (() => {
                      const win = resolveSampleWindow(item);
                      return (
                        peekSampleVoice(item.id)?.preview(
                          Math.max(48, (item.colEnd - item.colStart) * 8),
                          win.start,
                          win.end,
                        ) ?? null
                      );
                    })()
                  : undefined
              }
              sampleViewStart={
                item.kind === "sample"
                  ? resolveSampleWindow(item).start
                  : undefined
              }
              sampleViewEnd={
                item.kind === "sample"
                  ? resolveSampleWindow(item).end
                  : undefined
              }
              anchors={item.kind === "sample" ? item.anchors : undefined}
              sampleMode={item.kind === "sample" ? item.sampleMode : undefined}
              onSampleZoom={
                item.kind === "sample"
                  ? (at, factor) => {
                      const win = resolveSampleWindow(item);
                      const pivot = win.start + at * (win.end - win.start);
                      patchItem(
                        item.id,
                        zoomSpan(win.start, win.end, pivot, factor),
                      );
                    }
                  : undefined
              }
              markers={
                item.kind === "display"
                  ? (() => {
                      const sample = items.find((entry) =>
                        ligas.some(
                          (liga) =>
                            liga.to.itemId === item.id &&
                            liga.from.itemId === entry.id &&
                            entry.kind === "sample",
                        ),
                      );
                      const win = resolveWindow(item, sample);
                      return [
                        { id: "in", at: viewAt(win.start, win) },
                        { id: "out", at: viewAt(win.end, win) },
                        ...items
                          .filter(
                            (entry) =>
                              entry.kind === "knob" &&
                              (entry.knobRole ?? "motor") === "marca" &&
                              ligas.some(
                                (liga) =>
                                  liga.from.itemId === entry.id &&
                                  liga.to.itemId === item.id,
                              ),
                          )
                          .map((entry) => ({
                            id: `marca:${entry.id}`,
                            at: knobUnit(entry),
                          })),
                      ];
                    })()
                  : undefined
              }
              onMarkersChange={
                item.kind === "display"
                  ? (markers) => {
                      const sample = items.find((entry) =>
                        ligas.some(
                          (liga) =>
                            liga.to.itemId === item.id &&
                            liga.from.itemId === entry.id &&
                            entry.kind === "sample",
                        ),
                      );
                      const win = resolveWindow(item, sample);
                      const nextIn = fileAt(
                        markers.find((marker) => marker.id === "in")?.at ?? 0,
                        win,
                      );
                      const nextOut = fileAt(
                        markers.find((marker) => marker.id === "out")?.at ?? 1,
                        win,
                      );
                      patchItem(item.id, {
                        dispIn: Math.min(nextIn, nextOut - 0.05),
                        dispOut: Math.max(nextOut, nextIn + 0.05),
                      });
                    }
                  : undefined
              }
              onMoveAnchor={
                item.kind === "sample"
                  ? (anclaId, t) => moveAnchor(item.id, anclaId, t)
                  : undefined
              }
              onLockAnchor={
                item.kind === "sample"
                  ? (anclaId) => lockAnchor(item.id, anclaId)
                  : undefined
              }
              onAnchor={
                item.kind === "display"
                  ? (at) => {
                      const sample = sampleOnDisplay(item.id);
                      if (!sample) return;
                      const win = resolveWindow(item, sample);
                      toggleAnchor(sample.id, fileAt(at, win));
                    }
                  : undefined
              }
            />
          ))}

          {preview ? (
            <Box
              sx={{
                gridColumn: `${preview.colStart} / ${preview.colEnd}`,
                gridRow: `${preview.rowStart} / ${preview.rowEnd}`,
                pointerEvents: "none",
                backgroundColor: placing
                  ? previewBlocked
                    ? "rgba(244, 67, 54, 0.28)"
                    : `${draftColor}29`
                  : boardTool === "mask"
                    ? `${draftColor}55`
                    : "rgba(255,255,255,0.12)",
                border: placing
                  ? previewBlocked
                    ? "1.5px solid #f44336"
                    : `1.5px solid ${draftColor}`
                  : boardTool === "mask"
                    ? `1.5px solid ${draftColor}`
                    : "1.5px dashed #fff",
              }}
            />
          ) : null}

          {boardTool === "knife" && dragCurrent ? (
            <Box
              sx={{
                gridColumn: `${dragCurrent.col} / ${dragCurrent.col + 1}`,
                gridRow: `1 / ${ROWS + 1}`,
                pointerEvents: "none",
                borderLeft: "1.5px solid #fff",
                backgroundColor: "rgba(255,255,255,0.08)",
              }}
            />
          ) : null}
        </Box>

        <Box
          component="svg"
          viewBox={`0 0 ${COLS} ${ROWS}`}
          preserveAspectRatio="none"
          sx={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            overflow: "visible",
            pointerEvents: "none",
            zIndex: 4,
          }}
        >
          {showLigas
            ? ligas.map((liga) => {
            const fromItem = items.find((item) => item.id === liga.from.itemId);
            const toItem = items.find((item) => item.id === liga.to.itemId);
            if (!fromItem || !toItem) return null;
            if (
              boardTool !== "mask" &&
              (fromItem.masked || toItem.masked)
            ) {
              return null;
            }
            const from = portAnchor(fromItem, liga.from);
            const to = portAnchor(toItem, liga.to);
            if (!from || !to) return null;
            const active = selectedLigaIds.includes(liga.id);
            const d = ligaPath(from, to);
            return (
              <g key={liga.id}>
                <path
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={10}
                  vectorEffect="non-scaling-stroke"
                  style={{ pointerEvents: "stroke", cursor: "pointer" }}
                  onPointerDown={(event) => {
                    if (placing || patchDrag) return;
                    event.stopPropagation();
                    if (boardTool === "erase") {
                      pushHistory();
                      ligasRef.current = ligasRef.current.filter(
                        (entry) => entry.id !== liga.id,
                      );
                      setLigas(ligasRef.current);
                      setSelectedLigaIds((current) =>
                        current.filter((id) => id !== liga.id),
                      );
                      pruneOndaHolds();
                      return;
                    }
                    if (event.shiftKey) {
                      setSelectedLigaIds((current) =>
                        current.includes(liga.id)
                          ? current.filter((id) => id !== liga.id)
                          : [...current, liga.id],
                      );
                      return;
                    }
                    setSelectedIds([]);
                    setSelectedLigaIds([liga.id]);
                    const point = pointFromClient(event.clientX, event.clientY);
                    if (!point) return;
                    boardRef.current?.setPointerCapture(event.pointerId);
                    cableGrabRef.current = {
                      ligaId: liga.id,
                      x: point.x,
                      y: point.y,
                    };
                  }}
                />
                <path
                  d={d}
                  fill="none"
                  stroke={active ? "#fff" : fromItem.color}
                  strokeWidth={active ? 2.5 : 1.75}
                  vectorEffect="non-scaling-stroke"
                  style={{ pointerEvents: "none" }}
                />
              </g>
            );
          })
            : null}

          {patchDrag
            ? (() => {
                const fromItem = items.find(
                  (item) => item.id === patchDrag.from.itemId,
                );
                const colorItem =
                  items.find(
                    (item) =>
                      item.id ===
                      (patchDrag.originalFrom?.itemId ?? patchDrag.from.itemId),
                  ) ?? fromItem;
                const from = fromItem
                  ? portAnchor(fromItem, patchDrag.from)
                  : null;
                if (!fromItem || !from || !colorItem) return null;
                const toDir = patchDrag.from.dir === "out" ? "in" : "out";
                const toSide =
                  from.side === "bottom"
                    ? "top"
                    : from.side === "top"
                      ? "bottom"
                      : from.side === "left"
                        ? "right"
                        : "left";
                return (
                  <Box
                    component="path"
                    d={ligaPath(from, {
                      x: patchDrag.x,
                      y: patchDrag.y,
                      dir: toDir,
                      side: toSide,
                    })}
                    fill="none"
                    stroke={colorItem.color}
                    strokeWidth={1.75}
                    strokeDasharray={patchDrag.moveId ? undefined : "0.35 0.25"}
                    vectorEffect="non-scaling-stroke"
                    sx={{ pointerEvents: "none" }}
                  />
                );
              })()
            : null}
        </Box>
      </Box>
      </Box>
      </Box>
      <Box
        onPointerDown={(event) => event.stopPropagation()}
        sx={{
          position: "absolute",
          right: 12,
          bottom: 12,
          zIndex: 8,
          display: "flex",
          alignItems: "center",
          gap: 0.25,
          padding: "2px",
          backgroundColor: "#111",
          border: "1px solid #333",
          borderRadius: 1,
          fontFamily: "ui-monospace, Menlo, monospace",
          fontSize: 11,
          letterSpacing: 1,
          color: "#fff",
        }}
      >
        <Box
          component="button"
          title="Más lento"
          onClick={(event) => nudgeBpm(-1, event.shiftKey)}
          sx={zoomBtnSx}
        >
          −
        </Box>
        <Box
          component="input"
          title="BPM (negra)"
          value={bpmText ?? formatBpm(bpm)}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          inputMode="decimal"
          onFocus={(event: FocusEvent<HTMLInputElement>) => {
            skipBpmCommit.current = false;
            setBpmText(formatBpm(bpm));
            event.currentTarget.select();
          }}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            setBpmText(event.target.value);
          }}
          onBlur={() => {
            if (skipBpmCommit.current) {
              skipBpmCommit.current = false;
              setBpmText(null);
              return;
            }
            commitBpmText(bpmText ?? formatBpm(bpm));
          }}
          onKeyDown={(event: ReactKeyboardEvent<HTMLInputElement>) => {
            event.stopPropagation();
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
            if (event.key === "Escape") {
              event.preventDefault();
              skipBpmCommit.current = true;
              setBpmText(null);
              event.currentTarget.blur();
            }
          }}
          sx={{
            ...zoomBtnSx,
            width: 64,
            fontSize: 10,
            letterSpacing: 0.4,
            textAlign: "center",
            outline: "none",
            cursor: "text",
            "&:focus": {
              color: "#fff",
              backgroundColor: "#1c1c1c",
            },
          }}
        />
        <Box
          component="button"
          title="Más rápido"
          onClick={(event) => nudgeBpm(1, event.shiftKey)}
          sx={zoomBtnSx}
        >
          +
        </Box>
        <Box
          sx={{
            width: 1,
            height: 14,
            marginInline: 0.5,
            backgroundColor: "#333",
          }}
        />
        <Box
          component="button"
          title={showLigas ? "Ocultar cables" : "Mostrar cables"}
          onClick={() => setShowLigas((on) => !on)}
          sx={{
            ...zoomBtnSx,
            width: 28,
            color: showLigas ? "#fff" : "rgba(255,255,255,0.32)",
          }}
        >
          <Box
            component="svg"
            viewBox="0 0 24 24"
            sx={{ width: 14, height: 14, display: "block", margin: "0 auto" }}
          >
            {showLigas ? (
              <>
                <path
                  d="M2.5 12 C6 6.5 10 5 12 5 C14 5 18 6.5 21.5 12 C18 17.5 14 19 12 19 C10 19 6 17.5 2.5 12 Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
                <circle
                  cx="12"
                  cy="12"
                  r="2.4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                />
              </>
            ) : (
              <>
                <path
                  d="M3 12 C6.5 7 10 5.5 12 5.5 C14 5.5 17.5 7 21 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
                <path
                  d="M5 19 L19 5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
              </>
            )}
          </Box>
        </Box>
        <Box
          component="button"
          title="Alejar"
          onClick={() => nudgeZoom(-1)}
          sx={zoomBtnSx}
        >
          −
        </Box>
        <Box
          component="button"
          title="100%"
          onClick={() => applyZoom(1)}
          sx={{
            ...zoomBtnSx,
            width: 48,
            fontSize: 10,
          }}
        >
          {Math.round(zoom * 100)}%
        </Box>
        <Box
          component="button"
          title="Acercar"
          onClick={() => nudgeZoom(1)}
          sx={zoomBtnSx}
        >
          +
        </Box>
        <Box
          sx={{
            width: 1,
            height: 14,
            marginInline: 0.5,
            backgroundColor: "#333",
          }}
        />
        <Box
          component="button"
          title={fullScreen ? "Salir de pantalla completa" : "Pantalla completa"}
          onClick={() => {
            const node = rootRef.current;
            const doc = document as Document & {
              webkitFullscreenElement?: Element;
              webkitExitFullscreen?: () => Promise<void>;
            };
            const active =
              document.fullscreenElement ?? doc.webkitFullscreenElement;
            if (active) {
              if (document.exitFullscreen) void document.exitFullscreen();
              else void doc.webkitExitFullscreen?.();
              return;
            }
            const target = node as HTMLElement & {
              webkitRequestFullscreen?: () => Promise<void>;
            };
            if (target.requestFullscreen) void target.requestFullscreen();
            else void target.webkitRequestFullscreen?.();
          }}
          sx={{
            ...zoomBtnSx,
            width: 28,
          }}
        >
          <Box
            component="svg"
            viewBox="0 0 24 24"
            sx={{ width: 14, height: 14, display: "block", margin: "0 auto" }}
          >
            {fullScreen ? (
              <path
                d="M9 3 V9 H3 M21 9 H15 V3 M15 21 V15 H21 M3 15 H9 V21"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : (
              <path
                d="M9 3 H3 V9 M15 3 H21 V9 M21 15 V21 H15 M9 21 H3 V15"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </Box>
        </Box>
      </Box>
      </Box>

      <Menu
        open={Boolean(menu)}
        onClose={() => setMenu(null)}
        anchorReference="anchorPosition"
        anchorPosition={
          menu ? { top: menu.y, left: menu.x } : undefined
        }
        slotProps={{
          paper: {
            sx: {
              backgroundColor: "#111",
              color: "#fff",
              border: "1px solid #333",
              borderRadius: 1,
              minWidth: 140,
            },
          },
        }}
      >
        {menu?.type === "spawn" ? (
          <>
            {(
              [
                { label: "CTRL", kinds: CONTROLS },
                { label: "DEV", kinds: DEVICES },
                { label: "MARK", kinds: MARKS },
                { label: "TOOLS", kinds: TAPE_TOOLS },
              ] as const
            ).map((group, index) => (
              <Box key={group.label}>
                {index > 0 ? (
                  <Divider sx={{ my: 0.5, borderColor: "rgba(255,255,255,0.12)" }} />
                ) : null}
                <Box
                  sx={{
                    ...menuItemSx,
                    px: 2,
                    py: 0.75,
                    color: "rgba(255,255,255,0.35)",
                    pointerEvents: "none",
                  }}
                >
                  {group.label}
                </Box>
                {group.kinds.map((kind) => (
                  <MenuItem
                    key={kind.key}
                    selected={kind.id === draftKind}
                    onClick={() => {
                      if (menu.type !== "spawn") return;
                      placeKind(kind, menu.rect);
                      setMenu(null);
                    }}
                    sx={menuItemSx}
                  >
                    {kind.label}
                  </MenuItem>
                ))}
              </Box>
            ))}
          </>
        ) : null}

        {menu?.type === "item" && selectedIds.length > 1 ? (
          <>
            <MenuItem
              onClick={() => {
                groupSelected();
                setMenu(null);
              }}
              sx={menuItemSx}
            >
              {(() => {
                const picked = items.filter((item) =>
                  selectedIds.includes(item.id),
                );
                const gid = picked[0]?.groupId;
                if (gid && picked.every((item) => item.groupId === gid)) {
                  return "Desagrupar";
                }
                return canRenderTape(picked) ? "Render" : "Agrupar";
              })()}
            </MenuItem>
            <MenuItem
              onClick={() => {
                randomizeSelectedColors();
                setMenu(null);
              }}
              sx={menuItemSx}
            >
              Random
            </MenuItem>
            <Divider sx={{ my: 0.5, borderColor: "rgba(255,255,255,0.12)" }} />
          </>
        ) : null}

        {menuTarget?.kind === "pad"
          ? (
              <>
                {notesInOctave(menuTarget.padNote ?? 48).map((option) => (
                  <MenuItem
                    key={option.midi}
                    selected={(menuTarget.padNote ?? 48) === option.midi}
                    onClick={() => {
                      commitItem(menuTarget.id, { padNote: option.midi });
                      sendPadPitch(menuTarget.id, option.midi);
                      setMenu(null);
                    }}
                    sx={menuItemSx}
                  >
                    {option.label}
                  </MenuItem>
                ))}
                <MenuItem
                  onClick={() => {
                    const next = noteShiftOct(menuTarget.padNote ?? 48, -1);
                    commitItem(menuTarget.id, { padNote: next });
                    sendPadPitch(menuTarget.id, next);
                  }}
                  sx={menuItemSx}
                >
                  Oct −
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    const next = noteShiftOct(menuTarget.padNote ?? 48, 1);
                    commitItem(menuTarget.id, { padNote: next });
                    sendPadPitch(menuTarget.id, next);
                  }}
                  sx={menuItemSx}
                >
                  Oct +
                </MenuItem>
              </>
            )
          : null}

        {menuTarget?.kind === "knob"
          ? (
              <>
                {(
                  [
                    { id: "absoluto" as const, label: "Absoluto" },
                    { id: "relativo" as const, label: "Relativo" },
                  ]
                ).map((option) => (
                  <MenuItem
                    key={option.id}
                    selected={menuTarget.knobMode === option.id}
                    onClick={() => {
                      commitItem(menuTarget.id, { knobMode: option.id });
                      setMenu(null);
                    }}
                    sx={menuItemSx}
                  >
                    {option.label}
                  </MenuItem>
                ))}
                <Divider sx={{ my: 0.5, borderColor: "rgba(255,255,255,0.12)" }} />
                {(
                  [
                    { id: "motor" as const, label: "Motor" },
                    { id: "nivel" as const, label: "Nivel" },
                    { id: "marca" as const, label: "Marca" },
                  ]
                ).map((option) => (
                  <MenuItem
                    key={option.id}
                    selected={(menuTarget.knobRole ?? "motor") === option.id}
                    onClick={() => {
                      commitItem(menuTarget.id, { knobRole: option.id });
                      setMenu(null);
                    }}
                    sx={menuItemSx}
                  >
                    {option.label}
                  </MenuItem>
                ))}
              </>
            )
          : null}

        {menuTarget?.kind === "onda"
          ? (
              <>
                {(
                  [
                    { id: "sine" as const, label: "Seno" },
                    { id: "square" as const, label: "Cuadrada" },
                    { id: "sawtooth" as const, label: "Sierra" },
                    { id: "triangle" as const, label: "Triángulo" },
                    { id: "noise" as const, label: "Ruido" },
                  ]
                ).map((option) => (
                  <MenuItem
                    key={option.id}
                    selected={menuTarget.ondaWave === option.id}
                    onClick={() => {
                      commitItem(menuTarget.id, { ondaWave: option.id });
                      peekOscVoice(menuTarget.id)?.setWave(option.id);
                      setMenu(null);
                    }}
                    sx={menuItemSx}
                  >
                    {option.label}
                  </MenuItem>
                ))}
                <Divider sx={{ my: 0.5, borderColor: "rgba(255,255,255,0.12)" }} />
                {(
                  [
                    { id: "sostener" as const, label: "Sostener" },
                    { id: "golpe" as const, label: "Golpe" },
                  ]
                ).map((option) => (
                  <MenuItem
                    key={option.id}
                    selected={(menuTarget.ondaHit ?? "sostener") === option.id}
                    onClick={() => {
                      commitItem(menuTarget.id, { ondaHit: option.id });
                      setMenu(null);
                    }}
                    sx={menuItemSx}
                  >
                    {option.label}
                  </MenuItem>
                ))}
              </>
            )
          : null}

        {menuTarget?.kind === "sample" ? (
          <>
            {(
              [
                { id: "play" as const, label: "Play" },
                { id: "chop" as const, label: "Chop" },
                { id: "loop" as const, label: "Loop" },
              ]
            ).map((option) => (
              <MenuItem
                key={option.id}
                selected={modeOfSample(menuTarget) === option.id}
                onClick={() => {
                  commitItem(menuTarget.id, { sampleMode: option.id });
                  setMenu(null);
                }}
                sx={menuItemSx}
              >
                {option.label}
              </MenuItem>
            ))}
            <Divider sx={{ my: 0.5, borderColor: "rgba(255,255,255,0.12)" }} />
            {(
              [
                { id: "tono" as const, label: "Tono" },
                { id: "grilla" as const, label: "Grilla" },
              ]
            ).map((option) => (
              <MenuItem
                key={option.id}
                selected={(menuTarget.sampleFit ?? "tono") === option.id}
                onClick={() => {
                  commitItem(menuTarget.id, { sampleFit: option.id });
                  setMenu(null);
                }}
                sx={menuItemSx}
              >
                {option.label}
              </MenuItem>
            ))}
            <Divider sx={{ my: 0.5, borderColor: "rgba(255,255,255,0.12)" }} />
            <MenuItem
              onClick={() => {
                pickSample(menuTarget.id);
                setMenu(null);
              }}
              sx={menuItemSx}
            >
              Cargar
            </MenuItem>
            {menu?.type === "item" && menu.at != null ? (
              <MenuItem
                onClick={() => {
                  if (menu?.type === "item" && menu.at != null) {
                    toggleAnchor(menuTarget.id, menu.at);
                  }
                  setMenu(null);
                }}
                sx={menuItemSx}
              >
                Ancla
              </MenuItem>
            ) : null}
            {menu?.type === "item" && menu.at != null
              ? (() => {
                  const near = (menuTarget.anchors ?? []).find(
                    (ancla) => Math.abs(ancla.at - (menu.at ?? -1)) < 0.03,
                  );
                  if (!near) return null;
                  return (
                    <MenuItem
                      onClick={() => {
                        lockAnchor(menuTarget.id, near.id);
                        setMenu(null);
                      }}
                      sx={menuItemSx}
                    >
                      {near.locked ? "Soltar" : "Fijar"}
                    </MenuItem>
                  );
                })()
              : null}
          </>
        ) : null}

        {menuTarget?.kind === "corredora"
          ? (
              <>
                {(
                  [
                    { id: "loop" as const, label: "Loop" },
                    { id: "lineal" as const, label: "Lineal" },
                  ]
                ).map((option) => (
                  <MenuItem
                    key={option.id}
                    selected={menuTarget.pasoMode === option.id}
                    onClick={() => {
                      commitItem(menuTarget.id, {
                        pasoMode: option.id,
                        pasoRun: option.id === "lineal" ? 0 : menuTarget.pasoRun,
                      });
                      setMenu(null);
                    }}
                    sx={menuItemSx}
                  >
                    {option.label}
                  </MenuItem>
                ))}
                <Divider sx={{ my: 0.5, borderColor: "rgba(255,255,255,0.12)" }} />
                {(
                  [
                    { id: "adelante" as const, label: "Adelante" },
                    { id: "atras" as const, label: "Atrás" },
                    { id: "rebote" as const, label: "Ida y vuelta" },
                  ]
                ).map((option) => (
                  <MenuItem
                    key={option.id}
                    selected={menuTarget.pasoDir === option.id}
                    onClick={() => {
                      commitItem(menuTarget.id, { pasoDir: option.id });
                      setMenu(null);
                    }}
                    sx={menuItemSx}
                  >
                    {option.label}
                  </MenuItem>
                ))}
                <Divider sx={{ my: 0.5, borderColor: "rgba(255,255,255,0.12)" }} />
                {(
                  [
                    { id: "negra" as const, label: "Negra" },
                    { id: "corchea" as const, label: "Corchea" },
                    { id: "semicorchea" as const, label: "Semicorchea" },
                  ]
                ).map((option) => (
                  <MenuItem
                    key={option.id}
                    selected={(menuTarget.pasoDiv ?? "semicorchea") === option.id}
                    onClick={() => {
                      commitItem(menuTarget.id, { pasoDiv: option.id });
                      setMenu(null);
                    }}
                    sx={menuItemSx}
                  >
                    {option.label}
                  </MenuItem>
                ))}
                <Divider sx={{ my: 0.5, borderColor: "rgba(255,255,255,0.12)" }} />
                {(
                  [
                    { id: "enviar" as const, label: "Enviar" },
                    { id: "recibir" as const, label: "Recibir" },
                  ]
                ).map((option) => (
                  <MenuItem
                    key={option.id}
                    selected={(menuTarget.pasoIo ?? "enviar") === option.id}
                    onClick={() => {
                      commitItem(menuTarget.id, { pasoIo: option.id });
                      setMenu(null);
                    }}
                    sx={menuItemSx}
                  >
                    {option.label}
                  </MenuItem>
                ))}
              </>
            )
          : null}

        {menuTarget?.kind === "cuadricula"
          ? (
              <>
                {(
                  [
                    { id: "derecha" as const, label: "Derecha" },
                    { id: "izquierda" as const, label: "Izquierda" },
                    { id: "abajo" as const, label: "Abajo" },
                    { id: "arriba" as const, label: "Arriba" },
                  ]
                ).map((option) => (
                  <MenuItem
                    key={option.id}
                    selected={(menuTarget.cuadDir ?? "derecha") === option.id}
                    onClick={() => {
                      commitItem(menuTarget.id, { cuadDir: option.id });
                      setMenu(null);
                    }}
                    sx={menuItemSx}
                  >
                    {option.label}
                  </MenuItem>
                ))}
                <Divider sx={{ my: 0.5, borderColor: "rgba(255,255,255,0.12)" }} />
                {(
                  [
                    { id: "negra" as const, label: "Negra" },
                    { id: "corchea" as const, label: "Corchea" },
                    { id: "semicorchea" as const, label: "Semicorchea" },
                  ]
                ).map((option) => (
                  <MenuItem
                    key={option.id}
                    selected={(menuTarget.cuadDiv ?? "negra") === option.id}
                    onClick={() => {
                      commitItem(menuTarget.id, { cuadDiv: option.id });
                      setMenu(null);
                    }}
                    sx={menuItemSx}
                  >
                    {option.label}
                  </MenuItem>
                ))}
              </>
            )
          : null}

        {menuTarget?.kind === "paro"
          ? (
              [
                { id: "inicio" as const, label: "Reiniciar" },
                { id: "seguir" as const, label: "Play" },
              ]
            ).map((option) => (
              <MenuItem
                key={option.id}
                selected={(menuTarget.playMode ?? "inicio") === option.id}
                onClick={() => {
                  commitItem(menuTarget.id, { playMode: option.id });
                  setMenu(null);
                }}
                sx={menuItemSx}
              >
                {option.label}
              </MenuItem>
            ))
          : null}

        {menuTarget?.kind === "mascara" ? (
          <MenuItem
            selected={Boolean(menuTarget.sealed)}
            onClick={() => {
              toggleEnmascarar(menuTarget.id);
              setMenu(null);
            }}
            sx={menuItemSx}
          >
            {menuTarget.sealed ? "Desenmascarar" : "Enmascarar"}
          </MenuItem>
        ) : null}

        {menuTarget?.kind === "fadeing"
          ? (
              [
                { id: "enviar" as const, label: "Enviar" },
                { id: "recibir" as const, label: "Recibir" },
              ]
            ).map((option) => (
              <MenuItem
                key={option.id}
                selected={menuTarget.fadeMode === option.id}
                onClick={() => {
                  commitItem(menuTarget.id, { fadeMode: option.id });
                  setMenu(null);
                }}
                sx={menuItemSx}
              >
                {option.label}
              </MenuItem>
            ))
          : null}
      </Menu>
      <Box
        component="input"
        ref={sampleFileRef}
        type="file"
        accept="audio/*,.wav,.mp3,.ogg,.m4a,.flac,.aif,.aiff"
        onChange={(event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          input.value = "";
          void onSampleFile(file);
        }}
        sx={{ display: "none" }}
      />
    </Box>
  );
}

export default Instrument;
