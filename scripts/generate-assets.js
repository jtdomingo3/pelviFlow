/**
 * Pure Node.js offline asset generator for PelviFlow.
 * Synthesizes soft calming WAV audio chimes and clean PNG/SVG brand icons
 * with zero external dependencies.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ASSETS_DIR = path.join(__dirname, '..', 'assets');
const AUDIO_DIR = path.join(ASSETS_DIR, 'audio');

fs.mkdirSync(AUDIO_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// WAV Synthesizer (16-bit PCM mono, 22050 Hz)
// ---------------------------------------------------------------------------
function writeWav(filename, durationSec, sampleFn) {
  const sampleRate = 22050;
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buffer.writeUInt16LE(2, 32); // block align
  buffer.writeUInt16LE(16, 34); // bits per sample
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const raw = Math.max(-0.98, Math.min(0.98, sampleFn(t, durationSec)));
    buffer.writeInt16LE(Math.round(raw * 32767), 44 + i * 2);
  }

  fs.writeFileSync(path.join(AUDIO_DIR, filename), buffer);
}

const envSmooth = (t, dur, attack = 0.04) => {
  if (t < 0 || t > dur) return 0;
  const att = Math.min(1, t / attack);
  const rel = Math.exp(-3.6 * Math.max(0, t - attack) / Math.max(0.05, dur - attack));
  const tailFade = t > dur - 0.05 ? (dur - t) / 0.05 : 1;
  return att * rel * tailFade;
};

// Soft ascending chime for inhale
writeWav('inhale.wav', 0.65, (t, dur) => {
  const f1 = 396; // G4 gentle solfeggio-like calm tone
  const f2 = 594; // fifth harmonic
  const e = envSmooth(t, dur, 0.08);
  return e * 0.28 * (0.78 * Math.sin(2 * Math.PI * f1 * t) + 0.22 * Math.sin(2 * Math.PI * f2 * t));
});

// Soft warm descending chime for exhale
writeWav('exhale.wav', 0.8, (t, dur) => {
  const freq = 330 - 34 * (t / dur);
  const e = envSmooth(t, dur, 0.09);
  return e * 0.25 * (0.85 * Math.sin(2 * Math.PI * freq * t) + 0.15 * Math.sin(2 * Math.PI * freq * 1.5 * t));
});

// Gentle double-bell for side switch
writeWav('switch_side.wav', 0.9, (t) => {
  const a = t >= 0 ? envSmooth(t, 0.45, 0.02) * Math.sin(2 * Math.PI * 523.25 * t) : 0;
  const b = t >= 0.24 ? envSmooth(t - 0.24, 0.66, 0.02) * Math.sin(2 * Math.PI * 659.25 * (t - 0.24)) : 0;
  return 0.26 * (a * 0.85 + b);
});

// Warm low singing-bowl chime for rest start
writeWav('rest_start.wav', 1.0, (t, dur) => {
  const e = envSmooth(t, dur, 0.03);
  return (
    e *
    0.27 *
    (0.65 * Math.sin(2 * Math.PI * 293.66 * t) +
      0.25 * Math.sin(2 * Math.PI * 440 * t) +
      0.1 * Math.sin(2 * Math.PI * 587.33 * t))
  );
});

// Subtle soft tick for 3-2-1 countdown
writeWav('tick.wav', 0.18, (t, dur) => {
  const e = envSmooth(t, dur, 0.01);
  return e * 0.18 * Math.sin(2 * Math.PI * 480 * t);
});

// Peaceful 3-note arpeggio for workout completion
writeWav('complete.wav', 1.6, (t) => {
  const notes = [
    { start: 0.0, freq: 392.0, dur: 1.2 }, // G4
    { start: 0.2, freq: 493.88, dur: 1.2 }, // B4
    { start: 0.42, freq: 587.33, dur: 1.18 }, // D5
  ];
  let sum = 0;
  for (const n of notes) {
    if (t >= n.start) {
      const lt = t - n.start;
      sum += envSmooth(lt, n.dur, 0.03) * Math.sin(2 * Math.PI * n.freq * lt);
    }
  }
  return 0.19 * sum;
});

// ---------------------------------------------------------------------------
// Vector SVG Brand Icons
// ---------------------------------------------------------------------------
const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <rect width="1024" height="1024" rx="220" fill="#1B4332"/>
  <circle cx="512" cy="512" r="320" fill="#2D6A4F" opacity="0.45"/>
  <circle cx="512" cy="512" r="245" fill="none" stroke="#D8F3DC" stroke-width="20" opacity="0.8"/>
  <circle cx="512" cy="512" r="185" fill="none" stroke="#E9C46A" stroke-width="10" stroke-dasharray="22 18" opacity="0.9"/>
  <path d="M512 290 C410 385 380 480 380 560 C380 650 438 710 512 732 C586 710 644 650 644 560 C644 480 614 385 512 290 Z" fill="#D8F3DC"/>
  <path d="M512 375 C468 440 448 505 448 560 C448 615 476 660 512 680 C548 660 576 615 576 560 C576 505 556 440 512 375 Z" fill="#1B4332" opacity="0.9"/>
  <circle cx="512" cy="552" r="34" fill="#E9C46A"/>
</svg>`;

const adaptiveSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <circle cx="512" cy="512" r="270" fill="none" stroke="#D8F3DC" stroke-width="20" opacity="0.85"/>
  <circle cx="512" cy="512" r="210" fill="none" stroke="#E9C46A" stroke-width="10" stroke-dasharray="22 18" opacity="0.9"/>
  <path d="M512 330 C425 415 398 492 398 558 C398 634 448 688 512 706 C576 688 626 634 626 558 C626 492 599 415 512 330 Z" fill="#D8F3DC"/>
  <path d="M512 405 C475 460 456 512 456 558 C456 604 482 642 512 660 C542 642 568 604 568 558 C568 512 549 460 512 405 Z" fill="#1B4332"/>
  <circle cx="512" cy="552" r="30" fill="#E9C46A"/>
</svg>`;

fs.writeFileSync(path.join(ASSETS_DIR, 'icon.svg'), iconSvg);
fs.writeFileSync(path.join(ASSETS_DIR, 'adaptive-icon.svg'), adaptiveSvg);

// ---------------------------------------------------------------------------
// Minimal Pure-JS PNG Generator (RGB/RGBA, deflate) for Android prebuild
// ---------------------------------------------------------------------------
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function createPng(size, pixelFn) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixelFn(x / size, y / size);
      const off = rowStart + 1 + x * 4;
      raw[off] = r;
      raw[off + 1] = g;
      raw[off + 2] = b;
      raw[off + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blend(bg, fg, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  return [
    Math.round(bg[0] * (1 - a) + fg[0] * a),
    Math.round(bg[1] * (1 - a) + fg[1] * a),
    Math.round(bg[2] * (1 - a) + fg[2] * a),
    255,
  ];
}

const FOREST = [27, 67, 50];
const FOREST_LIGHT = [45, 106, 79];
const SAGE = [216, 243, 220];
const GOLD = [233, 196, 106];

function renderBrandPixel(u, v, transparentBg = false, scale = 1.0) {
  const dx = (u - 0.5) / scale;
  const dy = (v - 0.5) / scale;
  const d = Math.sqrt(dx * dx + dy * dy);
  const angle = Math.atan2(dy, dx);

  let col = transparentBg ? [0, 0, 0, 0] : [FOREST[0], FOREST[1], FOREST[2], 255];

  if (!transparentBg && d < 0.34) {
    col = blend(col, FOREST_LIGHT, 0.48 * Math.max(0, Math.min(1, (0.34 - d) * 60)));
  }

  // Outer sage ring
  const outerRing = Math.abs(d - 0.27);
  if (outerRing < 0.015) {
    const aa = Math.max(0, Math.min(1, (0.015 - outerRing) * 140));
    col = transparentBg ? [SAGE[0], SAGE[1], SAGE[2], Math.round(aa * 235)] : blend(col, SAGE, aa * 0.85);
  }

  // Gold dashed inner ring
  const innerRing = Math.abs(d - 0.21);
  if (innerRing < 0.008) {
    const dash = Math.sin(angle * 14) > -0.15;
    if (dash) {
      const aa = Math.max(0, Math.min(1, (0.008 - innerRing) * 200));
      col = transparentBg ? [GOLD[0], GOLD[1], GOLD[2], Math.round(aa * 240)] : blend(col, GOLD, aa * 0.92);
    }
  }

  // Calm lotus/drop leaf silhouette
  const ly = dy + 0.015;
  if (ly > -0.21 && ly < 0.19) {
    const t = (ly + 0.21) / 0.4; // 0 top, 1 bottom
    const halfWidth = 0.132 * Math.sin(Math.pow(t, 0.72) * Math.PI);
    const adx = Math.abs(dx);
    if (adx < halfWidth) {
      const aa = Math.max(0, Math.min(1, (halfWidth - adx) * 160));
      col = transparentBg ? [SAGE[0], SAGE[1], SAGE[2], Math.round(aa * 255)] : blend(col, SAGE, aa);
    }
    const innerHalf = 0.078 * Math.sin(Math.pow(Math.max(0, Math.min(1, (ly + 0.13) / 0.29)), 0.78) * Math.PI);
    if (ly > -0.13 && ly < 0.16 && adx < innerHalf) {
      const aa = Math.max(0, Math.min(1, (innerHalf - adx) * 160));
      col = blend([col[0], col[1], col[2]], FOREST, aa * 0.95);
    }
  }

  // Center amber dot (pelvic breathing focus)
  const dot = Math.sqrt(dx * dx + (dy - 0.032) * (dy - 0.032));
  if (dot < 0.034) {
    const aa = Math.max(0, Math.min(1, (0.034 - dot) * 180));
    col = blend([col[0], col[1], col[2]], GOLD, aa);
  }

  return col;
}

fs.writeFileSync(path.join(ASSETS_DIR, 'icon.png'), createPng(512, (u, v) => renderBrandPixel(u, v, false, 1.0)));
fs.writeFileSync(path.join(ASSETS_DIR, 'adaptive-icon.png'), createPng(512, (u, v) => renderBrandPixel(u, v, true, 0.85)));
fs.writeFileSync(path.join(ASSETS_DIR, 'splash-icon.png'), createPng(512, (u, v) => renderBrandPixel(u, v, true, 0.95)));
fs.writeFileSync(path.join(ASSETS_DIR, 'favicon.png'), createPng(64, (u, v) => renderBrandPixel(u, v, false, 1.08)));

console.log('Generated PelviFlow offline audio chimes and brand icon assets.');
