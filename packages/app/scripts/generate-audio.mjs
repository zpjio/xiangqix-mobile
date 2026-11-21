import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const outDir = path.resolve(__dirname, '../src/assets/audio');

const SAMPLE_RATE = 16000;

function writeWav(filename, durationSec, sampleFn) {
  const numSamples = Math.max(1, Math.round(durationSec * SAMPLE_RATE));
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // Linear PCM
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28); // Byte rate
  buf.writeUInt16LE(2, 32); // Block align
  buf.writeUInt16LE(16, 34); // Bits per sample
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  let phaseCarry = 0;
  for (let i = 0; i < numSamples; i++) {
    const t = i / SAMPLE_RATE;
    let v = sampleFn(t, i, numSamples);
    // Soft knee fade at ends to prevent speaker click
    if (i < 24) v *= i / 24;
    if (i > numSamples - 48) v *= Math.max(0, (numSamples - i) / 48);
    // Subtle deterministic transient dither for wood texture
    phaseCarry = (phaseCarry * 1103515245 + 12345) & 0x7fffffff;
    void phaseCarry;
    const clamped = Math.max(-0.98, Math.min(0.98, v));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }

  fs.writeFileSync(path.join(outDir, filename), buf);
  return buf.length;
}

function woodClackSample(t, baseFreq, gain, heavy) {
  if (t < 0) return 0;
  const dur = heavy ? 0.088 : 0.072;
  if (t > dur) return 0;
  const bodyEnv = Math.exp(-t / (heavy ? 0.022 : 0.017));
  const f = baseFreq * (heavy ? 1.48 : 1.32) * Math.exp(-t * 14) + baseFreq * 0.52;
  const tone = Math.sin(2 * Math.PI * f * t) * 0.72 + Math.sin(2 * Math.PI * (f * 2.18) * t) * 0.24;
  const transient = t < 0.014 ? Math.sin(2 * Math.PI * 1080 * t) * Math.exp(-t / 0.0032) * 0.48 : 0;
  return (tone * bodyEnv + transient) * gain;
}

fs.mkdirSync(outDir, { recursive: true });

const files = [
  ['clack_normal.wav', 0.09, (t) => woodClackSample(t, 205, 0.72, false)],
  [
    'clack_capture.wav',
    0.135,
    (t) => woodClackSample(t, 224, 0.78, true) + woodClackSample(t - 0.042, 174, 0.62, true),
  ],
  [
    'clack_check.wav',
    0.19,
    (t) => {
      const wood = woodClackSample(t, 220, 0.72, true);
      const tChime = t - 0.026;
      const chime =
        tChime > 0
          ? (Math.sin(2 * Math.PI * 660 * tChime) * 0.42 + Math.sin(2 * Math.PI * 880 * tChime) * 0.36) *
            Math.exp(-tChime / 0.055)
          : 0;
      return wood + chime;
    },
  ],
  [
    'clack_mate.wav',
    0.32,
    (t) => {
      const drumEnv = Math.exp(-t / 0.095);
      const drumF = 128 * Math.exp(-t * 4.5) + 46;
      const drum = Math.sin(2 * Math.PI * drumF * t) * drumEnv * 0.62;
      const tChord = t - 0.055;
      const chord =
        tChord > 0
          ? (Math.sin(2 * Math.PI * 523.25 * tChord) * 0.26 +
              Math.sin(2 * Math.PI * 783.99 * tChord) * 0.24 +
              Math.sin(2 * Math.PI * 1046.5 * tChord) * 0.22) *
            Math.exp(-tChord / 0.11)
          : 0;
      return drum + chord;
    },
  ],
  [
    'clack_invalid.wav',
    0.095,
    (t) => {
      const f = 132 * Math.exp(-t * 6.5);
      return Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.026) * 0.56;
    },
  ],
  [
    'chime_success.wav',
    0.22,
    (t) => {
      const n1 = Math.sin(2 * Math.PI * 587.33 * t) * Math.exp(-t / 0.065) * 0.42;
      const t2 = t - 0.078;
      const n2 = t2 > 0 ? Math.sin(2 * Math.PI * 880 * t2) * Math.exp(-t2 / 0.072) * 0.45 : 0;
      return n1 + n2;
    },
  ],
];

let totalBytes = 0;
for (const [name, dur, fn] of files) {
  const bytes = writeWav(name, dur, fn);
  totalBytes += bytes;
}

console.log(`[generate-audio] wrote ${files.length} WAV files to src/assets/audio/ (${(totalBytes / 1024).toFixed(1)} KB total)`);
