import { Check, Minus } from 'lucide-react';

interface CheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

export function Checkbox({
  checked,
  indeterminate = false,
  onChange,
  label,
  ariaLabel,
  disabled = false,
  className = '',
}: CheckboxProps) {
  const active = checked || indeterminate;
  return (
    <label
      className={`inline-flex items-center gap-2 select-none ${
        disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'
      } ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={indeterminate ? 'mixed' : checked}
        aria-label={ariaLabel || label}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-slate-800 ${
          active
            ? 'border-slate-900 bg-slate-900 text-white'
            : 'border-slate-900/20 bg-white/85 text-transparent hover:border-slate-500'
        }`}
      >
        {indeterminate ? (
          <Minus size={11} strokeWidth={2.5} />
        ) : (
          <Check size={11} strokeWidth={2.5} />
        )}
      </button>
      {label && <span className="text-[12px] text-slate-600">{label}</span>}
    </label>
  );
}
