import { fetchShareSnapshot } from '@/adapters/backendApi';
import { trackShareInbound } from '@/adapters/shareAnalytics';
import {
  capturePendingReferralCode,
  handleIncomingDuelUrl,
  handleOpenChallengeShortcut,
  openIncomingAssessmentInvite,
  openIncomingMbtiModal,
} from '@/store/appStore';
import { setMineTabActive } from '@/store/navUiStore';

let lastIncomingQuerySignature = '';
let lastIncomingQueryAt = 0;

function safeDecodeQueryValue(raw: string | undefined): string {
  if (!raw) return '';
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

/**
 * 统一解析微信小程序冷启动（useLaunch / pages/index useLoad）与热启动（Taro.onAppShow）入参，
 * 支持 scene=s_<code>（所有海报带参太阳码）、mbti、assess_elo、xqx/share/q 及 ref 邀请码，
 * 并内置 2.5s 同签名防重，避免冷启阶段 useLaunch 与首页 useLoad 重复触发。
 */
export function handleIncomingWeappQuery(
  rawQuery?: Record<string, string | undefined> | null,
  launchScene?: number
): void {
  const q = rawQuery || {};
  const ref = safeDecodeQueryValue(q.ref);
  const mbtiCode = safeDecodeQueryValue(q.mbti);
  const assessEloRaw = safeDecodeQueryValue(q.assess_elo || q.assess);
  const assessRank = safeDecodeQueryValue(q.assess_rank) || undefined;
  const directToken = safeDecodeQueryValue(q.xqx || q.share || q.q);
  const rawScene = safeDecodeQueryValue(q.scene);
  const shortcutRaw = safeDecodeQueryValue(q.shortcut);
  const shortcut =
    shortcutRaw === 'mistakes' ||
    shortcutRaw === 'daily' ||
    shortcutRaw === 'path' ||
    shortcutRaw === 'repertoire'
      ? shortcutRaw
      : '';

  const signature = [mbtiCode, assessEloRaw, assessRank || '', directToken, rawScene, shortcut].join('|');
  const hasActionableTarget = Boolean(mbtiCode || assessEloRaw || directToken || rawScene || shortcut);

  if (ref) {
    capturePendingReferralCode(ref);
  }
  trackShareInbound(q, launchScene);

  if (!hasActionableTarget) return;
  setMineTabActive(false);

  const now = Date.now();
  if (signature === lastIncomingQuerySignature && now - lastIncomingQueryAt < 2500) {
    return;
  }
  lastIncomingQuerySignature = signature;
  lastIncomingQueryAt = now;

  if (mbtiCode) {
    openIncomingMbtiModal(mbtiCode);
    return;
  }
  if (assessEloRaw) {
    const parsedElo = Number(assessEloRaw);
    if (Number.isFinite(parsedElo) && parsedElo >= 800 && parsedElo <= 2600) {
      openIncomingAssessmentInvite(parsedElo, assessRank);
      return;
    }
  }
  if (directToken) {
    handleIncomingDuelUrl(directToken);
    return;
  }
  if (rawScene.startsWith('s_') && rawScene.length > 2) {
    void fetchShareSnapshot(rawScene.slice(2)).then((resolvedToken) => {
      if (resolvedToken) {
        handleIncomingDuelUrl(resolvedToken);
      }
    });
    return;
  }
  if (shortcut) {
    handleOpenChallengeShortcut(shortcut);
  }
}
