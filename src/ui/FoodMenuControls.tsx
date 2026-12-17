import { useEffect, useRef, useState } from 'react';

export function SquashToggle({
  checked,
  label,
  onToggle,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
}) {
  const [squashing, setSquashing] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  const handleClick = () => {
    setSquashing(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSquashing(false), 260);
    onToggle();
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`squash-toggle${checked ? ' on' : ''}${squashing ? ' squash' : ''}`}
      onClick={handleClick}
    >
      <span className="squash-track" aria-hidden>
        <span className="squash-thumb" />
      </span>
      <span className="squash-label">{checked ? 'On menu' : 'Off'}</span>
    </button>
  );
}

const HOLD_MS = 1100;

export function HoldDeleteButton({
  itemName,
  onConfirm,
}: {
  itemName: string;
  onConfirm: () => void | Promise<void>;
}) {
  const [holding, setHolding] = useState(false);
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | null>(null);

  const cancel = () => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    setHolding(false);
  };

  useEffect(() => cancel, []);

  const start = () => {
    if (busy || timer.current) return;
    setHolding(true);
    timer.current = window.setTimeout(async () => {
      timer.current = null;
      setHolding(false);
      setBusy(true);
      try {
        await onConfirm();
      } finally {
        setBusy(false);
      }
    }, HOLD_MS);
  };

  return (
    <button
      type="button"
      className={`hold-del${holding ? ' holding' : ''}`}
      aria-label={`Hold to delete ${itemName}`}
      disabled={busy}
      onPointerDown={(e) => {
        if (e.button === 0 || e.pointerType !== 'mouse') start();
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onBlur={cancel}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') cancel();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="hold-del-fill" aria-hidden />
      <span className="hold-del-txt">{busy ? 'Deleting…' : holding ? 'Keep holding…' : 'Hold to delete'}</span>
    </button>
  );
}
