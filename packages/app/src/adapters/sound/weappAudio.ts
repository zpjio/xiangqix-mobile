import Taro from '@tarojs/taro';

const LOCAL_WEAPP_SFX: Record<string, string> = {
  clack_normal: '/assets/audio/clack_normal.wav',
  clack_capture: '/assets/audio/clack_capture.wav',
  clack_check: '/assets/audio/clack_check.wav',
  clack_mate: '/assets/audio/clack_mate.wav',
  clack_invalid: '/assets/audio/clack_invalid.wav',
  chime_success: '/assets/audio/chime_success.wav',
  // 仅保留「将军 / 绝杀」两段语音（macOS Tingting 离线合成，afconvert 压缩为 m4a）。
  // 原完整着法字音包（82 段单字 + 高频双字词组）已删除：小程序现在只播将军/绝杀，
  // 其余 80 段不会命中 notationToAudioClips，纯属主包死重量（约 168KB）。
  juesha: '/assets/audio/juesha.m4a',
  jiangjun: '/assets/audio/jiangjun.m4a',
};

const WEAPP_AUDIO_BASE = (process.env.TARO_APP_AUDIO_BASE_URL || '').replace(/\/+$/, '');
// 语音就绪只要求将军/绝杀两段（完整着法字音包已从包内移除）。
export const WEAPP_VOICE_READY_KEYS = ['jiangjun', 'juesha'] as const;
const WEAPP_PRELOAD_SFX_KEYS = ['clack_normal', 'clack_capture', 'clack_check', 'clack_invalid'] as const;
const weappClipCtxMap = new Map<string, Taro.InnerAudioContext>();
let weappSfxPreloaded = false;

function resolveWeappClipSrc(clipKey: string): string {
  return LOCAL_WEAPP_SFX[clipKey] || (WEAPP_AUDIO_BASE ? `${WEAPP_AUDIO_BASE}/${clipKey}.mp3` : '');
}

// 语音包是否完整只取决于打包进包内的资源表，模块加载时算一次即可，
// 避免设置页每次渲染都遍历整表做字符串拼接。
const WEAPP_VOICE_PACK_READY = WEAPP_VOICE_READY_KEYS.every((key) => Boolean(resolveWeappClipSrc(key)));

export function hasWeappVoicePack(): boolean {
  return WEAPP_VOICE_PACK_READY;
}

function getOrCreateWeappClipCtx(clipKey: string): Taro.InnerAudioContext | null {
  const existing = weappClipCtxMap.get(clipKey);
  if (existing) return existing;
  const src = resolveWeappClipSrc(clipKey);
  if (!src) return null;
  try {
    const ctx = Taro.createInnerAudioContext();
    ctx.obeyMuteSwitch = true;
    ctx.src = src;
    weappClipCtxMap.set(clipKey, ctx);
    return ctx;
  } catch {
    return null;
  }
}

/** 进入棋盘页时静默预建高频落子音效实例，消除 iOS 微信首步 150-300ms 冷启动延迟与快手吞音 */
export function preloadWeappBoardSfx(): void {
  if (weappSfxPreloaded) return;
  if (typeof Taro.createInnerAudioContext !== 'function') return;
  weappSfxPreloaded = true;
  for (const key of WEAPP_PRELOAD_SFX_KEYS) {
    getOrCreateWeappClipCtx(key);
  }
}

export function playWeappClip(clipKey: string): void {
  const ctx = getOrCreateWeappClipCtx(clipKey);
  if (!ctx) return;
  try {
    if (typeof ctx.stop === 'function') ctx.stop();
    if (typeof ctx.seek === 'function') ctx.seek(0);
    ctx.play();
  } catch {
    // ignore missing audio clip in sandbox
  }
}

// 小程序播报队列：我方 / 对方着法常相隔不足 500ms，必须等上一句完整播完再播下一句。
// 只在用户主动停止时清空；普通新播报一律入队，避免 InnerAudioContext 互相掐断。
const MAX_WEAPP_VOICE_QUEUE = 3;
const WEAPP_VOICE_GAP_MS = 100;
let weappVoiceQueue: string[][] = [];
let weappVoiceActive = false;
let weappVoiceCtx: Taro.InnerAudioContext | null = null;
let weappVoiceSeq = 0;
let weappVoiceTimer: ReturnType<typeof setTimeout> | null = null;

function clearWeappVoiceTimer(): void {
  if (weappVoiceTimer !== null) {
    clearTimeout(weappVoiceTimer);
    weappVoiceTimer = null;
  }
}

export function stopWeappVoiceSequence(): void {
  weappVoiceSeq += 1;
  weappVoiceQueue = [];
  weappVoiceActive = false;
  clearWeappVoiceTimer();
  if (weappVoiceCtx) {
    const ctx = weappVoiceCtx;
    weappVoiceCtx = null;
    try {
      ctx.stop();
      ctx.destroy();
    } catch {
      // ignore
    }
  }
}

function startWeappVoiceSequence(): void {
  const clips = weappVoiceQueue.shift();
  if (!clips || clips.length === 0) {
    weappVoiceActive = false;
    return;
  }
  weappVoiceActive = true;
  weappVoiceSeq += 1;
  const seq = weappVoiceSeq;

  let ctx: Taro.InnerAudioContext;
  try {
    ctx = Taro.createInnerAudioContext();
    ctx.obeyMuteSwitch = true;
  } catch {
    weappVoiceActive = false;
    if (weappVoiceQueue.length > 0) startWeappVoiceSequence();
    return;
  }
  weappVoiceCtx = ctx;
  let idx = 0;
  let finished = false;
  let clipDone = false;

  const handleClipDone = () => {
    if (clipDone || finished || seq !== weappVoiceSeq) return;
    clipDone = true;
    clearWeappVoiceTimer();
    playNextClip();
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    clearWeappVoiceTimer();
    try {
      ctx.offEnded(handleClipDone);
      ctx.offError(handleClipDone);
    } catch {
      // ignore
    }
    if (weappVoiceCtx === ctx) weappVoiceCtx = null;
    try {
      ctx.stop();
      ctx.destroy();
    } catch {
      // ignore
    }
    if (weappVoiceQueue.length === 0) {
      weappVoiceActive = false;
      return;
    }
    // 保留短暂间隔，避免两段人声粘连；期间 weappVoiceActive 仍为 true，新播报继续入队。
    weappVoiceTimer = setTimeout(() => {
      weappVoiceTimer = null;
      if (seq === weappVoiceSeq) startWeappVoiceSequence();
    }, WEAPP_VOICE_GAP_MS);
  };

  const playNextClip = () => {
    if (finished || seq !== weappVoiceSeq) return;
    if (idx >= clips.length) {
      finish();
      return;
    }
    const key = clips[idx++];
    const src = resolveWeappClipSrc(key);
    if (!src) {
      playNextClip();
      return;
    }
    clipDone = false;
    clearWeappVoiceTimer();
    try {
      ctx.src = src;
      ctx.play();
    } catch {
      handleClipDone();
      return;
    }
    // onEnded/onError 在部分基础库会丢失，按片段真实时长兜底推进；
    // 兜底值只用于推进队列，不会提前掐断上一段人声。
    const measured = Number(ctx.duration);
    const fallbackMs =
      measured > 0 && measured < 5
        ? Math.round(measured * 1000) + 90
        : key === 'juesha' || key === 'jiangjun'
        ? 950
        : key.includes('_')
        ? 680
        : 460;
    weappVoiceTimer = setTimeout(handleClipDone, fallbackMs);
  };

  try {
    ctx.onEnded(handleClipDone);
    ctx.onError(handleClipDone);
  } catch {
    // ignore
  }
  playNextClip();
}

export function playWeappClipSequence(clips: string[]): void {
  if (clips.length === 0) return;
  weappVoiceQueue.push(clips);
  if (weappVoiceQueue.length > MAX_WEAPP_VOICE_QUEUE) {
    weappVoiceQueue = weappVoiceQueue.slice(-MAX_WEAPP_VOICE_QUEUE);
  }
  if (weappVoiceActive) return;
  startWeappVoiceSequence();
}
