import type { PointerEvent } from "react";
import { useRef, useState } from "react";
import { Box } from "@mui/material";
import Pads from "../pads";
import Knob, { type KnobMode } from "../knobs";
import Display, { type DisplayMarker, type DisplayScope } from "../display";
import Fadeing, { type FadeingMode } from "../faders";
import Corredora, {
  pasoCount,
  pasoDivCells,
  pasoSlot,
  type PasoDir,
  type PasoDiv,
  type PasoIo,
  type PasoMode,
} from "../corredora";
import Cuadricula, { cuadSlot, type CuadDir } from "../cuadricula";
import Nodo, { portKey, type PortRef } from "../nodo";
import { isWideItem } from "../liga";
import type { OndaWave } from "../motoronda";
import Onda from "../onda";
import Sample, { anclaSlot, type Ancla, type SampleMode } from "../sample";
import Paro, { type PlayMode } from "../paro";
import Pausa from "../pausa";
import Rec from "../rec";
import Texto from "../texto";
import Letra from "../letra";
import Zona from "../zona";
import Carcasa from "../carcasa";
import Mascara from "../mascara";
import Segmento from "../segmento";
import Senal from "../senal";
import { noteName } from "../notas";
import { resumeAudioContext } from "../motorsample";

export type ItemKind =
  | "pad"
  | "knob"
  | "display"
  | "fadeing"
  | "corredora"
  | "onda"
  | "sample"
  | "segmento"
  | "paro"
  | "pausa"
  | "rec"
  | "texto"
  | "letra"
  | "zona"
  | "carcasa"
  | "mascara"
  | "cuadricula"
  | "senal";

export function isTapeKind(kind: string) {
  return kind === "sample" || kind === "segmento";
}

const CELL = 40;

export type ItemRect = {
  colStart: number;
  colEnd: number;
  rowStart: number;
  rowEnd: number;
};

type ItemProps = ItemRect & {
  id: string;
  color: string;
  kind: ItemKind;
  knobMode?: KnobMode;
  fadeMode?: FadeingMode;
  pasoMode?: PasoMode;
  pasoDir?: PasoDir;
  pasoIo?: PasoIo;
  pasoHits?: number[];
  pasoDiv?: PasoDiv;
  pasoRun?: number;
  cuadHits?: number[];
  cuadDir?: CuadDir;
  cuadDiv?: PasoDiv;
  cuadHead?: { x: number; y: number } | null;
  ondaWave?: OndaWave;
  knobValue?: number;
  fadeValue?: number;
  padNote?: number;
  sampleName?: string;
  samplePeaks?: Float32Array | null;
  sampleViewStart?: number;
  sampleViewEnd?: number;
  anchors?: Ancla[];
  sampleMode?: SampleMode;
  knobLabel?: string;
  labelText?: string;
  markers?: DisplayMarker[];
  selected?: boolean;
  connected?: Set<string>;
  allowTrigger?: () => boolean;
  onSelect?: (event: PointerEvent<HTMLDivElement>) => void;
  onGrab?: (event: PointerEvent<HTMLDivElement>) => void;
  onResize?: (
    event: PointerEvent<HTMLDivElement>,
    edge?: "n" | "s" | "e" | "w" | "se",
  ) => void;
  onPatchStart?: (port: PortRef, event: PointerEvent<HTMLDivElement>) => void;
  onSend?: () => void;
  onRelease?: () => void;
  onArm?: () => void;
  onCv?: (value: number) => void;
  onTogglePaso?: (step: number) => void;
  onToggleCuad?: (x: number, y: number) => void;
  erase?: boolean;
  onMoveAnchor?: (id: string, at: number) => void;
  onLockAnchor?: (id: string) => void;
  held?: boolean;
  gated?: boolean;
  scope?: DisplayScope | null;
  onStep?: (step: number) => void;
  onPickSample?: () => void;
  onSampleZoom?: (at: number, factor: number) => void;
  onMarkersChange?: (markers: DisplayMarker[]) => void;
  onAnchor?: (at: number) => void;
  cvIn?: boolean;
  playOn?: boolean;
  playMode?: PlayMode;
  masked?: boolean;
  maskHost?: string;
  sealed?: boolean;
  reveal?: boolean;
  onTogglePlay?: () => void;
  onText?: (value: string) => void;
};

function Item({
  id,
  color,
  kind,
  knobMode = "absoluto",
  fadeMode = "enviar",
  pasoMode = "loop",
  pasoDir = "adelante",
  pasoIo = "enviar",
  pasoHits,
  pasoDiv = "semicorchea",
  cuadHits,
  cuadDir = "derecha",
  cuadDiv = "negra",
  cuadHead = null,
  ondaWave = "sine",
  knobValue = 45,
  fadeValue = 70,
  padNote = 48,
  sampleName,
  samplePeaks,
  sampleViewStart,
  sampleViewEnd,
  anchors = [],
  sampleMode = "play",
  knobLabel,
  labelText = "",
  markers,
  selected = false,
  connected,
  colStart,
  colEnd,
  rowStart,
  rowEnd,
  onSelect,
  onGrab,
  onResize,
  onPatchStart,
  onSend,
  onRelease,
  onCv,
  held = false,
  gated = false,
  scope = null,
  onStep,
  onTogglePaso,
  onToggleCuad,
  erase = false,
  onPickSample,
  onSampleZoom,
  onMarkersChange,
  onAnchor,
  onMoveAnchor,
  onLockAnchor,
  cvIn = false,
  playOn = false,
  playMode = "inicio",
  masked = false,
  sealed = false,
  reveal = false,
  onTogglePlay,
  onText,
}: ItemProps) {
  const [active, setActive] = useState(false);
  const onSendRef = useRef(onSend);
  onSendRef.current = onSend;
  const onReleaseRef = useRef(onRelease);
  onReleaseRef.current = onRelease;
  const steps = colEnd - colStart;
  const rows = rowEnd - rowStart;
  const pasoSteps = kind === "corredora" ? pasoCount(steps, pasoDiv) : steps;
  const silent =
    kind === "texto" ||
    kind === "zona" ||
    kind === "carcasa" ||
    kind === "mascara" ||
    kind === "segmento";
  const tape = isTapeKind(kind);
  const wide = isWideItem({
    kind,
    colStart,
    colEnd,
    rowStart,
    rowEnd,
  });
  const inPort: PortRef = { itemId: id, dir: "in", slot: "main" };
  const outPort: PortRef = { itemId: id, dir: "out", slot: "main" };
  const viewStart = sampleViewStart ?? 0;
  const viewEnd = sampleViewEnd ?? 1;
  const viewSpan = Math.max(0.001, viewEnd - viewStart);
  const visibleAnclas =
    kind === "sample"
      ? anchors
          .map((ancla) => ({
            ...ancla,
            t: (ancla.at - viewStart) / viewSpan,
          }))
          .filter((ancla) => ancla.t >= 0 && ancla.t <= 1)
      : [];

  async function onTrigger() {
    setActive(true);
    await resumeAudioContext();
    onSendRef.current?.();
  }

  function onLetGo() {
    setActive(false);
    onReleaseRef.current?.();
  }

  function startPatch(port: PortRef) {
    return (event: PointerEvent<HTMLDivElement>) => {
      onPatchStart?.(port, event);
    };
  }

  return (
    <Box
      onPointerDownCapture={(event) => {
        if (event.button !== 0) return;
        onSelect?.(event);
      }}
      sx={{
        ...(tape
          ? {
              position: "absolute",
              left: (colStart - 1) * CELL,
              top: (Math.round(rowStart) - 1) * CELL,
              width: (colEnd - colStart) * CELL,
              height: (Math.round(rowEnd) - Math.round(rowStart)) * CELL,
            }
          : {
              gridColumn: `${Math.round(colStart)} / ${Math.round(colEnd)}`,
              gridRow: `${Math.round(rowStart)} / ${Math.round(rowEnd)}`,
              position: "relative",
            }),
        minWidth: 0,
        minHeight: 0,
        overflow: masked ? "hidden" : kind === "zona" ? "visible" : "visible",
        position: tape ? "absolute" : "relative",
        pointerEvents: masked && !reveal ? "none" : "auto",
        zIndex:
          kind === "carcasa"
            ? 0
            : kind === "zona"
              ? 1
              : kind === "mascara"
                ? 5
                : tape
                  ? 3
                  : 2,
        backgroundColor: "transparent",
        opacity: masked ? (reveal ? 0.22 : 0) : 1,
        boxShadow: selected ? "inset 0 0 0 1.5px #fff" : "none",
        display: "flex",
        alignItems: "stretch",
        justifyContent: "stretch",
      }}
    >
        {kind !== "texto" && kind !== "letra" && labelText ? (
        <Box
          sx={{
            position: "absolute",
            top: 3,
            left: 5,
            zIndex: 4,
            fontSize: 9,
            letterSpacing: 1,
            textTransform: "uppercase",
            fontFamily: "ui-monospace, Menlo, monospace",
            color,
            pointerEvents: "none",
            lineHeight: 1,
          }}
        >
          {labelText}
        </Box>
      ) : null}

      {kind === "pad" ? (
        <Pads
          baseColor="#111"
          centerColor={color}
          struck={active || held}
          note={noteName(padNote)}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
            void onTrigger();
          }}
          onPointerUp={(event) => {
            if (event.button !== 0) return;
            event.stopPropagation();
            onLetGo();
          }}
        />
      ) : null}

      {kind === "knob" ? (
        <Knob
          color={color}
          value={knobValue}
          kind="porcentaje"
          mode={knobMode}
          label={knobLabel}
          onChange={onCv}
        />
      ) : null}

      {kind === "display" ? (
        <Display
          color={color}
          scope={scope}
          markers={markers}
          onMarkersChange={onMarkersChange}
          onAnchor={onAnchor}
        />
      ) : null}

      {kind === "fadeing" ? (
        <Fadeing
          color={color}
          mode={fadeMode}
          horizontal={wide}
          level={fadeMode === "enviar" || cvIn ? fadeValue : undefined}
          onLevelChange={onCv}
        />
      ) : null}

      {kind === "onda" ? (
        <Onda color={color} open={gated} wave={ondaWave} />
      ) : null}

      {kind === "sample" ? (
        <Sample
          id={id}
          color={color}
          open={gated}
          name={sampleName}
          peaks={samplePeaks}
          steps={steps}
          viewStart={sampleViewStart}
          viewEnd={sampleViewEnd}
          anchors={visibleAnclas.map((ancla) => ({
            id: ancla.id,
            t: ancla.t,
            locked: ancla.locked,
          }))}
          mode={sampleMode}
          onPick={onPickSample}
          onZoom={onSampleZoom}
          onMoveAnchor={onMoveAnchor}
          onLockAnchor={onLockAnchor}
        />
      ) : null}

      {kind === "paro" ? (
        <Paro color={color} on={playOn} mode={playMode} onToggle={onTogglePlay} />
      ) : null}

      {kind === "pausa" ? (
        <Pausa color={color} onToggle={onTogglePlay} />
      ) : null}

      {kind === "rec" ? (
        <Rec color={color} onToggle={onTogglePlay} />
      ) : null}

      {kind === "texto" ? (
        <Texto
          color={color}
          value={labelText}
          selected={selected}
          cols={steps}
          rows={rows}
          onChange={onText}
        />
      ) : null}

      {kind === "letra" ? (
        <Letra
          color={color}
          value={labelText}
          selected={selected}
          on={active || held}
          cols={steps}
          rows={rows}
          onChange={onText}
          onSend={() => void onTrigger()}
          onRelease={onLetGo}
        />
      ) : null}

      {kind === "zona" ? <Zona color={color} selected={selected} /> : null}

      {kind === "carcasa" ? (
        <Carcasa color={color} selected={selected} />
      ) : null}

      {kind === "mascara" ? (
        <Mascara color={color} selected={selected} sealed={sealed} />
      ) : null}

      {kind === "segmento" ? (
        <Segmento color={color} selected={selected} />
      ) : null}

      {kind === "senal" ? (
        <Senal
          color={color}
          on={active || held}
          onSend={() => void onTrigger()}
          onRelease={onLetGo}
        />
      ) : null}

      {kind === "corredora" ? (
        <Corredora
          id={id}
          color={color}
          steps={pasoSteps}
          mode={pasoMode}
          dir={pasoDir}
          div={pasoDiv}
          io={pasoIo}
          hits={pasoHits}
          onStep={onStep}
          onToggle={onTogglePaso}
          erase={erase}
        />
      ) : null}

      {kind === "cuadricula" ? (
        <Cuadricula
          color={color}
          cols={steps}
          rows={rows}
          hits={cuadHits}
          dir={cuadDir}
          span={pasoDivCells(cuadDiv)}
          head={cuadHead}
          onToggle={onToggleCuad}
          erase={erase}
        />
      ) : null}

      {kind === "corredora"
        ? Array.from({ length: pasoSteps }, (_, index) => {
            const inn: PortRef = {
              itemId: id,
              dir: "in",
              slot: pasoSlot(index),
            };
            const out: PortRef = {
              itemId: id,
              dir: "out",
              slot: pasoSlot(index),
            };
            return (
              <Box key={out.slot} sx={{ display: "contents" }}>
                <Nodo
                  color={color}
                  dir="in"
                  port={portKey(inn)}
                  connected={connected?.has(portKey(inn))}
                  onPointerDown={startPatch(inn)}
                  sx={{
                    left: `${((index + 0.5) / Math.max(1, pasoSteps)) * 100}%`,
                    top: 0,
                    transform: "translate(-50%, -50%)",
                  }}
                />
                <Nodo
                  color={color}
                  dir="out"
                  port={portKey(out)}
                  connected={connected?.has(portKey(out))}
                  onPointerDown={startPatch(out)}
                  sx={{
                    left: `${((index + 0.5) / Math.max(1, pasoSteps)) * 100}%`,
                    bottom: 0,
                    transform: "translate(-50%, 50%)",
                  }}
                />
              </Box>
            );
          })
        : null}

      {kind === "cuadricula"
        ? Array.from({ length: Math.max(1, rows) }, (_, row) => {
            const inn: PortRef = {
              itemId: id,
              dir: "in",
              slot: cuadSlot(row),
            };
            const out: PortRef = {
              itemId: id,
              dir: "out",
              slot: cuadSlot(row),
            };
            return (
              <Box key={out.slot} sx={{ display: "contents" }}>
                <Nodo
                  color={color}
                  dir="in"
                  port={portKey(inn)}
                  connected={connected?.has(portKey(inn))}
                  onPointerDown={startPatch(inn)}
                  sx={{
                    left: 0,
                    top: `${((row + 0.5) / Math.max(1, rows)) * 100}%`,
                    transform: "translate(-50%, -50%)",
                  }}
                />
                <Nodo
                  color={color}
                  dir="out"
                  port={portKey(out)}
                  connected={connected?.has(portKey(out))}
                  onPointerDown={startPatch(out)}
                  sx={{
                    right: 0,
                    top: `${((row + 0.5) / Math.max(1, rows)) * 100}%`,
                    transform: "translate(50%, -50%)",
                  }}
                />
              </Box>
            );
          })
        : null}

      {visibleAnclas.map((ancla) => {
        const port: PortRef = {
          itemId: id,
          dir: "in",
          slot: anclaSlot(ancla.id),
        };
        return (
          <Nodo
            key={port.slot}
            color={color}
            dir="in"
            port={portKey(port)}
            connected={connected?.has(portKey(port))}
            onPointerDown={startPatch(port)}
            sx={{
              top: 0,
              left: `${ancla.t * 100}%`,
              transform: "translate(-50%, -50%)",
            }}
          />
        );
      })}

      {!silent ? (
        <>
      <Nodo
        color={color}
        dir="in"
        port={portKey(inPort)}
        connected={connected?.has(portKey(inPort))}
        onPointerDown={startPatch(inPort)}
        sx={
          wide
            ? {
                top: "50%",
                left: 0,
                transform: "translate(-50%, -50%)",
              }
            : {
                top: 0,
                left: "50%",
                transform: "translate(-50%, -50%)",
              }
        }
      />

      <Nodo
        color={color}
        dir="out"
        port={portKey(outPort)}
        connected={connected?.has(portKey(outPort))}
        onPointerDown={startPatch(outPort)}
        sx={
          wide
            ? {
                top: "50%",
                right: 0,
                transform: "translate(50%, -50%)",
              }
            : {
                left: "50%",
                bottom: 0,
                transform: "translate(-50%, 50%)",
              }
        }
      />
        </>
      ) : null}

      {selected ? (
        <>
          <Box
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.stopPropagation();
              onGrab?.(event);
            }}
            sx={{
              position: "absolute",
              top: 3,
              left: 3,
              width: 10,
              height: 10,
              border: "1.5px solid #fff",
              backgroundColor: "#111",
              cursor: "grab",
              zIndex: 5,
              "&:active": { cursor: "grabbing" },
            }}
          />
          {tape ? (
            <>
              <Box
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.stopPropagation();
                  onResize?.(event, "n");
                }}
                sx={{
                  position: "absolute",
                  top: 0,
                  left: 8,
                  right: 8,
                  height: 8,
                  cursor: "ns-resize",
                  zIndex: 4,
                }}
              />
              <Box
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.stopPropagation();
                  onResize?.(event, "s");
                }}
                sx={{
                  position: "absolute",
                  bottom: 0,
                  left: 8,
                  right: 8,
                  height: 8,
                  cursor: "ns-resize",
                  zIndex: 4,
                }}
              />
              <Box
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.stopPropagation();
                  onResize?.(event, "w");
                }}
                sx={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: 8,
                  cursor: "ew-resize",
                  zIndex: 4,
                }}
              />
              <Box
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.stopPropagation();
                  onResize?.(event, "e");
                }}
                sx={{
                  position: "absolute",
                  right: 0,
                  top: 0,
                  bottom: 0,
                  width: 8,
                  cursor: "ew-resize",
                  zIndex: 4,
                }}
              />
            </>
          ) : (
            <Box
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.stopPropagation();
                onResize?.(event, "se");
              }}
              sx={{
                position: "absolute",
                right: 3,
                bottom: 3,
                width: 10,
                height: 10,
                border: "1.5px solid #fff",
                backgroundColor: "#111",
                cursor: "nwse-resize",
                zIndex: 4,
              }}
            />
          )}
        </>
      ) : null}
    </Box>
  );
}

export default Item;
