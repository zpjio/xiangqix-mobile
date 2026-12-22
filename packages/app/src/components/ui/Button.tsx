import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'md' | 'sm';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'xq-btn-primary font-semibold',
  secondary: 'xq-btn-secondary font-medium',
  ghost: 'xq-text-secondary hover:bg-[var(--xq-bg-hover)]/60 font-medium',
  danger: 'font-semibold border',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: 'min-h-[44px] px-4 rounded-xl text-sm',
  sm: 'min-h-[44px] sm:min-h-[36px] px-3 rounded-lg text-xs',
};

/**
 * 统一按钮原语：强制移动端 >=44px 触控热区、语义化令牌配色与统一按压微反馈。
 */
export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  fullWidth = false,
  className = '',
  style,
  type = 'button',
  ...rest
}) => {
  const isDisabled = Boolean(rest.disabled);
  const dangerStyle: React.CSSProperties | undefined =
    variant === 'danger' && !isDisabled
      ? {
          backgroundColor: 'var(--xq-accent-crimson)',
          borderColor: 'var(--xq-accent-crimson)',
          color: 'var(--xq-text-on-danger)',
          ...style,
        }
      : style;

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-[background-color,border-color,transform,opacity] duration-150 ${
        isDisabled
          ? 'xq-btn-disabled font-medium'
          : `cursor-pointer active:scale-[0.97] ${VARIANT_CLASSES[variant]}`
      } ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      style={dangerStyle}
      {...rest}
    />
  );
};
