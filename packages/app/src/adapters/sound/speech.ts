import { getAudioContext } from './webAudio';
import {
  WEAPP_VOICE_READY_KEYS,
  hasWeappVoicePack,
  playWeappClip,
  playWeappClipSequence,
  stopWeappVoiceSequence,
} from './weappAudio';
import { notationToAudioClips } from './clips';
import { getTouchdownDelayMs } from './moveTempo';
import {
  getVoiceAnnounceMode,
  normalizeXiangqiSpokenNotation,
  resolveMoveVoicePriority,
  VoiceEventPriority,
} from './voiceConfig';

// --- 中文象棋着法语音播报引擎（抗截断、防吞音、防 GC 回收与队列自愈） ---
interface QueuedSpeechItem {
  text: string;
  rate: number;
  pitch: number;
  volume: number;
  allowVoiceFallback: boolean;
}

const MAX_SPEECH_QUEUE_LENGTH = 2;
const CANCEL_SPEAK_DELAY_MS = 60;
const INTER_MOVE_GAP_MS = 45;

let cachedSpeechVoices: SpeechSynthesisVoice[] = [];
let voicesListenerBound = false;
let speechQueue: QueuedSpeechItem[] = [];
let activeUtterance: SpeechSynthesisUtterance | null = null;
const retainedUtterances = new Set<SpeechSynthesisUtterance>();
let speechWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
let speechDispatchTimer: ReturnType<typeof setTimeout> | null = null;
let iosSpeechPrimed = false;
let externalSpeechBusyUntil = 0;
let externalSpeechTimer: ReturnType<typeof setTimeout> | null = null;
const speechIdleWaiters = new Set<() => void>();

export function getSpeechSynthesisSafe(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    return null;
  }
  try {
    return window.speechSynthesis || null;
  } catch {
    return null;
  }
}

function refreshSpeechVoices(): SpeechSynthesisVoice[] {
  const synth = getSpeechSynthesisSafe();
  if (!synth) return [];
  try {
    const list = synth.getVoices();
    if (list && list.length > 0) {
      cachedSpeechVoices = list;
    }
  } catch {
    // ignore
  }
  return cachedSpeechVoices;
}

export function ensureVoicesListenerBound() {
  const synth = getSpeechSynthesisSafe();
  if (!synth || voicesListenerBound) return;
  voicesListenerBound = true;
  refreshSpeechVoices();
  try {
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', () => {
        refreshSpeechVoices();
      });
    } else if ('onvoiceschanged' in synth) {
      const prev = synth.onvoiceschanged;
      synth.onvoiceschanged = (ev) => {
        refreshSpeechVoices();
        if (typeof prev === 'function') prev.call(synth, ev);
      };
    }
  } catch {
    // ignore
  }
}

function isZhCnLang(lang: string): boolean {
  const norm = lang.toLowerCase().replace(/_/g, '-');
  return norm === 'zh-cn' || norm === 'zh-hans' || norm === 'zh-hans-cn' || norm === 'cmn-hans-cn';
}

function isAnyChineseVoice(v: SpeechSynthesisVoice): boolean {
  const norm = (v.lang || '').toLowerCase().replace(/_/g, '-');
  if (norm.startsWith('zh') || norm.startsWith('cmn')) return true;
  return /chinese|mandarin|中文|普通话|國語|国语/i.test(v.name || '');
}

function scoreMandarinVoice(v: SpeechSynthesisVoice): number {
  const norm = (v.lang || '').toLowerCase().replace(/_/g, '-');
  const name = (v.name || '').toLowerCase();
  let score = 0;

  if (isZhCnLang(norm)) {
    score += 100;
  } else if (norm === 'zh' || norm.startsWith('zh-sg') || norm.startsWith('cmn')) {
    score += 75;
  } else if (norm.startsWith('zh-tw')) {
    score += 60;
  } else if (norm.startsWith('zh-hk') || norm.startsWith('zh-yue')) {
    score += 35;
  } else if (isAnyChineseVoice(v)) {
    score += 30;
  } else {
    return -1;
  }

  // 优先本地离线语音，避免云端语音在弱网/iframe 下静默卡死
  if (v.localService) {
    score += 40;
  }
  if (v.default) {
    score += 8;
  }
  if (/tingting|ting-ting|xiaoxiao|yunxi|yunyang|huihui|yaoyao|kangkang|yunjian|sinji|meijia|普通话|mandarin/i.test(name)) {
    score += 15;
  }
  // 排除明显偏趣味/非标准人声
  if (/whisper|novelty|bells|zarvox|trinoids/i.test(name)) {
    score -= 50;
  }
  return score;
}

function selectPreferredMandarinVoice(): SpeechSynthesisVoice | null {
  ensureVoicesListenerBound();
  const voices = refreshSpeechVoices();
  if (!voices.length) return null;

  let bestVoice: SpeechSynthesisVoice | null = null;
  let bestScore = -1;
  for (const v of voices) {
    const sc = scoreMandarinVoice(v);
    if (sc > bestScore) {
      bestScore = sc;
      bestVoice = v;
    }
  }
  return bestScore >= 0 ? bestVoice : null;
}

function clearSpeechTimers() {
  if (speechWatchdogTimer !== null) {
    clearTimeout(speechWatchdogTimer);
    speechWatchdogTimer = null;
  }
  if (speechDispatchTimer !== null) {
    clearTimeout(speechDispatchTimer);
    speechDispatchTimer = null;
  }
}

function isSpeechCurrentlyBusy(): boolean {
  return (
    pendingVoiceTimer !== null ||
    speechDispatchTimer !== null ||
    activeUtterance !== null ||
    speechQueue.length > 0 ||
    Date.now() < externalSpeechBusyUntil
  );
}

function notifySpeechIdleIfReady() {
  if (isSpeechCurrentlyBusy() || speechIdleWaiters.size === 0) return;
  const waiters = Array.from(speechIdleWaiters);
  speechIdleWaiters.clear();
  for (const resolve of waiters) {
    resolve();
  }
}

function clearExternalSpeechBusy() {
  if (externalSpeechTimer !== null) {
    clearTimeout(externalSpeechTimer);
    externalSpeechTimer = null;
  }
  externalSpeechBusyUntil = 0;
  notifySpeechIdleIfReady();
}

function markExternalSpeechBusy(durationMs: number) {
  const safeMs = Math.max(0, Math.round(durationMs));
  externalSpeechBusyUntil = Math.max(externalSpeechBusyUntil, Date.now() + safeMs);
  if (externalSpeechTimer !== null) {
    clearTimeout(externalSpeechTimer);
  }
  externalSpeechTimer = setTimeout(() => {
    clearExternalSpeechBusy();
  }, safeMs);
}

export function waitForSpeechIdle(maxWaitMs = 1800): Promise<void> {
  if (process.env.TARO_ENV === 'weapp' || !isSpeechCurrentlyBusy()) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const done = () => {
      if (settled) return;
      settled = true;
      speechIdleWaiters.delete(done);
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      resolve();
    };
    speechIdleWaiters.add(done);
    timer = setTimeout(done, Math.max(100, maxWaitMs));
  });
}

function finishActiveUtterance(utter: SpeechSynthesisUtterance, shouldContinueQueue: boolean) {
  if (activeUtterance !== utter) {
    retainedUtterances.delete(utter);
    return;
  }
  if (speechWatchdogTimer !== null) {
    clearTimeout(speechWatchdogTimer);
    speechWatchdogTimer = null;
  }
  activeUtterance = null;
  retainedUtterances.delete(utter);
  if (shouldContinueQueue && speechQueue.length > 0) {
    speechDispatchTimer = setTimeout(() => {
      speechDispatchTimer = null;
      dispatchNextSpeech();
    }, INTER_MOVE_GAP_MS);
  } else {
    notifySpeechIdleIfReady();
  }
}

function dispatchNextSpeech() {
  const synth = getSpeechSynthesisSafe();
  if (!synth) {
    speechQueue = [];
    return;
  }
  if (activeUtterance || speechQueue.length === 0) return;

  // 若浏览器残留挂起的 speaking 状态但内部并无活跃任务，先复位并延迟 60ms 防止 Chromium 吞音
  if (synth.speaking || synth.pending) {
    try {
      synth.cancel();
    } catch {
      // ignore
    }
    if (speechDispatchTimer !== null) clearTimeout(speechDispatchTimer);
    speechDispatchTimer = setTimeout(() => {
      speechDispatchTimer = null;
      dispatchNextSpeech();
    }, CANCEL_SPEAK_DELAY_MS);
    return;
  }

  const nextItem = speechQueue.shift();
  if (!nextItem) return;

  try {
    if (synth.paused) {
      synth.resume();
    }

    const utter = new SpeechSynthesisUtterance(nextItem.text);
    utter.lang = 'zh-CN';
    utter.rate = nextItem.rate;
    utter.pitch = nextItem.pitch;
    utter.volume = nextItem.volume;

    const chosenVoice = nextItem.allowVoiceFallback ? selectPreferredMandarinVoice() : null;
    if (chosenVoice) {
      utter.voice = chosenVoice;
      utter.lang = chosenVoice.lang || 'zh-CN';
    }

    activeUtterance = utter;
    retainedUtterances.add(utter);

    let hasStarted = false;
    let startProbeTimer: ReturnType<typeof setTimeout> | null = null;
    const clearStartProbe = () => {
      if (startProbeTimer !== null) {
        clearTimeout(startProbeTimer);
        startProbeTimer = null;
      }
    };

    utter.onstart = () => {
      hasStarted = true;
      clearStartProbe();
    };

    // 若选中的是非本地云端语音（如受限网络下的云端 TTS），2 秒内仍未触发 onstart 则自动降级为系统默认本地语音重播
    if (nextItem.allowVoiceFallback && chosenVoice && !chosenVoice.localService) {
      startProbeTimer = setTimeout(() => {
        startProbeTimer = null;
        if (activeUtterance !== utter || hasStarted) return;
        utter.onstart = null;
        utter.onend = null;
        utter.onerror = null;
        speechQueue.unshift({ ...nextItem, allowVoiceFallback: false });
        try {
          synth.cancel();
        } catch {
          // ignore
        }
        finishActiveUtterance(utter, true);
      }, 2000);
    }

    const watchdogMs = Math.max(4500, Math.min(9000, nextItem.text.length * 420 + 2600));
    speechWatchdogTimer = setTimeout(() => {
      clearStartProbe();
      if (activeUtterance !== utter) return;
      utter.onstart = null;
      utter.onend = null;
      utter.onerror = null;
      try {
        synth.cancel();
      } catch {
        // ignore
      }
      finishActiveUtterance(utter, true);
    }, watchdogMs);

    utter.onend = () => {
      clearStartProbe();
      finishActiveUtterance(utter, true);
    };

    utter.onerror = (ev) => {
      clearStartProbe();
      const errCode = (ev as SpeechSynthesisErrorEvent | undefined)?.error;
      // 云端语音偶发网络/合成失败时，自动降级为系统默认中文语音重播一次
      if (
        nextItem.allowVoiceFallback &&
        chosenVoice &&
        !chosenVoice.localService &&
        errCode !== 'interrupted' &&
        errCode !== 'canceled'
      ) {
        speechQueue.unshift({ ...nextItem, allowVoiceFallback: false });
      }
      finishActiveUtterance(utter, errCode !== 'interrupted' && errCode !== 'canceled');
    };

    synth.speak(utter);
    if (synth.paused) {
      synth.resume();
    }
  } catch {
    activeUtterance = null;
    if (speechQueue.length > 0) {
      speechDispatchTimer = setTimeout(() => {
        speechDispatchTimer = null;
        dispatchNextSpeech();
      }, CANCEL_SPEAK_DELAY_MS);
    }
  }
}

if (typeof window !== 'undefined') {
  ensureVoicesListenerBound();
  if (process.env.TARO_ENV !== 'weapp') {
    (window as unknown as { __xiangqiNativeSpeechDone?: () => void }).__xiangqiNativeSpeechDone =
      clearExternalSpeechBusy;
  }
}

export function enqueueSpeech(
  text: string,
  options: { rate?: number; pitch?: number; volume?: number; interrupt?: boolean } = {}
): boolean {
  const cleaned = text.trim();
  if (!cleaned) return false;
  const synth = getSpeechSynthesisSafe();
  if (!synth) return false;

  ensureVoicesListenerBound();

  const item: QueuedSpeechItem = {
    text: cleaned,
    rate: options.rate ?? 1.08,
    pitch: options.pitch ?? 1.02,
    volume: options.volume ?? 0.95,
    allowVoiceFallback: true,
  };

  if (options.interrupt) {
    clearSpeechTimers();
    speechQueue = [item];
    if (activeUtterance) {
      activeUtterance.onend = null;
      activeUtterance.onerror = null;
      retainedUtterances.delete(activeUtterance);
      activeUtterance = null;
    }
    const needsCancel = synth.speaking || synth.pending || synth.paused;
    if (needsCancel) {
      try {
        synth.cancel();
      } catch {
        // ignore
      }
      speechDispatchTimer = setTimeout(() => {
        speechDispatchTimer = null;
        dispatchNextSpeech();
      }, CANCEL_SPEAK_DELAY_MS);
    } else {
      dispatchNextSpeech();
    }
    return true;
  }

  speechQueue.push(item);
  // 限制积压队列长度：保留最近 2 手（刚好容纳“玩家落子 + AI 应手”顺畅连播，快速拉动进度条时自动跳过陈旧播报）
  if (speechQueue.length > MAX_SPEECH_QUEUE_LENGTH) {
    speechQueue = speechQueue.slice(-MAX_SPEECH_QUEUE_LENGTH);
  }

  if (!activeUtterance && speechDispatchTimer === null) {
    dispatchNextSpeech();
  }
  return true;
}

export function stopSpeech() {
  if (process.env.TARO_ENV === 'weapp') {
    if (pendingVoiceTimer !== null) {
      clearTimeout(pendingVoiceTimer);
      pendingVoiceTimer = null;
    }
    stopWeappVoiceSequence();
    return;
  }
  if (pendingVoiceTimer !== null) {
    clearTimeout(pendingVoiceTimer);
    pendingVoiceTimer = null;
    pendingVoicePriority = 1;
  }
  if (externalSpeechTimer !== null) {
    clearTimeout(externalSpeechTimer);
    externalSpeechTimer = null;
  }
  externalSpeechBusyUntil = 0;
  clearSpeechTimers();
  speechQueue = [];
  if (activeUtterance) {
    activeUtterance.onend = null;
    activeUtterance.onerror = null;
    retainedUtterances.delete(activeUtterance);
    activeUtterance = null;
  }
  for (const el of h5VoiceAudioCache.values()) {
    try {
      el.pause();
      el.currentTime = 0;
    } catch {
      // ignore
    }
  }
  stopNativeBridgeSpeech();
  const synth = getSpeechSynthesisSafe();
  if (synth && (synth.speaking || synth.pending || synth.paused)) {
    try {
      synth.cancel();
    } catch {
      // ignore
    }
  }
  notifySpeechIdleIfReady();
}

const H5_VOICE_CLIP_URLS: Record<'jiangjun' | 'juesha' | 'chizi', string> = {
  jiangjun: '/assets/audio/jiangjun.m4a',
  juesha: '/assets/audio/juesha.m4a',
  chizi: '/assets/audio/chizi.m4a',
};
const h5VoiceAudioCache = new Map<'jiangjun' | 'juesha' | 'chizi', HTMLAudioElement>();

function playH5BundledVoiceClip(
  key: 'jiangjun' | 'juesha' | 'chizi',
  onPlayFailed?: () => void
): boolean {
  if (process.env.TARO_ENV === 'weapp' || typeof Audio === 'undefined') return false;
  try {
    let el = h5VoiceAudioCache.get(key);
    if (!el) {
      el = new Audio(H5_VOICE_CLIP_URLS[key]);
      el.preload = 'auto';
      h5VoiceAudioCache.set(key, el);
    }
    el.currentTime = 0;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        onPlayFailed?.();
      });
    }
    return true;
  } catch {
    return false;
  }
}

export function getSpeechSupportStatus(): {
  supported: boolean;
  hasChineseVoice: boolean;
  voiceCount: number;
  voiceName?: string;
} {
  if (process.env.TARO_ENV === 'weapp') {
    const ready = hasWeappVoicePack();
    return {
      supported: ready,
      hasChineseVoice: ready,
      voiceCount: ready ? WEAPP_VOICE_READY_KEYS.length : 0,
      voiceName: ready ? '内置中文语音包' : undefined,
    };
  }
  const hasBundledFallback = typeof Audio !== 'undefined';
  const synth = getSpeechSynthesisSafe();
  if (!synth) {
    return hasBundledFallback
      ? { supported: true, hasChineseVoice: true, voiceCount: 2, voiceName: '内置中文语音包' }
      : { supported: false, hasChineseVoice: false, voiceCount: 0 };
  }
  ensureVoicesListenerBound();
  const voices = refreshSpeechVoices();
  const preferred = selectPreferredMandarinVoice();
  if (!preferred && hasBundledFallback) {
    return {
      supported: true,
      hasChineseVoice: true,
      voiceCount: Math.max(voices.length, 2),
      voiceName: '内置中文语音包',
    };
  }
  return {
    supported: true,
    hasChineseVoice: Boolean(preferred),
    voiceCount: voices.length,
    voiceName: preferred?.name,
  };
}

let wechatAudioUnlockBound = false;

export function unlockAudioContext() {
  if (process.env.TARO_ENV === 'weapp' || typeof window === 'undefined') return;
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  // 同步预热语音合成列表，并在 iOS Safari 首次手势时静默解锁 SpeechSynthesis
  const synth = getSpeechSynthesisSafe();
  if (synth) {
    ensureVoicesListenerBound();
    try {
      if (synth.paused) {
        synth.resume();
      }
      const isIosLike =
        typeof navigator !== 'undefined' &&
        (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
          (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
      if (isIosLike && !iosSpeechPrimed && !synth.speaking && !synth.pending && !activeUtterance) {
        iosSpeechPrimed = true;
        const primer = new SpeechSynthesisUtterance(' ');
        primer.lang = 'zh-CN';
        primer.volume = 0;
        primer.rate = 2;
        synth.speak(primer);
      }
    } catch {
      // ignore
    }
  }

  if (!wechatAudioUnlockBound && typeof document !== 'undefined') {
    wechatAudioUnlockBound = true;
    document.addEventListener(
      'WeixinJSBridgeReady',
      () => {
        const c = getAudioContext();
        if (c && c.state === 'suspended') {
          c.resume().catch(() => {});
        }
        ensureVoicesListenerBound();
      },
      { once: true }
    );
  }
}

let pendingVoiceTimer: ReturnType<typeof setTimeout> | null = null;
let pendingVoicePriority: VoiceEventPriority = 1;

function stopNativeBridgeSpeech(): void {
  if (typeof window === 'undefined') return;
  try {
    const w = window as unknown as {
      __xiangqiAndroidBridge?: { stopSpeak?: () => void };
      __xiangqiOhosBridge?: { stopSpeak?: () => void };
      webkit?: {
        messageHandlers?: {
          xiangqiSpeak?: { postMessage?: (payload: { stop: boolean }) => void };
        };
      };
    };
    if (typeof w.__xiangqiAndroidBridge?.stopSpeak === 'function') {
      w.__xiangqiAndroidBridge.stopSpeak();
      return;
    }
    if (typeof w.__xiangqiOhosBridge?.stopSpeak === 'function') {
      w.__xiangqiOhosBridge.stopSpeak();
      return;
    }
    if (typeof w.webkit?.messageHandlers?.xiangqiSpeak?.postMessage === 'function') {
      w.webkit.messageHandlers.xiangqiSpeak.postMessage({ stop: true });
    }
  } catch {
    // ignore native bridge stop errors
  }
}

function speakViaNativeBridge(text: string, interrupt: boolean): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const w = window as unknown as {
      __xiangqiAndroidBridge?: { speakText?: (t: string, interrupt: boolean) => void };
      __xiangqiOhosBridge?: { speakText?: (t: string, interrupt: boolean) => void };
      webkit?: {
        messageHandlers?: {
          xiangqiSpeak?: { postMessage?: (payload: { text: string; interrupt: boolean }) => void };
        };
      };
    };
    if (typeof w.__xiangqiAndroidBridge?.speakText === 'function') {
      w.__xiangqiAndroidBridge.speakText(text, interrupt);
      return true;
    }
    if (typeof w.__xiangqiOhosBridge?.speakText === 'function') {
      w.__xiangqiOhosBridge.speakText(text, interrupt);
      return true;
    }
    if (typeof w.webkit?.messageHandlers?.xiangqiSpeak?.postMessage === 'function') {
      w.webkit.messageHandlers.xiangqiSpeak.postMessage({ text, interrupt });
      return true;
    }
  } catch {
    // ignore native bridge errors and fallback to web speech
  }
  return false;
}

export function speakXiangqiMove(
  notation: string,
  options: {
    isCapture?: boolean;
    isCheck?: boolean;
    isMate?: boolean;
    enabled?: boolean;
    interrupt?: boolean;
  } = {}
) {
  if (options.enabled === false) return;

  if (process.env.TARO_ENV === 'weapp') {
    const clips = notationToAudioClips(notation, options);
    if (clips.length === 0) return;
    if (pendingVoiceTimer !== null) {
      clearTimeout(pendingVoiceTimer);
      pendingVoiceTimer = null;
    }
    const weappVoiceDelayMs = Math.min(200, Math.max(0, getTouchdownDelayMs() - 20));
    if (weappVoiceDelayMs <= 0 || typeof setTimeout === 'undefined') {
      playWeappClipSequence(clips);
      return;
    }
    pendingVoiceTimer = setTimeout(() => {
      pendingVoiceTimer = null;
      playWeappClipSequence(clips);
    }, weappVoiceDelayMs);
    return;
  }

  const mode = getVoiceAnnounceMode();
  if (mode === 'off') return;

  const priority = resolveMoveVoicePriority(options);
  const isEvent = Boolean(options.isMate || options.isCheck || options.isCapture);
  if (mode === 'events' && !isEvent) return;

  // 若已有更高优先级的待播报事件，低优先级普通走子不抢占
  if (pendingVoiceTimer !== null && priority < pendingVoicePriority) {
    return;
  }
  if (pendingVoiceTimer !== null) {
    clearTimeout(pendingVoiceTimer);
    pendingVoiceTimer = null;
  }
  pendingVoicePriority = priority;

  // 紧贴落木帧触发播报（去除额外 +75ms 滞后并设置上限），避免 H5 引擎启动耗时导致语音拖到对手落子后才响
  const baseTouchdown = getTouchdownDelayMs();
  const voiceDelayMs = isEvent
    ? Math.min(180, Math.max(0, baseTouchdown - 20))
    : Math.min(200, Math.max(0, baseTouchdown));
  const shouldInterrupt = Boolean(options.interrupt || priority >= 3 || priority === 1);

  const dispatch = () => {
    pendingVoiceTimer = null;
    pendingVoicePriority = 1;

    // 1. 组装口语化文本（修正多音字「車 -> 居」），供原生/Web TTS 播报或离线短音频播放失败时无缝回退
    const spokenNotation = normalizeXiangqiSpokenNotation(notation);
    let spoken = '';
    if (options.isMate) {
      spoken = '绝杀！';
    } else if (options.isCheck) {
      spoken = '将军！';
    } else if (options.isCapture) {
      spoken = mode === 'full' && spokenNotation ? `${spokenNotation}，吃！` : '吃！';
    } else if (mode === 'full' && spokenNotation) {
      spoken = spokenNotation;
    }

    const dispatchTtsFallback = () => {
      if (!spoken) {
        notifySpeechIdleIfReady();
        return;
      }
      if (speakViaNativeBridge(spoken, shouldInterrupt)) {
        markExternalSpeechBusy(Math.min(2000, Math.max(700, spoken.length * 260 + 280)));
        return;
      }
      const queued = enqueueSpeech(spoken, {
        rate: priority >= 3 ? 1.08 : 1.04,
        pitch: priority >= 3 ? 1.02 : 1.0,
        volume: 0.95,
        interrupt: shouldInterrupt,
      });
      if (!queued) {
        notifySpeechIdleIfReady();
      }
    };

    // 2. 绝杀 / 将军 / 事件模式吃子优先尝试离线精品短音频（零延迟、音色统一）；若 WebKit 策略或音频中断拒绝播放则自动回退 TTS
    if (options.isMate || options.isCheck || (options.isCapture && mode !== 'full')) {
      const clipKey: 'jiangjun' | 'juesha' | 'chizi' = options.isMate
        ? 'juesha'
        : options.isCheck
        ? 'jiangjun'
        : 'chizi';
      let fellBack = false;
      const onClipFail = () => {
        if (fellBack) return;
        fellBack = true;
        clearExternalSpeechBusy();
        dispatchTtsFallback();
      };
      if (playH5BundledVoiceClip(clipKey, onClipFail)) {
        markExternalSpeechBusy(clipKey === 'chizi' ? 520 : 920);
        return;
      }
    }

    // 3. 优先原生 TTS 桥接（Android TextToSpeech / 鸿蒙 / iOS AVSpeechSynthesizer），否则回退 Web speechSynthesis
    dispatchTtsFallback();
  };

  if (typeof setTimeout === 'undefined' || voiceDelayMs <= 0) {
    dispatch();
    return;
  }
  pendingVoiceTimer = setTimeout(dispatch, voiceDelayMs);
}

export function speakCustomPhrase(
  phrase: string,
  enabled = true,
  options: { interrupt?: boolean } = {}
) {
  if (!enabled) return;
  // 小程序没有 speechSynthesis；自定义短句（如升段祝贺）用成功提示音兜底，
  // 避免静默失败，同时与着法人声队列互不抢占。
  if (process.env.TARO_ENV === 'weapp') {
    if (options.interrupt) stopWeappVoiceSequence();
    playWeappClip('chime_success');
    return;
  }
  enqueueSpeech(phrase, {
    rate: 1.05,
    pitch: 1.0,
    volume: 0.95,
    interrupt: Boolean(options.interrupt),
  });
}

export function testVoiceAnnouncement(): { ok: boolean; status: ReturnType<typeof getSpeechSupportStatus> } {
  if (process.env.TARO_ENV === 'weapp') {
    const status = getSpeechSupportStatus();
    if (!status.supported) {
      playWeappClip('clack_check');
      return { ok: false, status };
    }
    playWeappClipSequence(['jiangjun', 'juesha']);
    return { ok: true, status };
  }
  unlockAudioContext();
  const status = getSpeechSupportStatus();
  if (!status.supported) {
    return { ok: false, status };
  }
  const synth = getSpeechSynthesisSafe();
  const preferred = synth ? selectPreferredMandarinVoice() : null;
  if (!preferred && playH5BundledVoiceClip('jiangjun')) {
    return { ok: true, status };
  }
  const ok = enqueueSpeech('将军！绝杀！', {
    rate: 1.06,
    pitch: 1.02,
    volume: 1.0,
    interrupt: true,
  });
  return { ok, status };
}
