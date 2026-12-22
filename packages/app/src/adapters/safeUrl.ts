/**
 * 前端外链纵深校验工具：严格拦截 javascript:/data:/vbscript: 及非白名单协议跳转。
 */

const TRUSTED_ACTION_HOST_SUFFIXES = ['xiangqix.com', 'app.xiangqix.com'];

function isTrustedXiangqiHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return TRUSTED_ACTION_HOST_SUFFIXES.some(
    (suffix) => lower === suffix || lower.endsWith(`.${suffix}`)
  );
}

/**
 * 校验站内信等外部跳转链接：仅放行 https:// 受信任象棋X 域名，防止恶意协议或钓鱼域重定向。
 */
export function isSafeTrustedExternalUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || /^[\u0000-\u001f]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    return isTrustedXiangqiHost(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * 校验支付收银台等外部 HTTPS 链接：仅放行 https:// 协议，拒绝 javascript:/data:/http: 等不安全协议。
 */
export function isSafeHttpsUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || /^[\u0000-\u001f]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}
