'use client';

import { useEffect, type CSSProperties, type RefObject } from 'react';
import { useBoardStore } from './game/boardStore';
import { squareToView } from './game/coords';
import { arrivalMs, CHECK_PULSE_MS, DUST_MS, LAND_MS, MATE_FLASH_MS, QUAKE_MS, SPARK_MS } from './game/motion';

/**
 * VFX хода на 2D-доске (CHE-39, Art §6, 3D* §4).
 *
 * - Постановка: подъём в полёте и сквош при приходе + облачко пыли под фигурой.
 * - Взятие: искры и хлопок над клеткой, дрожь клетки.
 * - Шах: красный импульс-руна под королём (постоянная отметка — `KingAlert` на клетке).
 * - Мат: вспышка под королём, затем король гаснет и кренится (класс `fallen` у фигуры).
 *
 * Короля под шахом и матом эффекты не закрывают (CHE-284): вспышка и искры взятия идут под фигурами.
 *
 * Эффекты идут только после живого хода (`live`), стартуют в момент прихода фигуры и
 * обрываются следующим ходом: накладки — новые элементы с ключом по полуходу, WAAPI отменяется.
 * После `loadMoves` (реконнект, восстановление) эффектов нет — позиция встаёт сразу.
 * Ввод не ждёт эффектов: всё лежит под `pointer-events: none`.
 * `prefers-reduced-motion`: движения нет, остаются отметка шаха или мата и погасший король.
 */

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

const at = (square: string, orientation: 'w' | 'b'): CSSProperties => {
  const { col, row } = squareToView(square, orientation);
  return { transform: `translate(${col * 100}%, ${row * 100}%)` };
};

export function MoveFx({ layer }: { layer: 'under' | 'over' }) {
  const live = useBoardStore((s) => s.live);
  const ply = useBoardStore((s) => s.ply);
  const lastMove = useBoardStore((s) => s.lastMove);
  const dropped = useBoardStore((s) => s.dropped);
  const captured = useBoardStore((s) => s.captured);
  const checked = useBoardStore((s) => s.checked);
  const mated = useBoardStore((s) => s.mated);
  const orientation = useBoardStore((s) => s.orientation);
  const king = useBoardStore((s) => (s.checked ? s.pieces.find((p) => p.kind === 'k' && p.color === s.checked)?.square : null));

  if (!live || !lastMove) return null;
  const delay = { animationDelay: `${arrivalMs(lastMove[0], lastMove[1], dropped)}ms` } as CSSProperties;

  return (
    <div className={`cb-fx ${layer}`} aria-hidden data-ply={ply}>
      {layer === 'under' && (
        <>
          <div key={`dust-${ply}`} className="cb-fx-cell" style={at(lastMove[1], orientation)}>
            <span className="cb-dust" style={{ ...delay, animationDuration: `${DUST_MS}ms` }} />
          </div>
          {checked && king && !mated && (
            <div key={`check-${ply}`} className="cb-fx-cell" style={at(king, orientation)}>
              <span className="cb-check-pulse" style={{ ...delay, animationDuration: `${CHECK_PULSE_MS}ms` }} />
            </div>
          )}
          {mated && king && (
            <div key={`mate-${ply}`} className="cb-fx-cell" data-fx="mate" style={at(king, orientation)}>
              <span className="cb-mate-flash" style={{ ...delay, animationDuration: `${MATE_FLASH_MS}ms` }} />
            </div>
          )}
        </>
      )}
      {captured && layer === (checked ? 'under' : 'over') && (
        <div key={`spark-${ply}`} className="cb-fx-cell" data-fx="capture" style={at(captured.square, orientation)}>
          <span className="cb-pop" style={{ ...delay, animationDuration: `${SPARK_MS}ms` }} />
          {RAYS.map((a) => (
            <i
              key={a}
              className="cb-ray"
              style={{ ...delay, animationDuration: `${SPARK_MS}ms`, '--a': `${a + (ply % 2) * 22}deg` } as CSSProperties}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function reducedMotion() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Сквош фигуры и дрожь клетки. Эти элементы живут дольше хода (фигура едет transform-ом,
 * клетка — кнопка), поэтому анимируем их WAAPI поверх CSS и отменяем при следующем ходе.
 */
export function useMoveFx(rootRef: RefObject<HTMLElement | null>) {
  const live = useBoardStore((s) => s.live);
  const ply = useBoardStore((s) => s.ply);
  const generation = useBoardStore((s) => s.generation);

  useEffect(() => {
    const root = rootRef.current;
    const { lastMove, dropped, captured } = useBoardStore.getState();
    if (!root || !live || !lastMove || reducedMotion()) return;
    const arrive = arrivalMs(lastMove[0], lastMove[1], dropped);
    const running: Animation[] = [];
    const play = (el: Element | null, frames: Keyframe[], options: KeyframeAnimationOptions) => {
      if (el && typeof el.animate === 'function') running.push(el.animate(frames, options));
    };

    // Подъём в полёте (кроме брошенной мышью — она уже над клеткой) и сквош при постановке.
    const total = arrive + LAND_MS;
    const land = arrive / total;
    const frames: Keyframe[] = [{ offset: 0, transform: 'none', easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' }];
    if (!dropped) frames.push({ offset: land * 0.45, transform: 'translateY(-6%) scale(1.06)', easing: 'cubic-bezier(0.5, 0, 0.75, 0)' });
    frames.push(
      { offset: land, transform: 'scale(1.1, 0.88)', easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
      { offset: land + (1 - land) * 0.45, transform: 'scale(0.97, 1.04)', easing: 'ease-out' },
      { offset: 1, transform: 'none' },
    );
    play(root.querySelector('.cb-piece.mover img, .cb-piece.mover svg'), frames, { duration: total });

    // Дрожь клетки взятия (на проходе — клетка взятой пешки).
    if (captured) {
      play(
        root.querySelector(`.cb-sq[data-square="${captured.square}"]`),
        [
          { transform: 'scale(1.05)', zIndex: 1 },
          { transform: 'translate(-1.5%, 1%) scale(1.05)', zIndex: 1 },
          { transform: 'translate(1.5%, -1%) scale(1.04)', zIndex: 1 },
          { transform: 'translate(-0.8%, 0.5%) scale(1.02)', zIndex: 1 },
          { transform: 'none', zIndex: 1 },
        ],
        { duration: QUAKE_MS, delay: arrive, easing: 'ease-out' },
      );
    }

    // Следующий ход или новая позиция обрывают эффекты сразу (блиц не ждёт анимаций).
    return () => running.forEach((a) => a.cancel());
  }, [rootRef, live, ply, generation]);
}
