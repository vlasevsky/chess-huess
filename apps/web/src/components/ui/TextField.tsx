import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

/** Поле ввода с подписью, подсказкой и ошибкой: ошибка встаёт на место подсказки. */
export function TextField({
  label,
  error,
  hint,
  after,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string | null;
  hint?: ReactNode;
  /** Счётчик или кнопка справа внутри поля. */
  after?: ReactNode;
}) {
  const id = useId();
  const noteId = useId();
  return (
    <div className="group">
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
