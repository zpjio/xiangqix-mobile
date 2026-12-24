import React, { useEffect, useRef, useState } from 'react';
import { Award, Check, CheckCircle2, RefreshCw } from 'lucide-react';
import { BottomSheetModal } from './ui/BottomSheetModal';
import type { BillingChannel, BillingOrderDto, BillingSkuDto } from '@xiangqix/core';
import {
  BillingCatalogPlanDto,
  buildBillingQrImageUrl,
  createBillingOrder,
  fetchBillingCatalog,
  fetchBillingOrderStatus,
  markBillingOrderPaid,
} from '@/adapters/backendApi';
import { detectPlatformEnvironment } from '@/adapters/platformBridge';
import { isSafeHttpsUrl } from '@/adapters/safeUrl';
import { copyTextCrossPlatform } from '@/adapters/taroAdapter';

export interface MembershipSheetProps {
  open: boolean;
  currentPlanName?: string;
  onClose: () => void;
  onPaidSuccess: () => void;
}

function formatYuan(cents: number): string {
  const yuan = cents / 100;
  return Number.isInteger(yuan) ? String(yuan) : yuan.toFixed(2);
}

function formatPlanRange(a: number | undefined, b: number | undefined, suffix: string): string | null {
  const nums = [a, b].filter((v): v is number => typeof v === 'number' && v > 0);
  if (nums.length === 0) return null;
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);
  return lo === hi
    ? `${lo.toLocaleString()}${suffix}`
    : `${lo.toLocaleString()}–${hi.toLocaleString()}${suffix}`;
}

function deriveMembershipBenefits(plans: BillingCatalogPlanDto[]): {
  allTierLines: string[];
  yearlyOnlyLine: string | null;
} {
  const member = plans.find((p) => p.code === 'member')?.features;
  const yearly = plans.find((p) => p.code === 'member_yearly')?.features;
  if (!member && !yearly) {
    return {
      allTierLines: ['云端棋谱同步 · 多设备登录 · 整局复盘跨端同步'],
      yearlyOnlyLine: '年卡 / 早鸟终身版专属解锁桌面版进阶能力',
    };
  }

  const baseParts: string[] = [];
  const gamesRange = formatPlanRange(member?.maxGames, yearly?.maxGames, ' 局云同步棋谱');
  if (gamesRange) baseParts.push(gamesRange);
  const devRange = formatPlanRange(member?.maxDevices, yearly?.maxDevices, ' 台设备');
  if (devRange) baseParts.push(devRange);
  if (member?.syncReview || yearly?.syncReview) baseParts.push('整局复盘跨端同步');
  if (member?.cloudBookChannel === 'pro' || yearly?.cloudBookChannel === 'pro') baseParts.push('Pro 云谱库');

  const aiParts: string[] = [];
  const coachRange = formatPlanRange(member?.aiCoachDaily, yearly?.aiCoachDaily, ' 次/日 AI 教练');
  if (coachRange) aiParts.push(coachRange);
  const ocrRange = formatPlanRange(member?.aiOcrDaily, yearly?.aiOcrDaily, ' 次/日 AI 识谱');
  if (ocrRange) aiParts.push(ocrRange);

  const proAllAdvanced: string[] = [];
  const yearlyExclusive: string[] = [];
  if (member?.linkAutoPlay && yearly?.linkAutoPlay) {
    proAllAdvanced.push('桌面连线自动走棋');
  } else if (yearly?.linkAutoPlay) {
    yearlyExclusive.push('桌面连线自动走棋');
  }
  if (member?.liveBroadcast && yearly?.liveBroadcast) {
    proAllAdvanced.push('数字人直播讲棋');
  } else if (yearly?.liveBroadcast) {
    yearlyExclusive.push('数字人直播讲棋');
  }

  const allTierLines: string[] = [];
  if (baseParts.length > 0) allTierLines.push(baseParts.join(' · '));
  if (aiParts.length > 0) allTierLines.push(aiParts.join(' · '));
  if (proAllAdvanced.length > 0) allTierLines.push(`Pro 全档位包含：${proAllAdvanced.join('、')}`);

  return {
    allTierLines: allTierLines.length > 0 ? allTierLines : ['双端云同步与进阶棋力分析'],
    yearlyOnlyLine:
      yearlyExclusive.length > 0
        ? `年卡 / 早鸟终身版专属：${yearlyExclusive.join('、')}`
        : null,
  };
}

/**
 * H5-only self-service QR membership upgrade / renewal sheet (DoloPay).
 * Strictly excluded from WeChat Mini Program (`weapp`) builds for personal-entity compliance.
 */
export const MembershipSheet: React.FC<MembershipSheetProps> = ({
  open,
  currentPlanName,
  onClose,
  onPaidSuccess,
}) => {
  if (
    process.env.TARO_ENV === 'weapp' ||
    !open ||
    detectPlatformEnvironment().isNativeApp
  ) {
    return null;
  }

  return (
    <MembershipSheetBody
      currentPlanName={currentPlanName}
      onClose={onClose}
      onPaidSuccess={onPaidSuccess}
    />
  );
};

const MembershipSheetBody: React.FC<{
  currentPlanName?: string;
  onClose: () => void;
  onPaidSuccess: () => void;
}> = ({ currentPlanName, onClose, onPaidSuccess }) => {
  const [skus, setSkus] = useState<BillingSkuDto[]>([]);
  const [plans, setPlans] = useState<BillingCatalogPlanDto[]>([]);
  const [loadingSkus, setLoadingSkus] = useState(true);
  const [selectedSku, setSelectedSku] = useState('pro_yearly');
  const [channel, setChannel] = useState<BillingChannel>('alipay');
  const [creating, setCreating] = useState(false);
  const [order, setOrder] = useState<BillingOrderDto | null>(null);
  const [copied, setCopied] = useState(false);
  const [markingPaid, setMarkingPaid] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoadingSkus(true);
    setError(null);
    fetchBillingCatalog()
      .then((res) => {
        if (!alive) return;
        setSkus(res.skus);
        setPlans(res.plans ?? []);
        const rec = res.skus.find((s) => s.recommended) ?? res.skus[0];
        if (rec) setSelectedSku(rec.code);
      })
      .catch((err) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : '加载会员方案失败');
      })
      .finally(() => {
        if (alive) setLoadingSkus(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((v) => Math.max(0, v - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const orderId = order?.orderId;
  const orderStatus = order?.status;
  useEffect(() => {
    if (!orderId) return;
    if (orderStatus !== 'pending' && orderStatus !== 'awaiting_approval') return;
    let alive = true;
    let inFlight = false;
    let paidNotified = false;
    const timer = setInterval(async () => {
      if (!alive || inFlight || paidNotified) return;
      inFlight = true;
      try {
        const next = await fetchBillingOrderStatus(orderId);
        if (!alive) return;
        setOrder(next);
        if (next.status === 'paid' && !paidNotified) {
          paidNotified = true;
          onPaidSuccess();
        }
      } catch {
        // Keep polling across transient hiccups.
      } finally {
        inFlight = false;
      }
    }, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [orderId, orderStatus, onPaidSuccess]);

  const handleCreate = async () => {
    if (!selectedSku || creating) return;
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const returnUrl = typeof window !== 'undefined' ? window.location.href : undefined;
      const created = await createBillingOrder(selectedSku, channel, returnUrl);
      setOrder(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建订单失败');
    } finally {
      setCreating(false);
    }
  };

  const handleCopyRemark = async () => {
    if (!order?.remarkCode) return;
    const ok = await copyTextCrossPlatform(order.remarkCode);
    if (ok) {
      setCopied(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => {
        setCopied(false);
        copiedTimerRef.current = null;
      }, 2000);
    } else {
      setNotice(`请手动复制付款口令：${order.remarkCode}`);
    }
  };

  const handleMarkPaid = async () => {
    if (!order || markingPaid || cooldown > 0) return;
    setMarkingPaid(true);
    setError(null);
    try {
      const res = await markBillingOrderPaid(order.orderId);
      setNotice(res.message);
      setCooldown(60);
      setOrder((prev) => (prev ? { ...prev, status: res.status } : prev));
      if (res.status === 'paid') {
        onPaidSuccess();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送核销提醒失败');
    } finally {
      setMarkingPaid(false);
    }
  };

  return (
    <BottomSheetModal
      open
      onClose={onClose}
      title="升级 / 续费象棋X Pro"
      titleIcon={<Award className="w-4 h-4" style={{ color: 'var(--xq-accent-gold)' }} />}
      closeLabel="关闭会员升级窗口"
      maxWidthClass="sm:max-w-md"
    >
      <div className="flex flex-col gap-3.5">

        {error && (
          <div className="p-2.5 rounded-lg text-xs border border-[var(--xq-crimson-border)] bg-[var(--xq-crimson-soft-bg)] text-[var(--xq-accent-crimson)]">
            {error}
          </div>
        )}

        {order?.status === 'paid' ? (
          <div className="py-6 text-center flex flex-col items-center gap-2.5">
            <CheckCircle2 className="w-10 h-10 mx-auto text-[var(--xq-accent-jade)]" />
            <div className="text-sm font-semibold xq-text-primary">象棋X Pro 已生效</div>
            <div className="text-xs xq-text-secondary">
              已开通「{order.skuName}」，桌面端与移动端权益已同步。
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer"
            >
              完成
            </button>
          </div>
        ) : order?.status === 'expired' || order?.status === 'rejected' ? (
          <div className="py-5 text-center flex flex-col items-center gap-2.5">
            <div className="text-sm font-semibold xq-text-primary">
              {order.status === 'rejected' ? '订单核销未通过（已驳回）' : '订单已超时关闭'}
            </div>
            <div className="text-xs xq-text-secondary">
              {order.status === 'rejected'
                ? '如已完成转账，请核对 6 位口令联系客服，或重新发起订单。'
                : '收款单已超时，请重新生成收款码与新的 6 位口令。'}
            </div>
            <button
              type="button"
              onClick={() => {
                setOrder(null);
                setNotice(null);
                setError(null);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer"
            >
              重新下单
            </button>
          </div>
        ) : order ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold xq-text-primary">
                {order.skuName} · ¥{order.amountYuan}
              </span>
              <button
                type="button"
                onClick={() => {
                  setOrder(null);
                  setNotice(null);
                  setError(null);
                }}
                className="min-h-[44px] px-2 text-xs xq-text-muted underline cursor-pointer"
              >
                更换套餐
              </button>
            </div>

            <div className="flex flex-col items-center p-3 rounded-xl bg-white">
              <img
                src={buildBillingQrImageUrl(order.channel)}
                alt={order.channel === 'alipay' ? '支付宝收款码' : '微信收款码'}
                className="w-44 h-44 object-contain"
              />
              <div className="mt-1.5 text-xs xq-text-muted text-center">
                长按保存二维码，打开{order.channel === 'alipay' ? '支付宝' : '微信'}扫一扫付款 ¥
                {order.amountYuan}
              </div>
            </div>

            <div className="p-2.5 rounded-xl border xq-border xq-elevated flex items-center justify-between gap-2">
              <div>
                <div className="text-xs xq-text-muted">转账请备注 6 位口令</div>
                <div className="font-mono text-lg font-bold tracking-widest text-[var(--xq-accent-gold)]">
                  {order.remarkCode || '------'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyRemark()}
                className="min-h-[44px] px-3 py-1.5 rounded-lg xq-btn-secondary text-xs flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[var(--xq-accent-jade)]" /> : null}
                <span>{copied ? '已复制' : '复制口令'}</span>
              </button>
            </div>

            <button
              type="button"
              disabled={markingPaid || cooldown > 0}
              onClick={() => void handleMarkPaid()}
              className="w-full min-h-[44px] rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {markingPaid
                ? '正在通知核销…'
                : cooldown > 0
                  ? `已通知核销，等待确认中（${cooldown}s）`
                  : '我已支付，通知站长核销'}
            </button>

            {notice && <div className="text-xs text-[var(--xq-accent-jade)]">{notice}</div>}

            {isSafeHttpsUrl(order.cashierUrl) && (
              <a
                href={order.cashierUrl ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="block text-center text-xs xq-text-muted underline"
              >
                二维码加载异常？打开独立收银台页面
              </a>
            )}
          </div>
        ) : (
          <>
            {(() => {
              const summary = deriveMembershipBenefits(plans);
              return (
                <div className="p-2.5 rounded-xl border xq-border xq-elevated text-xs xq-text-secondary flex flex-col gap-1">
                  <div className="font-semibold xq-text-primary">
                    双端通用权益（当前：{currentPlanName || '免费账号'}）
                  </div>
                  {summary.allTierLines.map((line) => (
                    <div key={line}>• {line}</div>
                  ))}
                  {summary.yearlyOnlyLine && (
                    <div className="text-[var(--xq-accent-gold)]">• {summary.yearlyOnlyLine}</div>
                  )}
                </div>
              );
            })()}

            {loadingSkus ? (
              <div className="py-6 text-center text-xs xq-text-muted flex items-center justify-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>加载套餐中…</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {skus.map((sku) => {
                  const active = selectedSku === sku.code;
                  return (
                    <button
                      key={sku.code}
                      type="button"
                      onClick={() => setSelectedSku(sku.code)}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                        active
                          ? 'border-[var(--xq-accent-gold)] bg-[var(--xq-accent-gold)]/10'
                          : 'xq-border xq-elevated'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold xq-text-primary">{sku.name}</span>
                        {sku.badge && (
                          <span className="text-xs px-1 py-0.5 rounded bg-[var(--xq-accent-gold)]/20 text-[var(--xq-accent-gold)] whitespace-nowrap">
                            {sku.badge}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-baseline gap-1">
                        <span className="text-base font-bold text-[var(--xq-accent-gold)]">
                          ¥{formatYuan(sku.priceCents)}
                        </span>
                        {sku.originalPriceCents && sku.originalPriceCents > sku.priceCents && (
                          <span className="text-xs line-through xq-text-muted">
                            ¥{formatYuan(sku.originalPriceCents)}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-xs xq-text-muted leading-snug">
                        {sku.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-2 text-xs">
              <span className="xq-text-muted">支付方式：</span>
              <button
                type="button"
                onClick={() => setChannel('alipay')}
                className={`min-h-[44px] px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                  channel === 'alipay'
                    ? 'border-[var(--xq-accent-gold)] xq-text-primary font-semibold'
                    : 'xq-border xq-text-secondary'
                }`}
              >
                支付宝
              </button>
              <button
                type="button"
                onClick={() => setChannel('wechat')}
                className={`min-h-[44px] px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                  channel === 'wechat'
                    ? 'border-[var(--xq-accent-gold)] xq-text-primary font-semibold'
                    : 'xq-border xq-text-secondary'
                }`}
              >
                微信支付
              </button>
            </div>

            <button
              type="button"
              disabled={loadingSkus || creating || !selectedSku}
              onClick={() => void handleCreate()}
              className="w-full min-h-[44px] rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {creating ? '正在生成收款码…' : '立即扫码开通 / 续费'}
            </button>
          </>
        )}
      </div>
    </BottomSheetModal>
  );
};
