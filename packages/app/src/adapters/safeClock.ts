/**
 * 跨端单调时钟。
 *
 * 微信小程序 appservice / Worker 里 `performance` 可能完全不存在，
 * 直接调用 `performance.now()` 会抛 ReferenceError（表现为页面卡死）；
 * 也可能存在但读取时抛错。这里统一做探测与回退，避免各组件重复实现。
 */

let cachedNow: (() => number) | null = null;

function resolveNow(): () => number {
  try {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      const probe = performance.now.bind(performance);
      probe();
      return probe;
    }
  } catch {
    // 声明了 performance 但不可用：回退到挂钟
  }
  return Date.now;
}

/**
 * 返回当前时间（毫秒）。首次调用时探测一次并缓存，之后零开销。
 * 注意：回退到 Date.now() 时受系统时间调整影响，仅用于计时/节流，不应作为唯一截止条件。
 */
export function readMonotonicMs(): number {
  if (cachedNow === null) cachedNow = resolveNow();
  try {
    return cachedNow();
  } catch {
    cachedNow = Date.now;
    return Date.now();
  }
}
