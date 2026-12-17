import React, { useEffect, useRef, useState } from 'react';

interface DraftNumberInputProps {
  id?: string;
  value: number | null;
  onCommit: (next: number) => void;
  min?: number;
  max?: number;
  step?: number | string;
  allowEmpty?: boolean;
  onEmpty?: () => void;
  placeholder?: string;
  className?: string;
  'data-testid'?: string;
  'aria-label'?: string;
  title?: string;
}

/**
 * Controlled numeric input that keeps a raw string draft while focused so users
 * can clear digits, type multi-digit numbers (e.g. "4" -> "43"), or type decimals
 * without mid-keystroke clamping corrupting the input. Clamps cleanly on blur.
 */
export const DraftNumberInput: React.FC<DraftNumberInputProps> = ({
  id,
  value,
  onCommit,
  min,
  max,
  step,
  allowEmpty = false,
  onEmpty,
  placeholder,
  className = '',
  'data-testid': testId,
  'aria-label': ariaLabel,
  title,
}) => {
  const [draft, setDraft] = useState<string>(() => (value === null ? '' : String(value)));
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) {
      setDraft(value === null ? '' : String(value));
    }
  }, [value]);

  const clampValue = (num: number): number => {
    let res = num;
    if (min !== undefined) res = Math.max(min, res);
    if (max !== undefined) res = Math.min(max, res);
    return res;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);

    if (raw.trim() === '') {
      if (allowEmpty && onEmpty) {
        onEmpty();
      }
      return;
    }

    // Wait while user finishes trailing decimal separator
    if (raw.endsWith('.') || raw.endsWith(',')) return;

    const parsed = Number(raw.replace(',', '.'));
    if (!Number.isFinite(parsed)) return;

    if ((min === undefined || parsed >= min) && (max === undefined || parsed <= max)) {
      onCommit(parsed);
    }
  };

  const handleBlur = () => {
    isFocusedRef.current = false;
    const trimmed = draft.trim();
    if (trimmed === '') {
      if (allowEmpty && onEmpty) {
        onEmpty();
        setDraft('');
      } else {
        setDraft(value === null ? '' : String(value));
      }
      return;
    }

    const parsed = Number(trimmed.replace(',', '.'));
    if (!Number.isFinite(parsed)) {
      setDraft(value === null ? '' : String(value));
      return;
    }

    const clamped = clampValue(parsed);
    onCommit(clamped);
    setDraft(String(clamped));
  };

  return (
    <input
      id={id}
      type="number"
      step={step}
      min={min}
      max={max}
      placeholder={placeholder}
      aria-label={ariaLabel}
      title={title}
      data-testid={testId}
      value={draft}
      onFocus={() => {
        isFocusedRef.current = true;
      }}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
};
