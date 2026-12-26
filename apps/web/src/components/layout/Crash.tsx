/** Страница сломалась. Без доски и сторов: упасть могли и они. На главную — с полной перезагрузкой. */
export function Crash({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="page about-page">
      <div className="about-shell">
        <div className="about" role="alert">
          <h1 className="h2">Страница не открылась</h1>
          <p>Что-то пошло не так. Попробуйте ещё раз или вернитесь на главную.</p>
          <div className="row">
            <button type="button" className="btn primary" onClick={onRetry}>
              Повторить
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- переход внутри сломанного приложения не поможет */}
            <a className="btn" href="/">
              На главную
            </a>
          </div>
        </div>
      </div>
    </main>
  );
}
