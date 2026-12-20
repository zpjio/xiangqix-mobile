import React from 'react';

export interface GroupedCardProps {
  title?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * WXSS 安全的分组卡片容器：子项间统一使用显式 border-t，永不触发 Tailwind divide-* 选择器兼容问题。
 */
export const GroupedCard: React.FC<GroupedCardProps> = ({ title, children, className = '' }) => {
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <section className={`flex flex-col gap-2 ${className}`}>
      {title && <h3 className="text-xs font-semibold xq-text-secondary px-1">{title}</h3>}
      <div className="flex flex-col rounded-2xl xq-card overflow-hidden">
        {items.map((child, idx) => (
          <div
            key={idx}
            className={idx > 0 ? 'border-t' : undefined}
            style={idx > 0 ? { borderColor: 'var(--xq-border-subtle)' } : undefined}
          >
            {child}
          </div>
        ))}
      </div>
    </section>
  );
};
