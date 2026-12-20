import React from 'react';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
  id?: string;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
  id,
}) => {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-[26px] w-[46px] shrink-0 items-center justify-start p-0 m-0 box-border rounded-full border transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed before:content-[''] before:absolute before:-inset-2"
      style={{
        padding: 0,
        margin: 0,
        backgroundColor: checked ? 'var(--xq-accent-primary)' : 'var(--xq-bg-hover)',
        borderColor: checked ? 'var(--xq-accent-primary)' : 'var(--xq-border-strong)',
      }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-[2px] left-[2px] block h-[20px] w-[20px] rounded-full shadow-xs transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
        style={{
          backgroundColor: checked ? 'var(--xq-btn-primary-text)' : 'var(--xq-text-secondary)',
          transform: checked ? 'translateX(20px)' : 'translateX(0px)',
        }}
      />
    </button>
  );
};

interface SwitchRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  trailing?: React.ReactNode;
  footer?: React.ReactNode;
}

export const SwitchRow: React.FC<SwitchRowProps> = ({
  label,
  description,
  checked,
  onChange,
  disabled = false,
  trailing,
  footer,
}) => {
  return (
    <div className="px-3.5 py-3 min-h-[52px] flex flex-col justify-center">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(!checked)}
          className="min-w-0 flex-1 flex flex-col items-start justify-center p-0 m-0 bg-transparent border-0 text-left cursor-pointer disabled:cursor-not-allowed"
          style={{ padding: 0, margin: 0, textAlign: 'left' }}
        >
          <div className="w-full text-sm font-medium xq-text-primary leading-snug text-left">{label}</div>
          {description && (
            <div className="w-full text-xs xq-text-muted mt-0.5 leading-snug text-left">{description}</div>
          )}
        </button>
        <div className="flex items-center gap-2 shrink-0">
          {trailing}
          <ToggleSwitch
            checked={checked}
            onChange={onChange}
            ariaLabel={label}
            disabled={disabled}
          />
        </div>
      </div>
      {footer}
    </div>
  );
};
