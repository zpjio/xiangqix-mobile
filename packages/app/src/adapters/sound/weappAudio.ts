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
  chizi: '/assets/audio/chizi.m4a',
};

const WEAPP_AUDIO_BASE = (process.env.TARO_APP_AUDIO_BASE_URL || '').replace(/\/+$/, '');
// 语音就绪要求将军/绝杀/吃子三段事件提示音（完整着法字音包已从包内移除）。
export const WEAPP_VOICE_READY_KEYS = ['jiangjun', 'juesha', 'chizi'] as const;
const WEAPP_PRELOAD_SFX_KEYS = ['clack_normal', 'clack_capture', 'clack_check', 'clack_invalid'] as const;

// 微信小程序原生 InnerAudioContext 坑点：
// 1. 同一实例同步连续调用 stop() + seek(0) + play() 会触发原生异步竞态，
//    iOS/Android 端易静默丢弃或截断前 40-80ms（clack_normal.wav 全长仅 90ms，能量集中在首 30ms，直接吞音）；
// 2. 播放结束后若不复位，部分基础库二次 play() 无声；应在 onEnded 后异步 stop() 归零，而非播放前同步 stop+seek；
// 3. 高频普通走子（我方落子 + AI 应手 / 连续点谱）使用双槽乒乓池轮播，避免同一实例尚未播完即被抢占。
interface WeappClipSlot {
  ctx: Taro.InnerAudioContext;
  src: string;
  playing: boolean;
  resetTimer: ReturnType<typeof setTimeout> | null;
}

interface WeappClipPool {
  slots: WeappClipSlot[];
  cursor: number;
}

const WEAPP_SFX_FALLBACK_RESET_MS = 520;
const weappClipPoolMap = new Map<string, WeappClipPool>();
let weappSfxPreloaded = false;

function resolveWeappClipSrc(clipKey: string): string {
  return LOCAL_WEAPP_SFX[clipKey] || (WEAPP_AUDIO_BASE ? `${WEAPP_AUDIO_BASE}/${clipKey}.mp3` : '');
}

function getPoolSizeForClip(clipKey: string): number {
  return clipKey === 'clack_normal' || clipKey === 'clack_capture' ? 2 : 1;
}

// 语音包是否完整只取决于打包进包内的资源表，模块加载时算一次即可，
// 避免设置页每次渲染都遍历整表做字符串拼接。
const WEAPP_VOICE_PACK_READY = WEAPP_VOICE_READY_KEYS.every((key) => Boolean(resolveWeappClipSrc(key)));

export function hasWeappVoicePack(): boolean {
  return WEAPP_VOICE_PACK_READY;
}

function clearSlotResetTimer(slot: WeappClipSlot): void {
  if (slot.resetTimer !== null) {
    clearTimeout(slot.resetTimer);
    slot.resetTimer = null;
  }
}

function evictClipSlot(clipKey: string, slot: WeappClipSlot): void {
  clearSlotResetTimer(slot);
  slot.playing = false;
  const pool = weappClipPoolMap.get(clipKey);
  if (pool) {
    const idx = pool.slots.indexOf(slot);
    if (idx !== -1) pool.slots.splice(idx, 1);
    if (pool.slots.length === 0) weappClipPoolMap.delete(clipKey);
  }
  try {
    slot.ctx.destroy();
  } catch {
    // ignore
  }
}

function createClipSlot(clipKey: string, src: string): WeappClipSlot | null {
  try {
    const ctx = Taro.createInnerAudioContext();
    ctx.obeyMuteSwitch = true;
    ctx.src = src;
    const slot: WeappClipSlot = {
      ctx,
      src,
      playing: false,
      resetTimer: null,
    };

    const handleEnded = () => {
      clearSlotResetTimer(slot);
      slot.playing = false;
      // 在播完空闲期调用 stop() 归零，供下次直接 play()，避免播放前同步 stop+seek 竞态
      try {
        if (typeof ctx.stop === 'function') ctx.stop();
      } catch {
        // ignore
      }
    };

    const handleStop = () => {
      clearSlotResetTimer(slot);
      slot.playing = false;
    };

    const handleError = () => {
      // 音频会话中断或原生实例失效时自动剔除，下次落子重建健康实例
      evictClipSlot(clipKey, slot);
    };

    try {
      ctx.onEnded(handleEnded);
      if (typeof ctx.onStop === 'function') ctx.onStop(handleStop);
      ctx.onError(handleError);
    } catch {
      // ignore in mocked sandbox
    }
    return slot;
  } catch {
    return null;
  }
}

function getOrCreateClipPool(clipKey: string): WeappClipPool | null {
  const src = resolveWeappClipSrc(clipKey);
  if (!src) return null;
  let pool = weappClipPoolMap.get(clipKey);
  if (!pool) {
    pool = { slots: [], cursor: 0 };
    weappClipPoolMap.set(clipKey, pool);
  }
  const targetSize = getPoolSizeForClip(clipKey);
  while (pool.slots.length < targetSize) {
    const slot = createClipSlot(clipKey, src);
    if (!slot) break;
    pool.slots.push(slot);
  }
  return pool.slots.length > 0 ? pool : null;
}

function playOneShotWeappClip(src: string): void {
  try {
    const ctx = Taro.createInnerAudioContext();
    ctx.obeyMuteSwitch = true;
    ctx.src = src;
    let cleaned = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      try {
        ctx.destroy();
      } catch {
        // ignore
      }
    };
    try {
      ctx.onEnded(cleanup);
      ctx.onError(cleanup);
    } catch {
      // ignore
    }
    timer = setTimeout(cleanup, 650);
    ctx.play();
  } catch {
    // ignore missing audio clip in sandbox
  }
}

/** 进入棋盘页时静默预建高频落子音效实例（普通走子双槽轮播），消除 iOS 首步冷启动延迟与连续落子吞音 */
export function preloadWeappBoardSfx(): void {
  if (weappSfxPreloaded) return;
  if (typeof Taro.createInnerAudioContext !== 'function') return;
  weappSfxPreloaded = true;
  for (const key of WEAPP_PRELOAD_SFX_KEYS) {
    getOrCreateClipPool(key);
  }
}

export function playWeappClip(clipKey: string): void {
  const src = resolveWeappClipSrc(clipKey);
  if (!src) return;
  const pool = getOrCreateClipPool(clipKey);
  if (!pool) return;

  // 轮询选取空闲槽位；所有槽位均在播放（极速连点）时用一次性实例兜底，不掐断且不竞态
  const count = pool.slots.length;
  let chosen: WeappClipSlot | null = null;
  for (let i = 0; i < count; i++) {
    const idx = (pool.cursor + i) % count;
    const candidate = pool.slots[idx];
    if (!candidate.playing) {
      chosen = candidate;
      pool.cursor = (idx + 1) % count;
      break;
    }
  }

  if (!chosen) {
    playOneShotWeappClip(src);
    return;
  }

  chosen.playing = true;
  clearSlotResetTimer(chosen);
  chosen.resetTimer = setTimeout(() => {
    chosen!.resetTimer = null;
    if (!chosen!.playing) return;
    chosen!.playing = false;
    try {
      if (typeof chosen!.ctx.stop === 'function') chosen!.ctx.stop();
    } catch {
      // ignore
    }
  }, WEAPP_SFX_FALLBACK_RESET_MS);

  try {
    chosen.ctx.play();
  } catch {
    evictClipSlot(clipKey, chosen);
  }
}

/** 切后台时立即停止所有活跃短音效并复位槽位，避免残留播音与 iOS 音频通道占用 */
export function pauseAllWeappClips(): void {
  for (const pool of weappClipPoolMap.values()) {
    for (const slot of pool.slots) {
      clearSlotResetTimer(slot);
      if (slot.playing) {
        slot.playing = false;
        try {
          if (typeof slot.ctx.stop === 'function') slot.ctx.stop();
        } catch {
          // ignore
        }
      }
    }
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
let weappAudioInterruptionBound = false;

function bindWeappAudioInterruptionGuard(): void {
  if (weappAudioInterruptionBound || process.env.TARO_ENV !== 'weapp') return;
  const onInterruptBegin = (Taro as unknown as { onAudioInterruptionBegin?: (cb: () => void) => void })
    .onAudioInterruptionBegin;
  if (typeof onInterruptBegin !== 'function') return;
  weappAudioInterruptionBound = true;
  try {
    onInterruptBegin(() => {
      stopWeappVoiceSequence();
    });
  } catch {
    // ignore unsupported base library
  }
}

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
        : key === 'chizi'
        ? 520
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
  bindWeappAudioInterruptionGuard();
  weappVoiceQueue.push(clips);
  if (weappVoiceQueue.length > MAX_WEAPP_VOICE_QUEUE) {
    weappVoiceQueue = weappVoiceQueue.slice(-MAX_WEAPP_VOICE_QUEUE);
  }
  if (weappVoiceActive) return;
  startWeappVoiceSequence();
}
