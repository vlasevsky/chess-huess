import { useId } from 'react';

/**
 * Ленты окон. Картинка без букв, слова рисует код: название меняется вместе со словарём (docs/design/texts.md),
 * а не вместе с картинкой. Для скринридера окно называет его `<h2>`, лента скрыта.
 */
export function ModalRibbon({ title, sub }: { title: string; sub?: string }) {
  const id = useId();
  return (
    <svg className="meta-header-img meta-header-live" viewBox="0 0 700 125" aria-hidden>
      <image href="/assets/theme/monsters/header-blank-v1.webp" width={700} height={125} />
      <Gold id={`${id}-gold`} top="#FFF2AC" bottom="#F3C24F" />
      {/* Дуги идут вдоль кромки ленты: у ленты другой изгиб — другие и дуги. */}
      <path id={`${id}-title`} d="M170,75 Q350,47 530,75" fill="none" />
      <ArcText className="ribbon-title" path={`${id}-title`} fill={`${id}-gold`} text={title} />
      <path id={`${id}-sub`} d="M170,117 Q350,95 530,117" fill="none" />
      {sub && <ArcText className="ribbon-sub" path={`${id}-sub`} text={sub} />}
    </svg>
  );
}

/** Лента окна «Подарок дня»: своя картинка и крупнее. */
export function DailyRibbon() {
  const id = useId();
  return (
    <svg className="daily-ribbon" viewBox="0 0 1256 296">
      <image href="/assets/theme/daily/ribbon-blank-v1.webp" width={1256} height={296} />
      <Gold id={`${id}-gold`} top="#FFE9A6" bottom="#F0A02C" />
      <path id={`${id}-title`} d="M140,170 Q628,90 1116,170" fill="none" />
      <ArcText className="daily-ribbon-title" path={`${id}-title`} fill={`${id}-gold`} text="Подарок дня" />
    </svg>
  );
}

function Gold({ id, top, bottom }: { id: string; top: string; bottom: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.2" stopColor={top} />
      <stop offset="0.8" stopColor={bottom} />
    </linearGradient>
  );
}

function ArcText({ className, path, fill, text }: { className: string; path: string; fill?: string; text: string }) {
  return (
    <text className={className} textAnchor="middle" fill={fill && `url(#${fill})`}>
      <textPath href={`#${path}`} startOffset="50%">
        {text.toUpperCase()}
      </textPath>
    </text>
  );
}
