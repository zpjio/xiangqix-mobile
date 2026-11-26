import {
  CombatEffectType,
  WoodAcousticReport,
  WoodClackOptions,
  WoodSoundVariant,
} from '../types';

const WOOD_VARIANTS: {
  id: WoodSoundVariant;
  label: string;
  pitchMultiplier: number;
  harmonicRatio: number;
  noiseFreq: number;
  noiseQ: number;
}[] = [
  {
    id: 'zitan-dense',
    label: '小叶紫檀 · 沉穆金石音',
    pitchMultiplier: 0.94,
    harmonicRatio: 2.38,
    noiseFreq: 1650,
    noiseQ: 4.2,
  },
  {
    id: 'boxwood-warm',
    label: '温润黄杨 · 醇厚木质音',
    pitchMultiplier: 1.0,
    harmonicRatio: 2.12,
    noiseFreq: 1380,
    noiseQ: 3.1,
  },
  {
    id: 'huali-crisp',
    label: '黄花梨木 · 清越激越音',
    pitchMultiplier: 1.09,
    harmonicRatio: 2.65,
    noiseFreq: 2150,
    noiseQ: 5.0,
  },
  {
    id: 'ebony-deep',
    label: '千年乌木 · 浑厚低回音',
    pitchMultiplier: 0.87,
    harmonicRatio: 1.92,
    noiseFreq: 1180,
    noiseQ: 3.6,
  },
];

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!sharedAudioCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/** 合成空间木纹落子声学效果（支持盘心空腔共鸣 vs 边框刚度、双子交击与立体声像） */
export function playWoodClackSound(
  optionsOrCapture: boolean | WoodClackOptions = false
): WoodAcousticReport | null {
  const opts: WoodClackOptions =
    typeof optionsOrCapture === 'boolean' ? { isCapture: optionsOrCapture } : optionsOrCapture;

  const isCapture = opts.isCapture ?? false;
  const row = opts.row ?? 4.5;
  const col = opts.col ?? 4;

  const normRow = (row - 4.5) / 4.5;
  const normCol = (col - 4) / 4;
  const normDist = Math.min(1, Math.hypot(normRow, normCol) / Math.SQRT2);
  const centerProximity = 1 - normDist;

  const chosenVariant = opts.variant
    ? WOOD_VARIANTS.find((v) => v.id === opts.variant) || WOOD_VARIANTS[0]
    : WOOD_VARIANTS[Math.floor(Math.random() * WOOD_VARIANTS.length)];
  const microJitter = 0.955 + Math.random() * 0.09;

  const spatialBaseFreq = 275 - centerProximity * 100;
  const baseFreq = Math.round(
    spatialBaseFreq * chosenVariant.pitchMultiplier * microJitter * (isCapture ? 0.92 : 1)
  );
  const decaySec = (0.072 + centerProximity * 0.058) * (isCapture ? 1.15 : 1);

  const zoneLabel =
    centerProximity > 0.66
      ? '中宫/河界 · 盘心空腔浑厚共鸣'
      : centerProximity > 0.35
      ? '内腹纵线 · 均衡木案共振'
      : '紫檀边廓 · 边框实木清脆刚音';

  const ctx = getAudioContext();
  if (!ctx) {
    return {
      variantName: chosenVariant.label,
      zoneLabel,
      baseFreqHz: baseFreq,
      decayMs: Math.round(decaySec * 1000),
    };
  }

  try {
    const now = ctx.currentTime;
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime(((col - 4) / 4) * 0.55, now);
      panner.connect(ctx.destination);
    }
    const outputNode: AudioNode = panner || ctx.destination;

    const triggerWoodStrike = (
      startTime: number,
      freq: number,
      duration: number,
      gainPeak: number,
      stiffnessBoost: number
    ) => {
      const bodyOsc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(freq, startTime);
      bodyOsc.frequency.exponentialRampToValueAtTime(freq * 0.34, startTime + duration);

      bodyGain.gain.setValueAtTime(0.001, startTime);
      bodyGain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.003);
      bodyGain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

      bodyOsc.connect(bodyGain);
      bodyGain.connect(outputNode);
      bodyOsc.start(startTime);
      bodyOsc.stop(startTime + duration + 0.01);

      const overtoneOsc = ctx.createOscillator();
      const overtoneGain = ctx.createGain();
      overtoneOsc.type = 'sine';
      const overtoneFreq = freq * chosenVariant.harmonicRatio * (1 + stiffnessBoost * 0.15);
      overtoneOsc.frequency.setValueAtTime(overtoneFreq, startTime);
      overtoneOsc.frequency.exponentialRampToValueAtTime(
        overtoneFreq * 0.48,
        startTime + duration * 0.55
      );

      const overtonePeak = gainPeak * (0.28 + stiffnessBoost * 0.32);
      overtoneGain.gain.setValueAtTime(0.001, startTime);
      overtoneGain.gain.linearRampToValueAtTime(overtonePeak, startTime + 0.002);
      overtoneGain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration * 0.55);

      overtoneOsc.connect(overtoneGain);
      overtoneGain.connect(outputNode);
      overtoneOsc.start(startTime);
      overtoneOsc.stop(startTime + duration * 0.6);

      const bufferSize = Math.floor(ctx.sampleRate * 0.024);
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
      }

      const noiseSource = ctx.createBufferSource();
      noiseSource.buffer = noiseBuffer;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.setValueAtTime(
        chosenVariant.noiseFreq * (0.9 + stiffnessBoost * 0.35) * microJitter,
        startTime
      );
      bandpass.Q.setValueAtTime(chosenVariant.noiseQ, startTime);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(gainPeak * (0.42 + stiffnessBoost * 0.25), startTime);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.022);

      noiseSource.connect(bandpass);
      bandpass.connect(noiseGain);
      noiseGain.connect(outputNode);
      noiseSource.start(startTime);
    };

    if (isCapture) {
      triggerWoodStrike(now, baseFreq * 1.48, 0.048, 0.26, 0.85);
      triggerWoodStrike(now + 0.018, baseFreq, decaySec, 0.38, normDist);
    } else {
      triggerWoodStrike(now, baseFreq, decaySec, 0.28, normDist);
    }
  } catch {
    // Ignore audio context restriction errors
  }

  return {
    variantName: chosenVariant.label,
    zoneLabel,
    baseFreqHz: baseFreq,
    decayMs: Math.round(decaySec * 1000),
  };
}

/** 提子离案时的轻柔木纹微响 */
export function playPieceLiftSound(row = 4.5, col = 4) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const base = 320 + ((Math.abs(row - 4.5) + Math.abs(col - 4)) / 8.5) * 60;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.18, now + 0.032);

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.038);
  } catch {
    // Ignore
  }
}

/**
 * 合成古风战局音效（零音频素材，纯 Web Audio API 物理建模）
 * - capture: 清脆双子交击 + 竹木重击
 * - check: 金石惊弦（铜磬泛音 + 紧促古弦微鸣）
 * - checkmate: 古锣定鼎（青铜古锣低频金属谐波 + 宫徵和鸣）
 */
export function playCombatSound(
  type: CombatEffectType,
  opts: { row?: number; col?: number } = {}
): WoodAcousticReport | null {
  const row = opts.row ?? 4.5;
  const col = opts.col ?? 4;
  const report = playWoodClackSound({
    isCapture: type === 'capture' || type === 'checkmate',
    row,
    col,
  });

  const ctx = getAudioContext();
  if (!ctx) return report;

  try {
    const now = ctx.currentTime;
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime(((col - 4) / 4) * 0.42, now);
      panner.connect(ctx.destination);
    }
    const outputNode: AudioNode = panner || ctx.destination;

    if (type === 'capture') {
      // 吃子额外添一缕清脆短促玉石击响
      const snapOsc = ctx.createOscillator();
      const snapGain = ctx.createGain();
      snapOsc.type = 'triangle';
      snapOsc.frequency.setValueAtTime(1180, now + 0.012);
      snapOsc.frequency.exponentialRampToValueAtTime(420, now + 0.085);
      snapGain.gain.setValueAtTime(0.001, now + 0.012);
      snapGain.gain.linearRampToValueAtTime(0.14, now + 0.016);
      snapGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
      snapOsc.connect(snapGain);
      snapGain.connect(outputNode);
      snapOsc.start(now + 0.012);
      snapOsc.stop(now + 0.095);
    } else if (type === 'check') {
      // 将军 · 金石惊弦（紧促拨弦 + 清越铜磬泛音）
      const pluckOsc = ctx.createOscillator();
      const pluckGain = ctx.createGain();
      pluckOsc.type = 'sawtooth';
      const pluckFilter = ctx.createBiquadFilter();
      pluckFilter.type = 'lowpass';
      pluckFilter.frequency.setValueAtTime(2200, now + 0.02);
      pluckFilter.frequency.exponentialRampToValueAtTime(520, now + 0.45);

      pluckOsc.frequency.setValueAtTime(311.13, now + 0.02); // D#4 紧迫感
      pluckOsc.frequency.exponentialRampToValueAtTime(293.66, now + 0.09); // D4 微揉弦
      pluckGain.gain.setValueAtTime(0.001, now + 0.02);
      pluckGain.gain.linearRampToValueAtTime(0.13, now + 0.026);
      pluckGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.48);

      pluckOsc.connect(pluckFilter);
      pluckFilter.connect(pluckGain);
      pluckGain.connect(outputNode);
      pluckOsc.start(now + 0.02);
      pluckOsc.stop(now + 0.5);

      // 铜磬清越泛音列（非整数倍金石频谱）
      const chimePartials = [
        { freq: 587.33, peak: 0.14, decay: 0.72 },
        { freq: 587.33 * 1.498, peak: 0.09, decay: 0.54 },
        { freq: 587.33 * 2.756, peak: 0.045, decay: 0.34 },
      ];
      for (const p of chimePartials) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(p.freq, now + 0.03);
        gain.gain.setValueAtTime(0.001, now + 0.03);
        gain.gain.linearRampToValueAtTime(p.peak, now + 0.038);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.03 + p.decay);
        osc.connect(gain);
        gain.connect(outputNode);
        osc.start(now + 0.03);
        osc.stop(now + 0.05 + p.decay);
      }
    } else if (type === 'checkmate') {
      // 绝杀 · 古锣定鼎（青铜古锣低频金属谐波 + 宫徵庄重和鸣）
      const gongPartials = [
        { freq: 130.81, peak: 0.22, decay: 1.55, type: 'sine' as OscillatorType },
        { freq: 196.0, peak: 0.14, decay: 1.32, type: 'triangle' as OscillatorType },
        { freq: 130.81 * 2.14, peak: 0.095, decay: 1.05, type: 'sine' as OscillatorType },
        { freq: 130.81 * 2.91, peak: 0.06, decay: 0.85, type: 'sine' as OscillatorType },
        { freq: 130.81 * 3.74, peak: 0.04, decay: 0.65, type: 'sine' as OscillatorType },
        { freq: 523.25, peak: 0.08, decay: 1.15, type: 'sine' as OscillatorType },
      ];
      for (const p of gongPartials) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = p.type;
        osc.frequency.setValueAtTime(p.freq * 1.015, now + 0.025);
        osc.frequency.exponentialRampToValueAtTime(p.freq, now + 0.16);
        gain.gain.setValueAtTime(0.001, now + 0.025);
        gain.gain.linearRampToValueAtTime(p.peak, now + 0.045);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.04 + p.decay);
        osc.connect(gain);
        gain.connect(outputNode);
        osc.start(now + 0.025);
        osc.stop(now + 0.08 + p.decay);
      }

      // 古锣金属颤振余波（带通滤波噪波）
      const washLen = Math.floor(ctx.sampleRate * 0.45);
      const washBuf = ctx.createBuffer(1, washLen, ctx.sampleRate);
      const washData = washBuf.getChannelData(0);
      for (let i = 0; i < washLen; i++) {
        washData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (washLen * 0.34));
      }
      const washSrc = ctx.createBufferSource();
      washSrc.buffer = washBuf;
      const washFilter = ctx.createBiquadFilter();
      washFilter.type = 'bandpass';
      washFilter.frequency.setValueAtTime(840, now + 0.03);
      washFilter.Q.setValueAtTime(2.6, now + 0.03);
      const washGain = ctx.createGain();
      washGain.gain.setValueAtTime(0.001, now + 0.03);
      washGain.gain.linearRampToValueAtTime(0.11, now + 0.06);
      washGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.48);
      washSrc.connect(washFilter);
      washFilter.connect(washGain);
      washGain.connect(outputNode);
      washSrc.start(now + 0.03);
    }
  } catch {
    // Ignore audio context restriction errors
  }

  return report;
}

