import type { ReactNode } from 'react';

export function LoadingButton({
  type = 'button',
  loading,
  loadingLabel,
  disabled,
  className = 'btn btn-amber btn-lg wide',
  onClick,
  children,
}: {
  type?: 'button' | 'submit' | 'reset';
  loading: boolean;
  loadingLabel: string;
  disabled?: boolean;
  className?: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  const text = loading ? loadingLabel : children;

  return (
    <button
      type={type}
      className={`${className} btn-load${loading ? ' loading' : ''}`}
      disabled={disabled || loading}
      aria-busy={loading}
      onClick={onClick}
    >
      <span className="btn-load-label">{text}</span>
      <span className="btn-charge" aria-hidden>
        <span className="btn-charge-sheen" />
        <span className="btn-load-label btn-charge-label">{text}</span>
      </span>
    </button>
  );
}
