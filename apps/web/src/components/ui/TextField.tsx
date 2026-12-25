import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from 'react';
import { revealField } from './keyboard';

/** Поле ввода с подписью, подсказкой и ошибкой: ошибка встаёт на место подсказки. */
export function TextField({
  label,
  error,
  hint,
  after,
  ...input
}: ComponentProps<'input'> & {
  label: string;
  error?: string | null;
  hint?: ReactNode;
  /** Счётчик или кнопка справа внутри поля. */
  after?: ReactNode;
}) {
  const id = useId();
  const noteId = useId();
  const root = useRef<HTMLDivElement>(null);
  // Ошибка встаёт под полем: пока его правят, она не должна прятаться под клавиатурой или краем окна.
  useEffect(() => {
    if (error && root.current?.contains(document.activeElement)) revealField(root.current);
  }, [error]);
  return (
    <div ref={root} className="group">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className={`field${error ? ' invalid' : ''}`}>
        <input
          {...input}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? noteId : undefined}
        />
        {after}
      </div>
      {error ? (
        <p id={noteId} className="err" role="alert">
          {error}
        </p>
      ) : (
        hint && (
          <p id={noteId} className="hint-text">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
