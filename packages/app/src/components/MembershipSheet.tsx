import React, { useEffect, useState } from 'react';
import { Award, Check, CheckCircle2, RefreshCw, X } from 'lucide-react';
import type { BillingChannel, BillingOrderDto, BillingSkuDto } from '@xiangqix/core';
import {
  buildBillingQrImageUrl,
  createBillingOrder,
  fetchBillingOrderStatus,
  fetchBillingSkus,
  markBillingOrderPaid,
} from '@/adapters/backendApi';
import { detectPlatformEnvironment } from '@/adapters/platformBridge';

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
    detectPlatformEnvironment().isIosNative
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
    fetchBillingSkus()
      .then((res) => {
        if (!alive) return;
        setSkus(res.skus);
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

  useEffect(() => {
    if (!order) return;
    if (order.status !== 'pending' && order.status !== 'awaiting_approval') return;
    const timer = setInterval(async () => {
      try {
        const next = await fetchBillingOrderStatus(order.orderId);
        setOrder(next);
        if (next.status === 'paid') {
          onPaidSuccess();
        }
      } catch {
        // Keep polling across transient hiccups.
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [order, onPaidSuccess]);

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
    try {
      await navigator.clipboard.writeText(order.remarkCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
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
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md max-h-[88vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border xq-border xq-surface p-4 space-y-3.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b xq-border">
          <div className="flex items-center gap-1.5">
            <Award className="w-4 h-4 text-[var(--xq-accent-gold)]" />
            <span className="text-sm font-bold xq-text-primary">升级 / 续费象棋X Pro</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg xq-btn-secondary cursor-pointer"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-2.5 rounded-lg text-xs border border-red-500/30 bg-red-500/10 text-red-400">
            {error}
          </div>
        )}

        {order?.status === 'paid' ? (
          <div className="py-6 text-center space-y-2.5">
            <CheckCircle2 className="w-10 h-10 mx-auto text-[var(--xq-accent-jade)]" />
            <div className="text-sm font-semibold xq-text-primary">象棋X Pro 已生效</div>
            <div className="text-xs xq-text-secondary">
              已开通「{order.skuName}」，桌面端与移动端权益已同步。
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer"
            >
              完成
            </button>
          </div>
        ) : order?.status === 'expired' || order?.status === 'rejected' ? (
          <div className="py-5 text-center space-y-2.5">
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
              className="px-4 py-2 rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer"
            >
              重新下单
            </button>
          </div>
        ) : order ? (
          <div className="space-y-3">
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
                className="text-[11px] xq-text-muted underline cursor-pointer"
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
              <div className="mt-1.5 text-[11px] text-neutral-600 text-center">
                长按保存二维码，打开{order.channel === 'alipay' ? '支付宝' : '微信'}扫一扫付款 ¥
                {order.amountYuan}
              </div>
            </div>

            <div className="p-2.5 rounded-xl border xq-border xq-elevated flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] xq-text-muted">转账请备注 6 位口令</div>
                <div className="font-mono text-lg font-bold tracking-widest text-[var(--xq-accent-gold)]">
                  {order.remarkCode || '------'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyRemark()}
                className="px-3 py-1.5 rounded-lg xq-btn-secondary text-xs flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[var(--xq-accent-jade)]" /> : null}
                <span>{copied ? '已复制' : '复制口令'}</span>
              </button>
            </div>

            <button
              type="button"
              disabled={markingPaid || cooldown > 0}
              onClick={() => void handleMarkPaid()}
              className="w-full min-h-[42px] rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {markingPaid
                ? '正在通知核销…'
                : cooldown > 0
                  ? `已通知核销，等待确认中（${cooldown}s）`
                  : '我已支付，通知站长核销'}
            </button>

            {notice && <div className="text-[11px] text-[var(--xq-accent-jade)]">{notice}</div>}

            {order.cashierUrl && (
              <a
                href={order.cashierUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block text-center text-[11px] xq-text-muted underline"
              >
                二维码加载异常？打开独立收银台页面
              </a>
            )}
          </div>
        ) : (
          <>
            <div className="p-2.5 rounded-xl border xq-border xq-elevated text-[11px] xq-text-secondary space-y-1">
              <div className="font-semibold xq-text-primary">
                双端通用权益（当前：{currentPlanName || '免费账号'}）
              </div>
              <div>• 5,000 局云同步棋谱 · 5 台设备 · 整局复盘跨端同步</div>
              <div className="text-[var(--xq-accent-gold)]">
                • 年卡 / 早鸟终身版专属解锁桌面版连线自动下棋
              </div>
            </div>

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
                          <span className="text-[11px] px-1 py-0.5 rounded bg-[var(--xq-accent-gold)]/20 text-[var(--xq-accent-gold)] whitespace-nowrap">
                            {sku.badge}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-baseline gap-1">
                        <span className="text-base font-bold text-[var(--xq-accent-gold)]">
                          ¥{formatYuan(sku.priceCents)}
                        </span>
                        {sku.originalPriceCents && sku.originalPriceCents > sku.priceCents && (
                          <span className="text-[11px] line-through xq-text-muted">
                            ¥{formatYuan(sku.originalPriceCents)}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-[11px] xq-text-muted leading-snug">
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
                className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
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
                className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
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
              className="w-full min-h-[42px] rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {creating ? '正在生成收款码…' : '立即扫码开通 / 续费'}
            </button>
          </>
        )}
      </div>
    </div>
  );
};
