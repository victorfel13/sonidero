import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Box } from "@mui/material";

export type PasoMode = "loop" | "lineal";
export type PasoDir = "adelante" | "atras" | "rebote";
export type PasoIo = "enviar" | "recibir";
export type PasoDiv = "negra" | "corchea" | "semicorchea";
export const PASO_GATE = "sonidero-paso-gate";
export const PASO_STOP = "sonidero-paso-stop";
export const PASO_PLAY = "sonidero-paso-play";
export const CLOCK_TICK = "sonidero-clock-tick";
export const CLOCK_RESET = "sonidero-clock-reset";
export const CLOCK_PAUSE = "sonidero-clock-pause";
export const CLOCK_REC = "sonidero-clock-rec";
export const BPM_MIN = 40;
export const BPM_MAX = 240;
export const BPM_DEFAULT = 120;
export const CELLS_PER_BEAT = 4;
export const CELLS_PER_BAR = 16;

let clockTick = 0;

export function getClockTick() {
  return clockTick;
}

export function bumpClockTick() {
  clockTick += 1;
  window.dispatchEvent(new CustomEvent(CLOCK_TICK, { detail: clockTick }));
  return clockTick;
}

export function resetClockTick() {
  clockTick = 0;
  const clock = masterClock();
  const step = sixteenthMs(clock.bpm);
  clock.next = performance.now() + step;
  clock.remain = step;
  window.dispatchEvent(new CustomEvent(CLOCK_RESET, { detail: 0 }));
  window.dispatchEvent(new CustomEvent(CLOCK_TICK, { detail: 0 }));
  return clockTick;
}

export function clampBpm(value: number) {
  if (!Number.isFinite(value)) return BPM_DEFAULT;
  const snapped = Math.round(value * 100) / 100;
  return Math.min(BPM_MAX, Math.max(BPM_MIN, snapped));
}

export function formatBpm(value: number) {
  const n = clampBpm(value);
  return String(n);
}

export function parseBpm(text: string) {
  const raw = text.trim().replace(",", ".");
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return clampBpm(n);
}

export function sixteenthMs(bpm: number) {
  return 60000 / (clampBpm(bpm) * 4);
}

type MasterClock = {
  loop: ((now: number) => void) | null;
  frame: number;
  next: number;
  bpm: number;
  paused: boolean;
  remain: number;
  rec: boolean;
};

function masterClock(): MasterClock {
  const g = globalThis as typeof globalThis & { __sonideroClock?: MasterClock };
  if (!g.__sonideroClock) {
    g.__sonideroClock = {
      loop: null,
      frame: 0,
      next: 0,
      bpm: BPM_DEFAULT,
      paused: false,
      remain: 0,
      rec: false,
    };
  } else {
    g.__sonideroClock.paused ??= false;
    g.__sonideroClock.remain ??= 0;
    g.__sonideroClock.rec ??= false;
  }
  return g.__sonideroClock;
}

export function setMasterBpm(bpm: number) {
  const clock = masterClock();
  const next = clampBpm(bpm);
  if (next === clock.bpm) return;
  const now = performance.now();
  const remain = Math.max(0, clock.next - now);
  const prevStep = sixteenthMs(clock.bpm);
  clock.bpm = next;
  clock.next = now + (prevStep > 0 ? remain * (sixteenthMs(next) / prevStep) : sixteenthMs(next));
}

export function startMasterClock() {
  const clock = masterClock();
  if (clock.paused) return;
  if (clock.frame) window.cancelAnimationFrame(clock.frame);
  if (clock.next <= 0) clock.next = performance.now() + sixteenthMs(clock.bpm);
  function loop(now: number) {
    if (masterClock().loop !== loop || masterClock().paused) return;
    const step = sixteenthMs(masterClock().bpm);
    if (now - clock.next > step * 8) clock.next = now;
    while (now >= clock.next) {
      bumpClockTick();
      clock.next += step;
    }
    clock.frame = window.requestAnimationFrame(loop);
  }
  clock.loop = loop;
  clock.frame = window.requestAnimationFrame(loop);
}

export function stopMasterClock() {
  const clock = masterClock();
  clock.loop = null;
  if (clock.frame) window.cancelAnimationFrame(clock.frame);
  clock.frame = 0;
}

export function isClockPaused() {
  return masterClock().paused;
}

export function pauseMasterClock() {
  const clock = masterClock();
  if (clock.paused) return;
  clock.paused = true;
  clock.remain = Math.max(0, clock.next - performance.now());
  stopMasterClock();
  window.dispatchEvent(new CustomEvent(CLOCK_PAUSE, { detail: true }));
}

export function resumeMasterClock() {
  const clock = masterClock();
  if (!clock.paused) {
    startMasterClock();
    return;
  }
  clock.paused = false;
  clock.next = performance.now() + clock.remain;
  window.dispatchEvent(new CustomEvent(CLOCK_PAUSE, { detail: false }));
  startMasterClock();
}

export function toggleMasterPause() {
  if (isClockPaused()) resumeMasterClock();
  else pauseMasterClock();
}

export function isRecArmed() {
  return Boolean(masterClock().rec);
}

export function setRecArmed(on: boolean) {
  const clock = masterClock();
  if (clock.rec === on) return;
  clock.rec = on;
  window.dispatchEvent(new CustomEvent(CLOCK_REC, { detail: on }));
}

export function toggleRecArmed() {
  setRecArmed(!isRecArmed());
}

export function pasoDivCells(div: PasoDiv = "semicorchea") {
  if (div === "negra") return CELLS_PER_BEAT;
  if (div === "corchea") return CELLS_PER_BEAT / 2;
  return 1;
}

export function pasoCount(width: number, div: PasoDiv = "semicorchea") {
  return Math.max(1, Math.floor(Math.max(1, width) / pasoDivCells(div)));
}

export function pasoStepsOf(item: {
  colStart: number;
  colEnd: number;
  pasoDiv?: PasoDiv;
}) {
  return pasoCount(item.colEnd - item.colStart, item.pasoDiv ?? "semicorchea");
}

export function stepFromTick(
  tick: number,
  count: number,
  dir: PasoDir,
  div: PasoDiv = "semicorchea",
) {
  const n = Math.max(1, count);
  const pulse = Math.floor(Math.max(0, tick) / pasoDivCells(div));
  if (n === 1) return 0;
  if (dir === "adelante") return ((pulse % n) + n) % n;
  if (dir === "atras") return n - 1 - (((pulse % n) + n) % n);
  const span = n - 1;
  const period = span * 2;
  const t = ((pulse % period) + period) % period;
  return t <= span ? t : period - t;
}

export function pasoSlot(index: number) {
  return `paso:${index}`;
}

export function parsePasoSlot(slot: string) {
  if (!slot.startsWith("paso:")) return null;
  const index = Number(slot.slice(5));
  if (!Number.isInteger(index) || index < 0) return null;
  return index;
}

export function fitPasoLane(lane: number[] | undefined, steps: number) {
  const n = Math.max(1, steps);
  return Array.from({ length: n }, (_, index) => {
    const value = lane?.[index];
    return typeof value === "number" && Number.isFinite(value) ? value : -1;
  });
}

export function laneHasHits(lane: number[] | undefined) {
  return Boolean(lane?.some((value) => value >= 0));
}

type LinearRun = {
  current: number;
  ticks: number;
  trip: number;
  hold: number;
};

type CorredoraProps = {
  id: string;
  color?: string;
  steps?: number;
  mode?: PasoMode;
  dir?: PasoDir;
  div?: PasoDiv;
  io?: PasoIo;
  hits?: number[];
  onStep?: (step: number) => void;
  onToggle?: (step: number) => void;
  erase?: boolean;
};

function Corredora({
  id,
  color = "#ff3d9a",
  steps = 8,
  mode = "loop",
  dir = "adelante",
  div = "semicorchea",
  io = "enviar",
  hits,
  onStep,
  onToggle,
  erase = false,
}: CorredoraProps) {
  const count = Math.max(1, steps);
  const lane = fitPasoLane(hits, count);
  const [step, setStep] = useState(
    mode === "lineal" ? -1 : stepFromTick(getClockTick(), count, dir, div),
  );
  const onStepRef = useRef(onStep);
  onStepRef.current = onStep;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const dirRef = useRef(dir);
  dirRef.current = dir;
  const divRef = useRef(div);
  divRef.current = div;
  const countRef = useRef(count);
  countRef.current = count;
  const liveRef = useRef(true);
  const loopOnRef = useRef(mode === "loop");
  const linearRef = useRef<LinearRun | null>(null);
  const walkRef = useRef(dir === "atras" ? -1 : 1);
  const stepRef = useRef(step);
  stepRef.current = step;

  function startIndex() {
    if (dirRef.current === "atras") return countRef.current - 1;
    return 0;
  }

  function advance(current: number) {
    const n = countRef.current;
    if (n <= 1) return 0;
    const kind = dirRef.current;

    if (kind === "adelante") return (current + 1) % n;
    if (kind === "atras") return (current - 1 + n) % n;

    let next = current + walkRef.current;
    if (next >= n) {
      walkRef.current = -1;
      next = n - 2;
    } else if (next < 0) {
      walkRef.current = 1;
      next = 1;
    }
    return next;
  }

  function halt() {
    linearRef.current = null;
    loopOnRef.current = false;
  }

  function syncLoop() {
    loopOnRef.current = true;
    linearRef.current = null;
    setStep(stepFromTick(getClockTick(), countRef.current, dirRef.current, divRef.current));
  }

  function playOnce() {
    if (linearRef.current) return;
    const n = countRef.current;
    walkRef.current = dirRef.current === "atras" ? -1 : 1;
    const trip =
      dirRef.current === "rebote" ? Math.max(1, n * 2 - 1) : n;
    linearRef.current = {
      current: startIndex(),
      ticks: 0,
      trip,
      hold: 0,
    };
    loopOnRef.current = false;
    setStep(linearRef.current.current);
  }

  useEffect(() => {
    liveRef.current = true;
    return () => {
      liveRef.current = false;
      halt();
    };
  }, []);

  useEffect(() => {
    if (mode === "loop") {
      syncLoop();
      return;
    }
    halt();
    setStep(-1);
  }, [mode, dir, div, count]);

  useEffect(() => {
    function onTick(event: Event) {
      if (!liveRef.current) return;
      const tick = (event as CustomEvent<number>).detail;
      if (modeRef.current === "loop") {
        if (!loopOnRef.current) return;
        setStep(
          stepFromTick(
            tick,
            countRef.current,
            dirRef.current,
            divRef.current,
          ),
        );
        return;
      }
      const run = linearRef.current;
      if (!run) return;
      run.hold += 1;
      if (run.hold < pasoDivCells(divRef.current)) return;
      run.hold = 0;
      run.ticks += 1;
      if (run.ticks >= run.trip) {
        linearRef.current = null;
        setStep(-1);
        return;
      }
      run.current = advance(run.current);
      setStep(run.current);
    }

    window.addEventListener(CLOCK_TICK, onTick);
    return () => window.removeEventListener(CLOCK_TICK, onTick);
  }, []);

  useEffect(() => {
    function onGate(event: Event) {
      const target = (event as CustomEvent<string>).detail;
      if (target !== id) return;
      if (modeRef.current === "loop") return;
      playOnce();
    }

    window.addEventListener(PASO_GATE, onGate);
    return () => window.removeEventListener(PASO_GATE, onGate);
  }, [id]);

  useEffect(() => {
    function onStop(event: Event) {
      const target = (event as CustomEvent<string>).detail;
      if (target !== id) return;
      halt();
      setStep(-1);
    }

    function onPlay(event: Event) {
      const target = (event as CustomEvent<string>).detail;
      if (target !== id) return;
      if (modeRef.current === "loop") syncLoop();
      else playOnce();
    }

    window.addEventListener(PASO_STOP, onStop);
    window.addEventListener(PASO_PLAY, onPlay);
    return () => {
      window.removeEventListener(PASO_STOP, onStop);
      window.removeEventListener(PASO_PLAY, onPlay);
    };
  }, [id]);

  useEffect(() => {
    function onReset() {
      if (!liveRef.current) return;
      if (modeRef.current === "loop") {
        loopOnRef.current = true;
        linearRef.current = null;
        const start = stepFromTick(
          0,
          countRef.current,
          dirRef.current,
          divRef.current,
        );
        const same = stepRef.current === start;
        setStep(start);
        if (same) onStepRef.current?.(start);
        return;
      }
      if (linearRef.current) {
        linearRef.current = null;
        playOnce();
      }
    }
    window.addEventListener(CLOCK_RESET, onReset);
    return () => window.removeEventListener(CLOCK_RESET, onReset);
  }, []);

  useEffect(() => {
    if (step < 0) {
      onStepRef.current?.(-1);
      return;
    }
    onStepRef.current?.(step);
  }, [step]);

  function onCellDown(event: PointerEvent<HTMLDivElement>, index: number) {
    if (event.button !== 0) return;
    event.stopPropagation();
    onToggle?.(index);
  }

  function onCellEnter(event: PointerEvent<HTMLDivElement>, index: number) {
    if (!erase || event.buttons !== 1) return;
    onToggle?.(index);
  }

  return (
    <Box
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        if (modeRef.current === "loop") return;
        playOnce();
      }}
      title={div}
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        flex: 1,
        display: "grid",
        gridTemplateColumns: `repeat(${count}, 1fr)`,
        gap: "1px",
        cursor: mode === "lineal" || io === "recibir" ? "pointer" : "default",
      }}
    >
      {lane.map((value, index) => {
        const painted = value >= 0;
        const playhead = index === step;
        const fill = playhead ? 100 : painted ? Math.max(18, value * 100) : 0;
        return (
          <Box
            key={index}
            onPointerDown={(event) => onCellDown(event, index)}
            onPointerEnter={(event) => onCellEnter(event, index)}
            sx={{
              minWidth: 0,
              display: "flex",
              alignItems: "flex-end",
              cursor: "pointer",
            }}
          >
            <Box
              sx={{
                width: "100%",
                height:
                  fill > 0
                    ? `${fill}%`
                    : mode === "lineal" && step < 0
                      ? "100%"
                      : 0,
                backgroundColor:
                  playhead || painted
                    ? color
                    : mode === "lineal" && step < 0
                      ? `${color}33`
                      : "transparent",
                opacity: playhead ? 1 : painted ? 0.45 + value * 0.55 : 1,
                pointerEvents: "none",
              }}
            />
          </Box>
        );
      })}
    </Box>
  );
}

export default Corredora;
