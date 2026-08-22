const BOARD_KEY = "sonidero-board";

export type SavedBuffer = {
  name: string;
  sampleRate: number;
  channels: string[];
};

export type SavedBoard = {
  v: 1;
  items: unknown[];
  ligas: unknown[];
  bpm: number;
  zoom: number;
  buffers: Record<string, SavedBuffer>;
};

function u8ToB64(bytes: Uint8Array) {
  let binary = "";
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, Math.min(i + chunk, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function b64ToU8(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeAudioBuffer(name: string, buffer: AudioBuffer): SavedBuffer {
  const channels: string[] = [];
  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const data = buffer.getChannelData(c);
    const ints = new Int16Array(data.length);
    for (let i = 0; i < data.length; i += 1) {
      const sample = Math.max(-1, Math.min(1, data[i] ?? 0));
      ints[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    }
    channels.push(u8ToB64(new Uint8Array(ints.buffer)));
  }
  return {
    name,
    sampleRate: buffer.sampleRate,
    channels,
  };
}

export function decodeAudioBuffer(
  ctx: AudioContext,
  saved: SavedBuffer,
): { name: string; buffer: AudioBuffer } {
  const frames = saved.channels[0]
    ? b64ToU8(saved.channels[0]).byteLength / 2
    : 0;
  const buffer = ctx.createBuffer(
    Math.max(1, saved.channels.length),
    Math.max(1, frames),
    saved.sampleRate || 44100,
  );
  saved.channels.forEach((raw, index) => {
    if (index >= buffer.numberOfChannels) return;
    const bytes = b64ToU8(raw);
    const ints = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
    const data = buffer.getChannelData(index);
    const n = Math.min(data.length, ints.length);
    for (let i = 0; i < n; i += 1) {
      const value = ints[i] ?? 0;
      data[i] = value < 0 ? value / 0x8000 : value / 0x7fff;
    }
  });
  return { name: saved.name || "sample", buffer };
}

export function readSavedBoard(): SavedBoard | null {
  try {
    const raw = localStorage.getItem(BOARD_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as SavedBoard;
    if (!data || data.v !== 1 || !Array.isArray(data.items) || !Array.isArray(data.ligas)) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export function writeSavedBoard(data: SavedBoard) {
  const packed = JSON.stringify(data);
  try {
    localStorage.setItem(BOARD_KEY, packed);
    return true;
  } catch {
    try {
      localStorage.setItem(
        BOARD_KEY,
        JSON.stringify({ ...data, buffers: {} }),
      );
      return true;
    } catch {
      return false;
    }
  }
}
