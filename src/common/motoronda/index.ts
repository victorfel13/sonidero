import {
  audioGen,
  getAudioContext,
  getMasterGain,
  killAllAudio,
  resumeAudioContext,
} from "../motorsample";

export type OndaWave = "sine" | "square" | "sawtooth" | "triangle" | "noise";
export type OndaHit = "sostener" | "golpe";

type VoiceBag = {
  voices: Map<string, OscVoice>;
};

const bag: VoiceBag = (() => {
  const root = globalThis as typeof globalThis & { __sonideroOsc?: VoiceBag };
  if (!root.__sonideroOsc) {
    root.__sonideroOsc = { voices: new Map() };
  }
  return root.__sonideroOsc;
})();

const voices = bag.voices;

function makeNoiseBuffer(ctx: AudioContext, seconds = 1) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export class OscVoice {
  frequency = 220;
  level = 0.22;
  held = false;
  striking = false;
  wave: OndaWave = "sine";
  osc: OscillatorNode | null = null;
  noise: AudioBufferSourceNode | null = null;
  vca: GainNode;
  started = false;
  live = true;
  gen: number;
  ctx: AudioContext;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.gen = audioGen();
    this.vca = this.ctx.createGain();
    this.vca.gain.value = 0;
    this.vca.connect(getMasterGain());
    this.buildSource("sine");
  }

  ensure() {
    if (!this.live || this.started || this.gen !== audioGen()) return;
    if (this.ctx.state === "closed") return;
    if (this.wave === "noise") this.noise?.start();
    else this.osc?.start();
    this.started = true;
  }

  stopSource() {
    const src = this.noise ?? this.osc;
    if (this.started) {
      try {
        src?.stop();
      } catch {
        // already stopped
      }
    }
    try {
      src?.disconnect();
    } catch {
      // already disconnected
    }
    this.osc = null;
    this.noise = null;
    this.started = false;
  }

  buildSource(wave: OndaWave) {
    const keepHeld = this.held;
    this.stopSource();
    this.wave = wave;

    if (this.ctx.state === "closed" || !this.live) return;

    if (wave === "noise") {
      this.noise = this.ctx.createBufferSource();
      this.noise.buffer = makeNoiseBuffer(this.ctx);
      this.noise.loop = true;
      this.noise.playbackRate.value = Math.max(0.1, this.frequency / 220);
      this.noise.connect(this.vca);
    } else {
      this.osc = this.ctx.createOscillator();
      this.osc.type = wave;
      this.osc.frequency.value = this.frequency;
      this.osc.connect(this.vca);
    }

    if (keepHeld) {
      this.held = true;
      this.ensure();
      this.applyGain();
    }
  }

  setWave(type: OndaWave) {
    if (!this.live) return;
    if (type === this.wave) {
      if (type !== "noise" && this.osc) this.osc.type = type;
      return;
    }
    if (type !== "noise" && this.wave !== "noise" && this.osc) {
      this.wave = type;
      this.osc.type = type;
      return;
    }
    this.buildSource(type);
  }

  setFrequency(hz: number) {
    if (!this.live || this.ctx.state === "closed") return;
    this.frequency = hz;
    if (this.striking) return;
    if (this.osc) {
      this.osc.frequency.setValueAtTime(hz, this.ctx.currentTime);
    }
    if (this.noise) {
      this.noise.playbackRate.setValueAtTime(
        Math.max(0.1, hz / 220),
        this.ctx.currentTime,
      );
    }
  }

  setLevel(amount: number) {
    this.level = Math.min(0.45, Math.max(0, amount));
    if (!this.striking) this.applyGain();
  }

  open() {
    if (!this.live || this.gen !== audioGen()) return;
    this.striking = false;
    this.ensure();
    this.held = true;
    this.applyGain();
  }

  close() {
    if (this.striking) return;
    this.held = false;
    this.applyGain();
  }

  strike() {
    if (!this.live || this.gen !== audioGen()) return;
    if (this.ctx.state === "closed") return;
    this.ensure();
    this.held = false;
    this.striking = true;

    const now = this.ctx.currentTime;
    const amp = Math.max(0.05, this.level);
    const kick = this.wave === "sine";
    const attack = kick ? 0.003 : 0.001;
    const decay = kick ? 0.038 : this.wave === "noise" ? 0.018 : 0.05;

    this.vca.gain.cancelScheduledValues(now);
    this.vca.gain.setValueAtTime(0.0001, now);
    this.vca.gain.exponentialRampToValueAtTime(amp, now + attack);
    this.vca.gain.exponentialRampToValueAtTime(0.0001, now + decay);

    if (this.osc) {
      const body = kick ? Math.max(36, this.frequency * 0.25) : Math.max(32, this.frequency);
      const click = kick ? Math.max(body * 7, 160) : body;
      this.osc.frequency.cancelScheduledValues(now);
      this.osc.frequency.setValueAtTime(click, now);
      this.osc.frequency.exponentialRampToValueAtTime(body, now + decay * 0.85);
    }

    window.setTimeout(() => {
      if (!this.live) return;
      this.striking = false;
      if (!this.held) {
        try {
          this.vca.gain.setValueAtTime(0, this.ctx.currentTime);
        } catch {
          // context gone
        }
      }
    }, Math.ceil(decay * 1000) + 20);
  }

  applyGain() {
    if (!this.live || this.ctx.state === "closed") return;
    if (this.striking) return;
    this.vca.gain.cancelScheduledValues(this.ctx.currentTime);
    this.vca.gain.setValueAtTime(
      this.held ? this.level : 0,
      this.ctx.currentTime,
    );
  }

  dispose() {
    this.live = false;
    this.held = false;
    this.striking = false;
    if (this.ctx.state === "closed") {
      this.started = false;
      this.osc = null;
      this.noise = null;
      return;
    }
    this.vca.gain.setValueAtTime(0, this.ctx.currentTime);
    try {
      this.vca.disconnect();
    } catch {
      // already disconnected
    }
    this.stopSource();
  }
}

export function getOscVoice(id: string) {
  let voice = voices.get(id);
  if (!voice || !voice.live || voice.gen !== audioGen()) {
    voice?.dispose();
    voice = new OscVoice(getAudioContext());
    voices.set(id, voice);
  }
  return voice;
}

export function peekOscVoice(id: string) {
  const voice = voices.get(id);
  if (!voice?.live || voice.gen !== audioGen()) return undefined;
  return voice;
}

export function dropOscVoice(id: string) {
  const voice = voices.get(id);
  if (!voice) return;
  voice.dispose();
  voices.delete(id);
}

export function dropMissingOscVoices(ids: Set<string>) {
  for (const id of [...voices.keys()]) {
    if (!ids.has(id)) dropOscVoice(id);
  }
}

export function dropAllOscVoices() {
  for (const id of [...voices.keys()]) dropOscVoice(id);
  voices.clear();
}

export function knobToHz(value: number) {
  const n = Math.min(100, Math.max(1, value));
  const t = (n - 1) / 99;
  return 110 * Math.pow(2, t * 4);
}

export function fadeToLevel(value: number) {
  return (Math.min(100, Math.max(0, value)) / 100) * 0.35;
}

export function openOsc(id: string) {
  const voice = peekOscVoice(id);
  if (!voice) return;
  if (voice.ctx.state === "suspended") {
    const gen = audioGen();
    void resumeAudioContext().then(() => {
      if (audioGen() !== gen) return;
      peekOscVoice(id)?.open();
    });
    return;
  }
  voice.open();
}

export function strikeOsc(id: string) {
  const voice = getOscVoice(id);
  if (voice.ctx.state === "suspended") {
    const gen = audioGen();
    void resumeAudioContext().then(() => {
      if (audioGen() !== gen) return;
      peekOscVoice(id)?.strike();
    });
    return;
  }
  voice.strike();
}

export function closeOsc(id: string) {
  peekOscVoice(id)?.close();
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    dropAllOscVoices();
    killAllAudio();
  });
}
