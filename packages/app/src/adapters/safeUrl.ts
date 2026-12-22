/**
 * 前端外链纵深校验工具：严格拦截 javascript:/data:/vbscript: 及非白名单协议跳转。
 * 采用纯正则解析协议与主机名，避免微信小程序基础库缺失全局 `URL` 构造函数导致合法链接被误拦。
 */

const TRUSTED_ACTION_HOST_SUFFIXES = ['xiangqix.com', 'app.xiangqix.com'];
const HTTPS_URL_RE = /^https:\/\/([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)(?::\d{1,5})?(?:[/?#]|$)/i;

function extractSafeHttpsHostname(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001f\u007f\s\\]/.test(trimmed)) return null;
  const match = HTTPS_URL_RE.exec(trimmed);
  if (!match) return null;
  const authorityEnd = trimmed.search(/[/?#]/g);
  const authorityPart = authorityEnd > 8 ? trimmed.slice(8, authorityEnd) : trimmed.slice(8);
  if (authorityPart.includes('@')) return null;
  return match[1].toLowerCase();
}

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
  const hostname = extractSafeHttpsHostname(raw);
  if (!hostname) return false;
  return isTrustedXiangqiHost(hostname);
}

/**
 * 校验支付收银台等外部 HTTPS 链接：仅放行 https:// 协议，拒绝 javascript:/data:/http: 等不安全协议。
 */
export function isSafeHttpsUrl(raw?: string | null): boolean {
  return Boolean(extractSafeHttpsHostname(raw));
}
