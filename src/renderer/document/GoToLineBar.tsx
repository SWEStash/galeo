import { useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons';

interface GoToLineBarProps {
  /** The document's last line. */
  lines: number;
  /** Changing it moves focus back into the field and selects it (Ctrl+G while open). */
  focusToken: number;
  /** Goes to a line in 1…`lines`. */
  onGo: (line: number) => void;
  onClose: () => void;
}

/** The line a typed value names, kept within the document; null for anything but a whole number. */
export function lineTyped(value: string, lines: number): number | null {
  const typed = value.trim();
  if (!/^[0-9]+$/.test(typed)) return null;
  return Math.min(Math.max(Number(typed), 1), lines);
}

/** Go to line (Ctrl+G, #88): in the find bar's place, not a dialog; Enter goes, Esc closes. */
export function GoToLineBar({ lines, focusToken, onGo, onClose }: GoToLineBarProps) {
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');

  useLayoutEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [focusToken]);

  return (
    <div className="find-bar" role="search" aria-label="Go to line">
      <input
        ref={input}
        type="text"
        inputMode="numeric"
        aria-label={`Go to line, 1 to ${lines}`}
        placeholder={`Go to line (1–${lines})`}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            const line = lineTyped(value, lines);
            if (line !== null) onGo(line);
          } else if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
          }
        }}
      />
      <button type="button" className="panel-close" aria-label="Close go to line (Esc)" title="Close (Esc)" onClick={onClose}>
        <Icon name="close" />
      </button>
    </div>
  );
}
