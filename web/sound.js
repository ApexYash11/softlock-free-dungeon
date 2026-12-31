// Small synthesised sounds, so there are no audio files to load.
let audio = null;
let muted = false;

export const setMuted = (value) => { muted = value; };

function context() {
  audio ??= new AudioContext();
  if (audio.state === "suspended") audio.resume();
  return audio;
}

function tone(frequency, { at = 0, length = 0.12, type = "triangle", volume = 0.12, slide = 1 } = {}) {
  const a = context();
  const start = a.currentTime + at;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  osc.frequency.exponentialRampToValueAtTime(frequency * slide, start + length);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(a.destination);
  osc.start(start);
  osc.stop(start + length);
}

function rumble({ length, volume, cutoff }) {
  const a = context();
  const buffer = a.createBuffer(1, Math.ceil(a.sampleRate * length), a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const source = a.createBufferSource();
  const filter = a.createBiquadFilter();
  const gain = a.createGain();
  source.buffer = buffer;
  filter.type = "lowpass";
  filter.frequency.value = cutoff;
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(a.destination);
  source.start();
}

const SOUNDS = {
  step: () => rumble({ length: 0.06, volume: 0.18, cutoff: 900 }),
  bump: () => tone(110, { length: 0.08, volume: 0.1, slide: 0.7 }),
  collapse: () => { rumble({ length: 0.55, volume: 0.6, cutoff: 420 }); tone(90, { length: 0.4, type: "sine", volume: 0.2, slide: 0.4 }); },
  key: () => [659, 880, 1319].forEach((f, i) => tone(f, { at: i * 0.07, length: 0.25, volume: 0.08 })),
  door: () => { rumble({ length: 0.3, volume: 0.35, cutoff: 700 }); tone(196, { length: 0.3, volume: 0.1, slide: 1.5 }); },
  undo: () => tone(420, { length: 0.1, volume: 0.06, slide: 0.6 }),
  safe: () => [392, 523].forEach((f, i) => tone(f, { at: i * 0.1, length: 0.3, type: "sine", volume: 0.1 })),
  doom: () => [196, 185, 131].forEach((f, i) => tone(f, { at: i * 0.22, length: 0.7, type: "sawtooth", volume: 0.07, slide: 0.94 })),
  win: () => [392, 494, 587, 784, 988].forEach((f, i) => tone(f, { at: i * 0.09, length: 0.45, volume: 0.09 })),
};

export function play(name) {
  if (muted) return;
  // Sound is a nicety: a browser that refuses audio must not break a move.
  try { SOUNDS[name](); } catch (error) { console.warn("Sound unavailable:", error); }
}
