'use client';

import { MOVE_BADGE } from '@chess/chess-core';
import { REACTION_IDS, REACTION_LABELS, type ReactionId } from '@chess/contract';
import { useState, type ReactNode } from 'react';
import { useBoardStore } from '@/components/board/game/boardStore';
import { FriendNotices, useHasNotices } from '@/components/friends/FriendNotices';
import { CheckIcon, CoordsIcon, FlagIcon, FlipIcon, LensIcon, MoreIcon, MotionIcon, SmileIcon, SoundIcon } from '@/components/ui/icons';
import { Sheet } from '@/components/ui/Sheet';
import { formatSan } from '@/features/game/notation';
import { useHistoryView } from '@/features/game/historyView';
import type { useMoveCheckAction } from '@/features/moveCheck/MoveCheck';
import { useSettings } from '@/features/settings/settingsStore';
import { brainsText } from '@/features/shop/brainsText';
import { ResignDialog } from './GameActions';
import { Clock, MoveList } from './Match';
import { classIcon } from './moveClass';

type Check = ReturnType<typeof useMoveCheckAction>;

/**
 * Панель партии на телефоне стоя (CHE-245): строка ходов и четыре иконки внизу. Высоты постоянные,
 * поэтому доска не прыгает: оценка хода встаёт на место списка ходов, предложение соперника — на место иконок.
 */
export function PhoneMatch({
  status,
  sans,
  check,
  note,
  prompt,
  children,
}: {
  /** Чей ход и шах — только скринридеру: на экране это показывают подсветка плашки и клетка короля. */
  status: string;
  sans: readonly string[];
  check?: Check;
  /** Короткая новость вместо списка ходов: «ИИ отклонил ничью» или подсказка первого хода. */
  note?: ReactNode;
  /** Ждёт ответа: предложение ничьей, запрос отмены хода, сбой движка. */
  prompt?: ReactNode;
  /** Кнопки панели (`PhoneBarButton`, `PhoneCheckButton`, `PhoneMore`). */
  children: ReactNode;
}) {
  const viewPly = useHistoryView((s) => s.viewPly);
  const notation = useSettings((s) => s.notation);
  const hint = useBoardStore((s) => s.hint);
  const san = check && check.ply >= 0 ? sans[check.ply] : undefined;
  return (
    <>
      <p className="visually-hidden" aria-live="polite">
        {status}
      </p>
      <div className="ph-line">
        <MoveList sans={sans} activePly={viewPly} onSelectPly={(p) => useHistoryView.getState().view(p, sans.length)} />
      </div>
      {/* Почему хода не будет (CHE-282): ненадолго поверх прочих новостей. */}
      {hint ? (
        <p key={hint.id} className="ph-note" role="status" data-testid="move-hint">
          <b>{hint.text}</b>
        </p>
      ) : note || check?.failed ? (
        <div className="ph-note" role={check?.failed ? 'alert' : 'status'}>
          {note ?? check?.failMessage ?? 'Не удалось проверить, попробуйте ещё раз'}
        </div>
      ) : (
        check?.usedCls &&
        check.checkedThisPly &&
        san && (
          <div className="ph-note" role="status">
            <span className="ph-verdict" data-testid="move-check-verdict">
              <img src={classIcon(check.usedCls)} alt="" width={22} height={22} draggable={false} />
              <span>
                <b>{formatSan(san, notation)}</b> · {MOVE_BADGE[check.usedCls].label}
              </span>
            </span>
            <span className="ph-next-price" data-testid="next-check-price">
              Следующая<span className="visually-hidden"> проверка</span>: {brainsText(check.price)}
            </span>
          </div>
        )
      )}
      <div className="ph-bar" role="group" aria-label="Действия">
        {prompt || children}
      </div>
    </>
  );
}

export function PhoneBarButton({
  icon,
  label,
  onClick,
  disabled,
  busy,
  badge,
  badgeKind,
  dot,
  ariaLabel,
  menu,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
  badge?: ReactNode;
  /** «Бесплатно» шире числа, «проверено» — не цена и не жёлтое. */
  badgeKind?: 'free' | 'done';
  dot?: boolean;
  /** Полное имя, если в подписи не всё: цена проверки. */
  ariaLabel?: string;
  menu?: boolean;
}) {
  return (
    <button
      type="button"
      className="ph-bar-btn"
      disabled={disabled}
      aria-busy={busy || undefined}
      aria-label={ariaLabel}
      aria-haspopup={menu ? 'dialog' : undefined}
      onClick={onClick}
    >
      <span className="ph-bar-icon">
        {busy ? <span className="spin" aria-hidden /> : icon}
        {badge !== undefined && (
          <span className={`ph-bar-badge${badgeKind ? ` ${badgeKind}` : ''}`} aria-hidden>
            {badge}
          </span>
        )}
        {dot && <span className="ph-bar-dot" aria-hidden />}
      </span>
      {label}
    </button>
  );
}

/**
 * «Проверить» с ценой этой проверки: «Бесплатно» или число с мозгом. Ход уже проверен — «Проверено» без цены:
 * цена следующей стоит в строке с оценкой (CHE-262). Мозгов не хватает — касание открывает магазин.
 */
export function PhoneCheckButton({ check }: { check: Check }) {
  const { price, checkedThisPly: done } = check;
  const short = check.ready && !check.canAfford ? `, у вас ${check.brains}. Откроется магазин` : '';
  return (
    <PhoneBarButton
      icon={<LensIcon size={24} />}
      label={done ? 'Проверено' : 'Проверить'}
      ariaLabel={
        done
          ? `Проверено. Следующая проверка: ${brainsText(price)}`
          : `Проверить ход, ${price === 0 ? 'бесплатно' : `цена: ${brainsText(price)}${short}`}`
      }
      disabled={!check.ready}
      busy={check.checking}
      badgeKind={done ? 'done' : price === 0 ? 'free' : undefined}
      badge={
        done ? (
          <CheckIcon size={13} />
        ) : price === 0 ? (
          'Бесплатно'
        ) : (
          <>
            <img src="/assets/theme/monsters/brain-icon.png" alt="" width={14} height={14} draggable={false} />
            {price}
          </>
        )
      }
      onClick={check.onClick}
    />
  );
}

export function SheetItem({
  icon,
  label,
  onClick,
  disabled,
  danger,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button type="button" className={`ph-sheet-item${danger ? ' danger' : ''}`} disabled={disabled} onClick={onClick}>
      {icon}
      {label}
    </button>
  );
}

function SheetSwitch({ icon, label, checked, onChange }: { icon: ReactNode; label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="ph-sheet-item">
      {icon}
      <span>{label}</span>
      <input type="checkbox" role="switch" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** Быстрые настройки (CHE-283): те же, что в профиле, действуют сразу. */
function QuickSettings() {
  const { sound, showCoords, reduceMotion, setSound, setShowCoords, setReduceMotion } = useSettings();
  return (
    <div className="ph-sheet-group" role="group" aria-label="Быстрые настройки">
      <SheetSwitch icon={<SoundIcon />} label="Звук" checked={sound} onChange={setSound} />
      <SheetSwitch icon={<CoordsIcon />} label="Координаты" checked={showCoords} onChange={setShowCoords} />
      <SheetSwitch icon={<MotionIcon />} label="Уменьшить анимации" checked={reduceMotion} onChange={setReduceMotion} />
    </div>
  );
}

/** Часы в меню «Ещё»: меню лежит на плашках, поэтому оба таймера повторены в нём (CHE-283). */
export function SheetClocks({
  theirs,
  mine,
  turn,
  running,
  theirsName = 'Соперник',
  theirsLabel = 'Часы соперника',
}: {
  theirs: number;
  mine: number;
  /** Чей ход. */
  turn: 'mine' | 'theirs';
  /** Часы пошли; нет — ждут первых ходов. */
  running: boolean;
  theirsName?: string;
  theirsLabel?: string;
}) {
  return (
    <div className="ph-sheet-clocks">
      <div>
        <span aria-hidden>{theirsName}</span>
        <Clock ms={theirs} running={running && turn === 'theirs'} active={turn === 'theirs'} label={theirsLabel} />
      </div>
      <div>
        <span aria-hidden>Вы</span>
        <Clock ms={mine} running={running && turn === 'mine'} active={turn === 'mine'} label="Ваши часы" />
      </div>
      <p>{running ? 'Меню не ставит партию на паузу: часы идут.' : 'Часы пойдут после первых ходов.'}</p>
    </div>
  );
}

/** «Ещё»: перевернуть доску, действия режима, быстрые настройки, вызовы друзей и отдельно «Сдаться» с вопросом. */
export function PhoneMore({
  onResign,
  clocks,
  children,
}: {
  onResign: () => void;
  /** `SheetClocks`, если партия с часами. */
  clocks?: ReactNode;
  /** Действия режима; `close` закрывает меню. */
  children?: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const notices = useHasNotices();
  const close = () => setOpen(false);
  // Выбор фигуры при превращении важнее меню: оно не ложится поверх и уступает ему место.
  const promoting = useBoardStore((s) => s.promotion !== null);
  if (promoting && open) setOpen(false);
  return (
    <>
      <PhoneBarButton
        icon={<MoreIcon />}
        label="Ещё"
        disabled={promoting}
        ariaLabel={promoting ? 'Ещё, сначала выберите фигуру' : notices ? 'Ещё, есть уведомление' : undefined}
        dot={notices}
        menu
        onClick={() => setOpen(true)}
      />
      {open && (
        <Sheet title="Ещё" onClose={close} pinned={clocks}>
          <FriendNotices />
          <SheetItem
            icon={<FlipIcon size={24} />}
            label="Перевернуть доску"
            onClick={() => {
              flipBoard();
              close();
            }}
          />
          {children?.(close)}
          <QuickSettings />
          <div className="ph-sheet-group">
            <SheetItem
              icon={<FlagIcon size={24} />}
              label="Сдаться"
              danger
              onClick={() => {
                close();
                setAsking(true);
              }}
            />
          </div>
        </Sheet>
      )}
      {asking && (
        <ResignDialog
          onYes={() => {
            setAsking(false);
            onResign();
          }}
          onNo={() => setAsking(false)}
        />
      )}
    </>
  );
}

export function flipBoard() {
  const s = useBoardStore.getState();
  s.setOrientation(s.orientation === 'w' ? 'b' : 'w');
}

/** «Реакция»: три эмоции (CHE-254), пауза между ними та же, что у строки на большом экране. */
export function PhoneReaction({ cooling, onSend }: { cooling: boolean; onSend: (code: ReactionId) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PhoneBarButton icon={<SmileIcon />} label="Реакция" disabled={cooling} menu onClick={() => setOpen(true)} />
      {open && (
        <Sheet title="Реакция" onClose={() => setOpen(false)}>
          <div className="ph-reactions" data-testid="reaction-bar">
            {REACTION_IDS.map((id) => (
              <button
                key={id}
                type="button"
                className="btn"
                onClick={() => {
                  onSend(id);
                  setOpen(false);
                }}
              >
                {REACTION_LABELS[id]}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
