export type VoiceAnnounceMode = 'off' | 'events' | 'full';

export type VoiceEventPriority = 1 | 2 | 3 | 4;

const VOICE_MODE_STORAGE_KEY = 'xq_voice_mode';

/**
 * App 端离线精品短音频包词条规范（约 1-2 MB，仅 App/H5 加载，小程序保持轻分包不引入）：
 * 将录制或生成的 MP3 放入 packages/app/public/audio/voice/<key>.mp3 即可自动接管。
 */
export const APP_VOICE_PACK_MANIFEST = {
  baseUrl: '/audio/voice',
  events: [
    'jiangjun',    // 将军
    'juesha',      // 绝杀
    'juesha_wujie',// 绝杀无解
    'chizi',       // 吃
    'changjiang',  // 长将
    'heqi',        // 和棋
    'huiqi',       // 悔棋
    'renshu',      // 认输
    'kaiju',       // 对局开始
  ],
  pieces: ['ju', 'ma', 'xiang', 'shi', 'shuai', 'jiang', 'pao', 'bing', 'zu'],
  actions: ['jin', 'tui', 'ping'],
  positions: ['qian', 'zhong', 'hou'],
  digits: ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
} as const;

export function getVoiceAnnounceMode(): VoiceAnnounceMode {
  if (typeof window === 'undefined') return 'events';
  try {
    const raw = window.localStorage.getItem(VOICE_MODE_STORAGE_KEY);
    if (raw === 'off' || raw === 'events' || raw === 'full') return raw;
  } catch {
    // ignore storage errors
  }
  return 'events';
}

export function setVoiceAnnounceMode(mode: VoiceAnnounceMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VOICE_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

/** 修正中文象棋多音字，避免系统 TTS 将「車/车」误读为 chē */
export function normalizeXiangqiSpokenNotation(notation: string): string {
  return (notation || '')
    .trim()
    .replace(/[车車俥]/g, '居')
    .replace(/[馬傌]/g, '马')
    .replace(/砲/g, '炮')
    .replace(/將/g, '将')
    .replace(/帥/g, '帅')
    .replace(/仕/g, '士')
    .replace(/相/g, '象')
    .replace(/\s+/g, '');
}

export function resolveMoveVoicePriority(opts: {
  isCapture?: boolean;
  isCheck?: boolean;
  isMate?: boolean;
}): VoiceEventPriority {
  if (opts.isMate) return 4;
  if (opts.isCheck) return 3;
  if (opts.isCapture) return 2;
  return 1;
}
