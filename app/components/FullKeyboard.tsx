import { Delete, Lightbulb } from "lucide-react";
import type { PointerEvent, ReactNode } from "react";
import { KEYBOARD_ROWS } from "../crosswordUi";

interface FullKeyboardProps {
  readonly onLetter: (letter: string) => void;
  readonly onBackspace: () => void;
  readonly onHint: () => void;
  readonly canHint: boolean;
}

/** All 32 letters in the usual Persian layout: the harder alternative to the per-clue letter tray. */
export function FullKeyboard({ onLetter, onBackspace, onHint, canHint }: FullKeyboardProps) {
  function key(name: string, label: string, content: ReactNode, press: () => void, disabled = false) {
    return (
      <button
        key={name}
        type="button"
        className={`kb-key${name.length > 1 ? " kb-key-tool" : ""}`}
        aria-label={label}
        disabled={disabled}
        // On press, not on click: quick two-thumb typing overlaps taps, and overlapping taps lose clicks.
        // preventDefault keeps the focus on the board, so a physical keyboard goes on working.
        onPointerDown={(event: PointerEvent) => {
          event.preventDefault();
          if (event.button === 0 && !disabled) press();
        }}
        onMouseDown={(event) => event.preventDefault()}
        // Pointer presses are handled above; this is Enter/Space (detail 0).
        onClick={(event) => { if (event.detail === 0) press(); }}
      >
        <span className="kb-cap">{content}</span>
      </button>
    );
  }

  return (
    <div className="full-keyboard" role="group" aria-label="صفحه‌کلید" data-no-back-gesture>
      {KEYBOARD_ROWS.map((row, index) => (
        <div key={index} className="kb-row">
          {index === KEYBOARD_ROWS.length - 1
            ? key("hint", "راهنمای این پاسخ", <Lightbulb aria-hidden="true" />, onHint, !canHint)
            : null}
          {row.map((letter) => key(letter, `حرف ${letter}`, letter, () => onLetter(letter)))}
          {index === KEYBOARD_ROWS.length - 1
            ? key("backspace", "پاک کردن حرف", <Delete aria-hidden="true" />, onBackspace)
            : null}
        </div>
      ))}
    </div>
  );
}
