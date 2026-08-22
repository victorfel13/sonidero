type AudioBag = {
  current: AudioContext | null;
  master: GainNode | null;
  contexts: AudioContext[];
  gen: number;
};

type SampleBag = {
  voices: Map<string, SamplerVoice>;
  buffers: Map<string, { name: string; buffer: AudioBuffer }>;
  onEnded?: (id: string) => void;
};

const bag: AudioBag = (() => {
  const root = globalThis as typeof globalThis & { __sonideroAudio?: AudioBag };
  if (!root.__sonideroAudio) {
    root.__sonideroAudio = {
      current: null,
      master: null,
      contexts: [],
      gen: 0,
    };
  }
  return root.__sonideroAudio;
})();

const samples: SampleBag = (() => {
  const root = globalThis as typeof globalThis & { __sonideroSample?: SampleBag };
  if (!root.__sonideroSample) {
    root.__sonideroSample = {
      voices: new Map(),
      buffers: new Map(),
    };
  }
  return root.__sonideroSample;
})();

const FADE = 0.008;

export class SamplerVoice {
  id = "";
  name = "";
  buffer: AudioBuffer | null = null;
  rate = 1;
  level = 0.28;
  held = false;
  playing = false;
  transport = false;
  looping = false;
  inAt = 0;
  outAt = 1;
  origin = 0;
  startedAt = 0;
  source: AudioBufferSourceNode | null = null;
  output: GainNode;
  ctx: AudioContext;
  live = true;
  gen: number;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.gen = audioGen();
    this.output = this.ctx.createGain();
    this.output.gain.value = 0;
    this.output.connect(getMasterGain());
  }

  load(name: string, buffer: AudioBuffer) {
    this.name = name;
    this.buffer = buffer;
    if (this.transport) this.startRegion(this.inAt, this.outAt, this.looping);
    else if (this.held) this.play();
  }

  setRate(value: number) {
    const next = Math.min(8, Math.max(0.12, value));
    if (this.playing) {
      const at = this.head();
      this.origin = at ?? this.origin;
      this.startedAt = this.ctx.currentTime;
    }
    this.rate = next;
    if (this.source && this.ctx.state !== "closed") {
      this.source.playbackRate.setValueAtTime(next, this.ctx.currentTime);
    }
  }

  setLevel(amount: number) {
    this.level = Math.min(0.55, Math.max(0, amount));
    if (this.held) this.fadeTo(this.level);
  }

  play() {
    this.transport = false;
    this.startRegion(0, 1, false);
  }

  run(inAt: number, outAt: number, loop: boolean) {
    const start = Math.min(inAt, outAt);
    const end = Math.max(inAt, outAt);
    this.inAt = Math.min(0.999, Math.max(0, start));
    this.outAt = Math.min(1, Math.max(this.inAt + 0.02, end));
    this.looping = loop;
    this.transport = true;
    if (this.playing && this.source) {
      this.applyLoopPoints();
      return;
    }
    this.startRegion(this.inAt, this.outAt, loop);
  }

  startRegion(inAt: number, outAt: number, loop: boolean) {
    this.stopSource();
    if (!this.live || !this.buffer || this.ctx.state === "closed") return;
    if (this.gen !== audioGen()) return;

    const duration = this.buffer.duration;
    const start = Math.min(duration - 0.001, Math.max(0, inAt * duration));
    const end = Math.min(duration, Math.max(start + 0.02, outAt * duration));
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffer;
    source.playbackRate.value = this.rate;
    source.loop = loop;
    source.loopStart = start;
    source.loopEnd = end;
    source.connect(this.output);
    if (loop) source.start(now, start);
    else source.start(now, start, end - start);
    source.onended = () => {
      if (this.source !== source) return;
      this.source = null;
      this.playing = false;
      const looping = this.looping;
      const held = this.held;
      if (held) {
        this.held = false;
        this.transport = false;
        this.fadeTo(0);
      }
      if (!looping && held && this.id) {
        const id = this.id;
        queueMicrotask(() => samples.onEnded?.(id));
      }
    };
    this.source = source;
    this.inAt = start / duration;
    this.outAt = end / duration;
    this.origin = this.inAt;
    this.startedAt = now;
    this.looping = loop;
    this.playing = true;
    this.held = true;
    this.fadeTo(this.level, true);
  }

  applyLoopPoints() {
    if (!this.source || !this.buffer) return;
    const duration = this.buffer.duration;
    this.source.loop = this.looping;
    this.source.loopStart = this.inAt * duration;
    this.source.loopEnd = this.outAt * duration;
  }

  head() {
    if (!this.playing || !this.buffer) return null;
    const duration = this.buffer.duration;
    const start = this.inAt * duration;
    const end = this.outAt * duration;
    const span = Math.max(0.001, end - start);
    const elapsed = Math.max(0, (this.ctx.currentTime - this.startedAt) * this.rate);
    let pos = this.origin * duration + elapsed;
    if (this.looping) {
      pos = start + ((pos - start) % span + span) % span;
    } else if (pos >= end) {
      return this.outAt;
    }
    return pos / duration;
  }

  fadeTo(value: number, fromZero = false) {
    if (!this.live || this.ctx.state === "closed") return;
    const now = this.ctx.currentTime;
    this.output.gain.cancelScheduledValues(now);
    this.output.gain.setValueAtTime(
      fromZero ? 0 : this.output.gain.value,
      now,
    );
    this.output.gain.linearRampToValueAtTime(value, now + FADE);
  }

  stopSource() {
    if (!this.source) return;
    try {
      this.source.onended = null;
      this.source.stop();
    } catch {
      // already stopped
    }
    try {
      this.source.disconnect();
    } catch {
      // already disconnected
    }
    this.source = null;
    this.playing = false;
  }

  open() {
    if (!this.live || this.gen !== audioGen()) return;
    this.play();
  }

  close() {
    this.held = false;
    this.transport = false;
    this.playing = false;
    this.fadeTo(0);
    const source = this.source;
    if (source && this.ctx.state !== "closed") {
      try {
        source.onended = null;
        source.stop(this.ctx.currentTime + FADE + 0.01);
      } catch {
        // already stopped
      }
    }
    this.source = null;
  }

  applyGain() {
    if (this.held) this.fadeTo(this.level);
    else this.fadeTo(0);
  }

  preview(points = 80, from = 0, to = 1) {
    if (!this.buffer) return null;
    const data = this.buffer.getChannelData(0);
    const a = Math.floor(Math.min(1, Math.max(0, from)) * data.length);
    const b = Math.max(
      a + 1,
      Math.floor(Math.min(1, Math.max(0, to)) * data.length),
    );
    const out = new Float32Array(points);
    const step = (b - a) / points;
    for (let i = 0; i < points; i += 1) {
      const start = a + Math.floor(i * step);
      const end = Math.max(start + 1, a + Math.floor((i + 1) * step));
      let peak = 0;
      for (let n = start; n < end && n < b; n += 1) {
        const value = Math.abs(data[n] ?? 0);
        if (value > peak) peak = value;
      }
      out[i] = peak;
    }
    return out;
  }

  dispose() {
    this.live = false;
    this.held = false;
    this.stopSource();
    if (this.ctx.state === "closed") return;
    this.output.gain.setValueAtTime(0, this.ctx.currentTime);
    try {
      this.output.disconnect();
    } catch {
      // already disconnected
    }
  }
}

export function getAudioContext() {
  if (!bag.current || bag.current.state === "closed") {
    const ctx = new AudioContext();
    bag.current = ctx;
    bag.contexts.push(ctx);
    bag.master = ctx.createGain();
    bag.master.gain.value = 1;
    bag.master.connect(ctx.destination);
  }
  return bag.current;
}

export function getMasterGain() {
  getAudioContext();
  return bag.master as GainNode;
}

export function audioGen() {
  return bag.gen;
}

export async function resumeAudioContext() {
  const ctx = getAudioContext();
  if (ctx.state === "suspended") {
    await ctx.resume();
  }
  return ctx;
}

export function killAllAudio() {
  bag.gen += 1;

  for (const id of [...samples.voices.keys()]) {
    samples.voices.get(id)?.dispose();
  }
  samples.voices.clear();
  samples.buffers.clear();

  if (bag.master) {
    try {
      bag.master.gain.value = 0;
      bag.master.disconnect();
    } catch {
      // already dead
    }
  }
  bag.master = null;

  for (const ctx of bag.contexts) {
    try {
      void ctx.close();
    } catch {
      // already closed
    }
  }
  bag.contexts = [];
  bag.current = null;
}

export function getSampleVoice(id: string) {
  let voice = samples.voices.get(id);
  if (!voice || !voice.live || voice.gen !== audioGen()) {
    voice?.dispose();
    voice = new SamplerVoice(getAudioContext());
    const cached = samples.buffers.get(id);
    if (cached) voice.load(cached.name, cached.buffer);
    samples.voices.set(id, voice);
  }
  voice.id = id;
  return voice;
}

export function onSampleEnded(fn: ((id: string) => void) | null) {
  samples.onEnded = fn ?? undefined;
}

export function peekSampleVoice(id: string) {
  const voice = samples.voices.get(id);
  if (!voice?.live || voice.gen !== audioGen()) return undefined;
  return voice;
}

export function snapshotSampleBuffers() {
  return new Map(samples.buffers);
}

export function restoreSampleBuffers(
  next: Map<string, { name: string; buffer: AudioBuffer }>,
) {
  samples.buffers.clear();
  for (const [id, entry] of next) {
    samples.buffers.set(id, entry);
    const voice = samples.voices.get(id);
    if (voice?.live && voice.gen === audioGen()) {
      voice.load(entry.name, entry.buffer);
    }
  }
}

export function dropSampleVoice(id: string) {
  const voice = samples.voices.get(id);
  if (voice) {
    voice.dispose();
    samples.voices.delete(id);
  }
  samples.buffers.delete(id);
}

export function dropMissingSampleVoices(ids: Set<string>) {
  for (const id of [...samples.voices.keys()]) {
    if (!ids.has(id)) dropSampleVoice(id);
  }
  for (const id of [...samples.buffers.keys()]) {
    if (!ids.has(id)) samples.buffers.delete(id);
  }
}

export function dropAllSampleVoices() {
  for (const id of [...samples.voices.keys()]) {
    samples.voices.get(id)?.dispose();
  }
  samples.voices.clear();
  samples.buffers.clear();
}

export function loadSample(id: string, name: string, buffer: AudioBuffer) {
  samples.buffers.set(id, { name, buffer });
  getSampleVoice(id).load(name, buffer);
}

export async function decodeSampleFile(file: File) {
  const ctx = await resumeAudioContext();
  const data = await file.arrayBuffer();
  const buffer = await ctx.decodeAudioData(data.slice(0));
  return { name: file.name, buffer };
}

export function openSample(id: string) {
  const voice = peekSampleVoice(id);
  if (!voice) return;
  if (voice.ctx.state === "suspended") {
    const gen = audioGen();
    void resumeAudioContext().then(() => {
      if (audioGen() !== gen) return;
      peekSampleVoice(id)?.open();
    });
    return;
  }
  voice.open();
}

export function closeSample(id: string) {
  peekSampleVoice(id)?.close();
}

function runWhenReady(id: string, fn: (voice: SamplerVoice) => void) {
  const voice = getSampleVoice(id);
  if (voice.ctx.state === "suspended") {
    const gen = audioGen();
    void resumeAudioContext().then(() => {
      if (audioGen() !== gen) return;
      const live = peekSampleVoice(id);
      if (live) fn(live);
    });
    return;
  }
  fn(voice);
}

function clamp01(n: number) {
  return Math.min(1, Math.max(0, n));
}

function copyBufferRange(
  buffer: AudioBuffer,
  from: number,
  to: number,
  mode: "crop" | "erase",
) {
  const ctx = getAudioContext();
  const start = Math.floor(clamp01(from) * buffer.length);
  const end = Math.max(start + 1, Math.floor(clamp01(to) * buffer.length));
  if (mode === "crop") {
    const length = Math.max(1, end - start);
    const next = ctx.createBuffer(
      buffer.numberOfChannels,
      length,
      buffer.sampleRate,
    );
    for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
      next
        .getChannelData(ch)
        .set(buffer.getChannelData(ch).subarray(start, start + length));
    }
    return next;
  }
  const next = ctx.createBuffer(
    buffer.numberOfChannels,
    buffer.length,
    buffer.sampleRate,
  );
  for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
    const data = next.getChannelData(ch);
    data.set(buffer.getChannelData(ch));
    data.fill(0, start, end);
  }
  return next;
}

export function shiftSampleBuffer(
  id: string,
  from: number,
  to: number,
  delta: number,
) {
  const cached = samples.buffers.get(id);
  if (!cached) return false;
  const moved = shiftBufferRange(cached.buffer, from, to, delta);
  if (!moved) return false;
  loadSample(id, cached.name, moved);
  return true;
}

function shiftBufferRange(
  buffer: AudioBuffer,
  from: number,
  to: number,
  delta: number,
) {
  const ctx = getAudioContext();
  const start = Math.floor(clamp01(from) * buffer.length);
  const end = Math.max(start + 1, Math.floor(clamp01(to) * buffer.length));
  const dest = Math.floor(clamp01(from + delta) * buffer.length);
  if (dest === start) return null;
  const len = end - start;
  const next = ctx.createBuffer(
    buffer.numberOfChannels,
    buffer.length,
    buffer.sampleRate,
  );
  for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
    const data = next.getChannelData(ch);
    data.set(buffer.getChannelData(ch));
    const slice = data.slice(start, end);
    data.fill(0, start, end);
    const room = data.length - dest;
    if (room <= 0) continue;
    data.set(slice.subarray(0, Math.min(len, room)), dest);
  }
  return next;
}

export function copySampleRange(id: string, from: number, to: number) {
  const cached = samples.buffers.get(id);
  if (!cached) return null;
  if (to - from < 0.002) return null;
  return {
    name: cached.name,
    buffer: copyBufferRange(cached.buffer, from, to, "crop"),
  };
}

export function cropSampleBuffer(id: string, from: number, to: number) {
  const cached = samples.buffers.get(id);
  if (!cached) return false;
  if (to - from < 0.002) return false;
  loadSample(id, cached.name, copyBufferRange(cached.buffer, from, to, "crop"));
  return true;
}

export function eraseSampleBuffer(id: string, from: number, to: number) {
  const cached = samples.buffers.get(id);
  if (!cached) return false;
  loadSample(
    id,
    cached.name,
    copyBufferRange(cached.buffer, from, to, "erase"),
  );
  return true;
}

export function runSample(
  id: string,
  inAt: number,
  outAt: number,
  loop: boolean,
) {
  runWhenReady(id, (live) => live.run(inAt, outAt, loop));
}

export function cueSample(
  id: string,
  inAt: number,
  outAt: number,
  loop: boolean,
) {
  runWhenReady(id, (live) => {
    live.transport = false;
    live.startRegion(inAt, outAt, loop);
  });
}

export function stopSample(id: string) {
  peekSampleVoice(id)?.close();
}

export function unitToRate(unit: number) {
  const t = Math.min(1, Math.max(0, unit));
  return 0.25 * Math.pow(2, t * 4);
}

export const SAMPLE_WIDTH_REF = 32;

export function widthToRate(cols: number, ref = SAMPLE_WIDTH_REF) {
  return Math.min(8, Math.max(0.125, ref / Math.max(1, cols)));
}

export function makeSilence(seconds: number, like: AudioBuffer) {
  const ctx = getAudioContext();
  const length = Math.max(1, Math.round(Math.max(0, seconds) * like.sampleRate));
  return ctx.createBuffer(like.numberOfChannels, length, like.sampleRate);
}

export function fitBufferToSeconds(buffer: AudioBuffer, seconds: number) {
  const ctx = getAudioContext();
  const length = Math.max(1, Math.round(Math.max(0, seconds) * buffer.sampleRate));
  if (length === buffer.length) return buffer;
  const out = ctx.createBuffer(buffer.numberOfChannels, length, buffer.sampleRate);
  const ratio = buffer.length / length;
  for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    const last = src.length - 1;
    for (let i = 0; i < length; i += 1) {
      const x = i * ratio;
      const i0 = Math.min(last, Math.floor(x));
      const i1 = Math.min(last, i0 + 1);
      const t = x - i0;
      dst[i] = src[i0] * (1 - t) + src[i1] * t;
    }
  }
  return out;
}

export function concatAudio(buffers: AudioBuffer[]) {
  const ctx = getAudioContext();
  if (buffers.length === 0) {
    return ctx.createBuffer(1, 1, ctx.sampleRate);
  }
  const rate = buffers[0].sampleRate;
  const channels = Math.max(...buffers.map((buffer) => buffer.numberOfChannels));
  const length = buffers.reduce((sum, buffer) => sum + buffer.length, 0);
  const out = ctx.createBuffer(channels, Math.max(1, length), rate);
  let offset = 0;
  for (const buffer of buffers) {
    for (let ch = 0; ch < channels; ch += 1) {
      const src = buffer.getChannelData(Math.min(ch, buffer.numberOfChannels - 1));
      out.getChannelData(ch).set(src, offset);
    }
    offset += buffer.length;
  }
  return out;
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    killAllAudio();
  });
}
