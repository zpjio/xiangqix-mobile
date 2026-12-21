import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Mail,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { InboxMessageDto, MessageCategory } from '@xiangqix/core';
import {
  deleteInboxMessage,
  fetchInboxMessages,
  markInboxMessagesRead,
} from '@/adapters/backendApi';
import {
  getConfiguredWeappSubscribeScenes,
  useHasConfiguredWeappSubscribeTemplates,
  requestWeappSubscribe,
} from '@/adapters/weappSubscribe';
import { Button } from '../ui';

const INBOX_FETCH_LIMIT = 40;
const IS_WEAPP = process.env.TARO_ENV === 'weapp';

const CATEGORY_LABELS: Record<MessageCategory, string> = {
  membership: '会员',
  promo: '优惠',
  content: '谱库',
  system: '系统',
};

type InboxFilter = 'all' | 'unread';

function messageKey(msg: Pick<InboxMessageDto, 'source' | 'id'>): string {
  return `${msg.source}:${msg.id}`;
}

function formatInboxTime(ts: number): string {
  const now = new Date();
  const dt = new Date(ts);
  const diffMs = now.getTime() - ts;
  if (diffMs >= 0 && diffMs < 60_000) return '刚刚';
  if (diffMs >= 0 && diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)} 分钟前`;

  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86_400_000;

  if (ts >= todayStart) return `今天 ${hh}:${mm}`;
  if (ts >= yesterdayStart) return `昨天 ${hh}:${mm}`;

  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  if (dt.getFullYear() === now.getFullYear()) return `${month}-${day} ${hh}:${mm}`;
  return `${dt.getFullYear()}-${month}-${day}`;
}

function formatFullTime(ts: number): string {
  const dt = new Date(ts);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function isLongBody(body: string): boolean {
  return body.length > 140 || body.split('\n').length > 3;
}

export interface InboxMessagesPaneProps {
  isLoggedIn: boolean;
  canShowH5Billing: boolean;
  unreadCount: number;
  onUnreadCountChange: (count: number) => void;
  onOpenLogin: () => void;
  onOpenMembership: () => void;
  onOpenSync: () => void;
}

/**
 * 个人中心 · 站内消息子页：
 * 对齐桌面端 PR #103 状态健壮性（请求序号防竞态、卸载保护、乐观更新失败回滚与防重入、
 * 相对时间与长正文折叠、按 actionType 区分操作语义）。
 */
export const InboxMessagesPane: React.FC<InboxMessagesPaneProps> = React.memo(
  ({
    isLoggedIn,
    canShowH5Billing,
    unreadCount,
    onUnreadCountChange,
    onOpenLogin,
    onOpenMembership,
    onOpenSync,
  }) => {
    const [messages, setMessages] = useState<InboxMessageDto[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [filter, setFilter] = useState<InboxFilter>('all');
    const [markingAll, setMarkingAll] = useState(false);
    const [subscribingWeapp, setSubscribingWeapp] = useState(false);
    const [subscribeFeedback, setSubscribeFeedback] = useState<string | null>(null);
    const showWeappSubscribeBar = useHasConfiguredWeappSubscribeTemplates();

    const handleSubscribeWeappNotice = useCallback(async () => {
      if (subscribingWeapp) return;
      setSubscribingWeapp(true);
      try {
        const scenes = getConfiguredWeappSubscribeScenes();
        const res = await requestWeappSubscribe(scenes);
        setSubscribeFeedback(res.message);
      } finally {
        setSubscribingWeapp(false);
      }
    }, [subscribingWeapp]);
    const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());

    const mountedRef = useRef(true);
    const loadSeqRef = useRef(0);
    const unreadCountRef = useRef(unreadCount);
    unreadCountRef.current = unreadCount;
    const pendingReadKeysRef = useRef<Set<string>>(new Set());
    const pendingDeleteKeysRef = useRef<Set<string>>(new Set());

    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
      };
    }, []);

    const commitUnreadCount = useCallback(
      (next: number) => {
        const clamped = Math.max(0, next);
        unreadCountRef.current = clamped;
        onUnreadCountChange(clamped);
      },
      [onUnreadCountChange]
    );

    const loadInbox = useCallback(async () => {
      if (!isLoggedIn) return;
      const seq = ++loadSeqRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchInboxMessages(INBOX_FETCH_LIMIT);
        if (!mountedRef.current || seq !== loadSeqRef.current) return;
        setMessages(res.messages);
        commitUnreadCount(res.unreadCount);
      } catch (err) {
        if (!mountedRef.current || seq !== loadSeqRef.current) return;
        setError(err instanceof Error ? err.message : '加载消息失败');
      } finally {
        if (mountedRef.current && seq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    }, [isLoggedIn, commitUnreadCount]);

    useEffect(() => {
      if (!isLoggedIn) {
        setMessages([]);
        setError(null);
        return;
      }
      void loadInbox();
    }, [isLoggedIn, loadInbox]);

    const handleMarkAllRead = useCallback(async () => {
      if (markingAll || unreadCountRef.current <= 0) return;
      const prevMessages = messages;
      const prevUnread = unreadCountRef.current;
      setMarkingAll(true);
      setError(null);
      setMessages((prev) => prev.map((m) => ({ ...m, read: true })));
      commitUnreadCount(0);
      try {
        const res = await markInboxMessagesRead({ all: true });
        if (mountedRef.current && typeof res?.unreadCount === 'number') {
          commitUnreadCount(res.unreadCount);
        }
      } catch (err) {
        if (!mountedRef.current) return;
        setMessages(prevMessages);
        commitUnreadCount(prevUnread);
        setError(err instanceof Error ? err.message : '全部标记已读失败，请重试');
      } finally {
        if (mountedRef.current) setMarkingAll(false);
      }
    }, [markingAll, messages, commitUnreadCount]);

    const handleMarkSingleRead = useCallback(
      async (msg: InboxMessageDto) => {
        if (msg.read) return;
        if (typeof window !== 'undefined' && window.getSelection?.()?.toString().trim()) {
          return;
        }
        const key = messageKey(msg);
        if (pendingReadKeysRef.current.has(key)) return;
        pendingReadKeysRef.current.add(key);
        setError(null);
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id && m.source === msg.source ? { ...m, read: true } : m))
        );
        commitUnreadCount(unreadCountRef.current - 1);
        try {
          const res = await markInboxMessagesRead({
            items: [{ id: msg.id, source: msg.source }],
          });
          if (mountedRef.current && typeof res?.unreadCount === 'number') {
            commitUnreadCount(res.unreadCount);
          }
        } catch (err) {
          if (!mountedRef.current) return;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.id && m.source === msg.source ? { ...m, read: false } : m
            )
          );
          commitUnreadCount(unreadCountRef.current + 1);
          setError(err instanceof Error ? err.message : '标记已读失败，请重试');
        } finally {
          pendingReadKeysRef.current.delete(key);
        }
      },
      [commitUnreadCount]
    );

    const handleDelete = useCallback(
      async (msg: InboxMessageDto) => {
        const key = messageKey(msg);
        if (pendingDeleteKeysRef.current.has(key)) return;
        pendingDeleteKeysRef.current.add(key);
        const prevMessages = messages;
        const prevUnread = unreadCountRef.current;
        setError(null);
        setMessages((prev) => prev.filter((m) => !(m.id === msg.id && m.source === msg.source)));
        if (!msg.read) {
          commitUnreadCount(unreadCountRef.current - 1);
        }
        try {
          await deleteInboxMessage(msg.source, msg.id);
        } catch (err) {
          if (!mountedRef.current) return;
          setMessages(prevMessages);
          commitUnreadCount(prevUnread);
          setError(err instanceof Error ? err.message : '删除消息失败，请重试');
        } finally {
          pendingDeleteKeysRef.current.delete(key);
        }
      },
      [messages, commitUnreadCount]
    );

    const toggleExpand = useCallback((key: string) => {
      setExpandedKeys((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
    }, []);

    const visibleMessages = useMemo(
      () => (filter === 'unread' ? messages.filter((m) => !m.read) : messages),
      [messages, filter]
    );

    if (!isLoggedIn) {
      return (
        <div
          className="rounded-2xl xq-surface border p-5 text-center flex flex-col items-center gap-3"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <Mail className="w-6 h-6 xq-text-muted" />
          <div className="text-xs xq-text-secondary leading-relaxed">
            登录后即可查看会员动态、版本通知与双端同步消息。
          </div>
          <Button variant="primary" size="sm" onClick={onOpenLogin}>
            立即登录
          </Button>
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-3">
        {showWeappSubscribeBar && (
          <div
            className="rounded-xl border px-3 py-2.5 xq-elevated flex items-center justify-between gap-2.5"
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold xq-text-primary">微信服务通知提醒</div>
              <div className="text-xs xq-text-muted mt-0.5 leading-snug">
                {subscribeFeedback || '订阅后可通过微信接收错题巩固、权益到期与约战提醒'}
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={subscribingWeapp}
              onClick={() => void handleSubscribeWeappNotice()}
              className="shrink-0"
            >
              {subscribingWeapp ? '授权中…' : '开启提醒'}
            </Button>
          </div>
        )}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            {(['all', 'unread'] as const).map((tab) => {
              const active = filter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    active ? 'xq-option-selected' : 'xq-surface xq-text-secondary'
                  }`}
                >
                  {tab === 'all'
                    ? `全部${messages.length > 0 ? ` (${messages.length})` : ''}`
                    : `未读${unreadCount > 0 ? ` (${unreadCount})` : ''}`}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <Button
                variant="secondary"
                size="sm"
                disabled={markingAll}
                onClick={() => void handleMarkAllRead()}
              >
                {markingAll ? '处理中…' : '全部已读'}
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={loading}
              onClick={() => void loadInbox()}
              aria-label="刷新消息"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        {error && (
          <div className="text-xs px-1" style={{ color: 'var(--xq-accent-crimson)' }}>
            {error}
          </div>
        )}

        {loading && messages.length === 0 ? (
          <div className="py-10 text-center text-xs xq-text-muted">加载消息中…</div>
        ) : visibleMessages.length === 0 ? (
          <div
            className="rounded-2xl xq-surface border py-10 px-4 text-center flex flex-col items-center gap-2"
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            {filter === 'unread' ? (
              <>
                <CheckCircle2 className="w-5 h-5" style={{ color: 'var(--xq-accent-jade)' }} />
                <span className="text-xs xq-text-muted">未读消息已全部处理完毕</span>
              </>
            ) : (
              <>
                <Mail className="w-5 h-5 xq-text-muted" />
                <span className="text-xs xq-text-muted">暂无站内信通知</span>
              </>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {visibleMessages.map((msg) => {
              const key = messageKey(msg);
              const allowUpgradeAction = msg.actionType === 'open_upgrade' && canShowH5Billing;
              const allowSyncAction = msg.actionType === 'open_sync';
              const allowUrlAction =
                msg.actionType === 'open_url' && Boolean(msg.actionTarget) && !IS_WEAPP;
              const longText = isLongBody(msg.body);
              const expanded = expandedKeys.has(key);

              return (
                <div
                  key={key}
                  onClick={() => void handleMarkSingleRead(msg)}
                  className={`rounded-2xl xq-surface border p-3.5 flex flex-col gap-1.5 transition-colors ${
                    msg.read ? '' : 'cursor-pointer hover:bg-[var(--xq-bg-hover)]'
                  }`}
                  style={{
                    borderColor: msg.read ? 'var(--xq-border-subtle)' : 'var(--xq-accent-gold)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {!msg.read && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: 'var(--xq-accent-gold)' }}
                        />
                      )}
                      <span className="px-1.5 py-0.5 rounded text-xs xq-elevated xq-text-secondary shrink-0">
                        {CATEGORY_LABELS[msg.category] || '系统'}
                      </span>
                      <span className="text-xs font-semibold xq-text-primary truncate">
                        {msg.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className="text-xs xq-text-muted font-mono-tabular whitespace-nowrap"
                        title={formatFullTime(msg.createdAt)}
                      >
                        {formatInboxTime(msg.createdAt)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(msg);
                        }}
                        className="min-w-[36px] min-h-[36px] -mr-1.5 rounded-lg flex items-center justify-center xq-text-muted hover:text-[var(--xq-accent-crimson)] cursor-pointer"
                        aria-label="删除消息"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div
                    className={`text-xs xq-text-secondary leading-relaxed whitespace-pre-wrap ${
                      longText && !expanded ? 'line-clamp-3' : ''
                    }`}
                  >
                    {msg.body}
                  </div>

                  {longText && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExpand(key);
                      }}
                      className="self-start inline-flex items-center gap-0.5 text-xs font-medium cursor-pointer"
                      style={{ color: 'var(--xq-accent-gold)' }}
                    >
                      <span>{expanded ? '收起' : '展开全文'}</span>
                      {expanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}

                  {(allowUpgradeAction || allowSyncAction || allowUrlAction) && (
                    <div className="pt-1">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!msg.read) void handleMarkSingleRead(msg);
                          if (allowUpgradeAction) {
                            onOpenMembership();
                          } else if (allowSyncAction) {
                            onOpenSync();
                          } else if (
                            allowUrlAction &&
                            msg.actionTarget &&
                            typeof window !== 'undefined'
                          ) {
                            window.open(msg.actionTarget, '_blank', 'noopener,noreferrer');
                          }
                        }}
                      >
                        {allowUpgradeAction ? (
                          <Award className="w-3.5 h-3.5 shrink-0" />
                        ) : allowSyncAction ? (
                          <Cloud className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{msg.actionLabel || '前往查看'}</span>
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}

            {messages.length >= INBOX_FETCH_LIMIT && (
              <div className="text-center text-xs xq-text-muted py-1">
                仅展示最近 {INBOX_FETCH_LIMIT} 条站内消息
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
);
