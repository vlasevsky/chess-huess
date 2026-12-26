'use client';

import { useEffect, useId, useState, type MouseEvent } from 'react';
import { usePressGuard } from '@/components/ui/pressGuard';
import { Modal, ModalHead, ModalTitle } from '@/components/ui/Modal';
import { useIsClient } from '@/components/profile/GuestBadge';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { hasSecretMonster, useAlbumStore } from '@/features/album/albumStore';
import { NewMonsterNote } from '@/features/album/NewMonsterNote';
import { playCoinSound } from '@/features/sound/sounds';
import { isServerProgressActive, loadAccountProgress, runAccountAction, useProgressSync } from '@/features/progress/progressSync';
import { BRAIN_PACKS, isTestShop, START_BRAINS, useBrainStore, type BrainPack } from './brainStore';
import { brainsText } from './brainsText';
import { buyMonster, MONSTER_PRICE } from './buyMonster';

/** Бейдж валюты «Мозги» с плюсиком в левом верхнем углу экрана: клик открывает магазин. */
export function BrainCounter() {
  const balance = useBrainStore((s) => s.balance);
  const open = useBrainStore((s) => s.shopOpen);
  const setShopOpen = useBrainStore((s) => s.setShopOpen);
  const { status } = useSession();
  const syncStatus = useProgressSync((s) => s.status);
  const client = useIsClient();
  const accountLoading = client && status === 'account' && syncStatus === 'loading';
  const accountError = client && status === 'account' && syncStatus === 'error';
  const shown = !client ? START_BRAINS : accountLoading ? '…' : balance;

  return (
    <>
      <button
        type="button"
        className={`brain-pill${accountError ? ' err-sync' : ''}`}
        aria-haspopup="dialog"
        aria-busy={accountLoading || undefined}
        aria-label={
          accountLoading
            ? 'Загружаем баланс мозгов… Открыть магазин'
            : accountError
              ? `Мозги: ${balance} (нет связи с сервером). Открыть магазин`
              : `Мозги: ${client ? balance : START_BRAINS}. Открыть магазин`
        }
        title={accountError ? 'Не удалось загрузить баланс — откройте магазин для повтора' : 'Магазин мозгов'}
        data-testid="brain-counter"
        onClick={() => setShopOpen(true)}
      >
        <img src="/assets/theme/monsters/brain-icon.png" alt="" width={28} height={28} draggable={false} />
        <span className="brain-val">{shown}</span>
        <span className="brain-plus" aria-hidden>
          +
        </span>
      </button>
      {open && <BrainShopModal onClose={() => setShopOpen(false)} />}
    </>
  );
}

const BRAIN_ICON = '/assets/theme/monsters/brain-icon.png';

/**
 * Магазин мозгов (CHE-212, CHE-261): «Пополнить» — откуда берутся мозги, «Потратить» — случайный секретный монстр.
 * Монстр покупается через подтверждение вторым окном и только с аккаунтом.
 */
export function BrainShopModal({ onClose }: { onClose: () => void }) {
  const balance = useBrainStore((s) => s.balance);
  const monsterLeft = useAlbumStore((s) => hasSecretMonster(s.owned));
  const { status } = useSession();
  const account = status === 'account';
  /** Открыто подтверждение покупки монстра. */
  const [confirming, setConfirming] = useState(false);
  /** Последнее пополнение или покупка: сколько мозгов начислено или номер монстра. */
  const [bought, setBought] = useState<{ brains: number } | { monster: number } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const syncStatus = useProgressSync((s) => s.status);
  const syncError = useProgressSync((s) => s.error);
  const actionBusy = useProgressSync((s) => s.busy);
  const repeated = usePressGuard();
  const titleId = useId();

  // Плашка про мозги гаснет сама, а монстр остаётся: по нему переходят в альбом.
  useEffect(() => {
    if (!bought || 'monster' in bought) return;
    const id = window.setTimeout(() => setBought(null), 2200);
    return () => window.clearTimeout(id);
  }, [bought]);

  const getPack = (e: MouseEvent, pack: BrainPack) => {
    if (repeated(e) || !useBrainStore.getState().grantTestPack(pack)) return;
    playCoinSound();
    setBought({ brains: pack.amount });
  };

  const buy = async (e: MouseEvent) => {
    // Второе нажатие двойного щелчка по «Случайному монстру» попало сюда: это ещё не согласие.
    if (repeated(e) || actionBusy) return;
    if (account && isServerProgressActive()) {
      const res = await runAccountAction({ type: 'buy_monster', price: MONSTER_PRICE });
      if (!res || !res.monster) {
        setFailed(useProgressSync.getState().actionError ?? 'Покупка не прошла, мозги не списаны.');
        return;
      }
      setFailed(null);
      setConfirming(false);
      playCoinSound();
      setBought({ monster: res.monster });
      return;
    }
    const monster = buyMonster();
    setFailed(monster ? null : 'Покупка не прошла, мозги не списаны.');
    if (!monster) return;
    setConfirming(false);
    playCoinSound();
    setBought({ monster: monster.no });
  };

  const ask = (e: MouseEvent) => {
    if (repeated(e)) return;
    setFailed(null);
    setConfirming(true);
  };

  const missing = MONSTER_PRICE - balance;

  return (
    <>
      <Modal className="modal shop-modal" onClose={onClose}>
        <ModalHead
          aside={
            <div className="shop-status" role="status">
              {bought &&
                ('monster' in bought ? (
                  <NewMonsterNote key={bought.monster} no={bought.monster} />
                ) : (
                  <div className="shop-toast">+{bought.brains} тестовых мозгов</div>
                ))}
            </div>
          }
        >
          <div className="shop-head-title">
            <img src={BRAIN_ICON} alt="" width={52} height={52} draggable={false} />
            <div>
              <ModalTitle>Магазин мозгов</ModalTitle>
              <span className="shop-bal">
                Баланс: <img src={BRAIN_ICON} alt="" width={24} height={24} draggable={false} />
                <b data-testid="shop-balance">{balance}</b>
              </span>
            </div>
          </div>
        </ModalHead>
        <div className="modal-body">
          {account && syncStatus === 'error' && (
            <div className="notice" role="alert" data-testid="progress-sync-error">
              <div>
                <b>Не удалось загрузить баланс</b>
                <p>{syncError ?? 'Проверьте интернет и попробуйте ещё раз.'}</p>
                <div className="row">
                  <button type="button" className="btn" onClick={() => void loadAccountProgress({ force: true })}>
                    Повторить
                  </button>
                </div>
              </div>
            </div>
          )}
          <section className="shop-section" aria-labelledby={`${titleId}-get`}>
            <h3 id={`${titleId}-get`}>Пополнить</h3>
            {isTestShop() ? (
              <>
                <p className="shop-note test">Тестовый магазин. Деньги не списываются.</p>
                <div className="shop-packs">
                  {BRAIN_PACKS.map((pack) => (
                    <TestPack key={pack.id} pack={pack} onGet={(e) => getPack(e, pack)} />
                  ))}
                </div>
              </>
            ) : (
              <p className="shop-note" data-testid="shop-earn">
                Купить мозги за деньги пока нельзя. Их дают за подарок дня, цели дня, задачу дня и награды альбома.
              </p>
            )}
          </section>
          <section className="shop-section" aria-labelledby={`${titleId}-spend`}>
            <h3 id={`${titleId}-spend`}>Потратить</h3>
            <div className="shop-pack monster" data-testid="shop-monster">
              <span className="shop-pack-art">
                <img src="/assets/theme/shop/pack-monster.webp" alt="" width={460} height={410} draggable={false} />
              </span>
              <span className="shop-pack-text">
                <span className="shop-pack-title">Случайный монстр</span>
                <small className="shop-pack-sub" id={`${titleId}-monster`}>
                  {!monsterLeft
                    ? 'Все доступные монстры собраны'
                    : !account
                      ? 'Нужен аккаунт'
                      : missing > 0
                        ? `Не хватает мозгов: нужно ещё ${brainsText(missing)}`
                        : 'Секретный, без повторов'}
                </small>
              </span>
              <button
                type="button"
                className="btn buy shop-buy"
                aria-label={monsterLeft ? `Случайный монстр: ${brainsText(MONSTER_PRICE)}` : undefined}
                aria-describedby={`${titleId}-monster`}
                disabled={!monsterLeft || (account && missing > 0)}
                onClick={ask}
              >
                {monsterLeft ? (
                  <>
                    {MONSTER_PRICE}
                    <img src={BRAIN_ICON} alt="" width={30} height={30} draggable={false} />
                  </>
                ) : (
                  'Все собраны'
                )}
              </button>
            </div>
          </section>
        </div>
      </Modal>
      {confirming && (
        <Modal className="modal shop-modal confirming" ignoreCloseClick={repeated} onClose={() => setConfirming(false)}>
          <ModalHead>
            <ModalTitle>Случайный монстр</ModalTitle>
          </ModalHead>
          <div className="modal-body shop-confirm" data-testid="shop-confirm">
            <img className="shop-confirm-art" src="/assets/theme/shop/pack-monster.webp" alt="" width={460} height={410} draggable={false} />
            <p className="shop-confirm-what">Новый секретный монстр без повторов</p>
            <dl className="shop-sum">
              <SumRow label="Стоимость" value={MONSTER_PRICE} />
              <SumRow label="Баланс сейчас" value={balance} />
              {missing > 0 ? <SumRow label="Не хватает" value={missing} /> : <SumRow label="Баланс после" value={-missing} />}
            </dl>
            <p className="shop-note">
              {!monsterLeft
                ? 'Все доступные монстры собраны.'
                : account
                  ? 'Спишутся только мозги, не деньги.'
                  : 'Случайного монстра можно купить только с аккаунтом. Войдите, и вы вернётесь к покупке.'}
            </p>
            {failed && <p className="err" role="alert">{failed}</p>}
            <div className="shop-confirm-acts">
              <button type="button" className="btn" data-autofocus disabled={actionBusy} onClick={(e) => !repeated(e) && setConfirming(false)}>
                Отмена
              </button>
              {account ? (
                <button type="button" className="btn buy shop-buy" disabled={!monsterLeft || missing > 0 || actionBusy} aria-busy={actionBusy} onClick={(e) => void buy(e)}>
                  {actionBusy ? 'Покупаем…' : <>Купить за {MONSTER_PRICE} <img src={BRAIN_ICON} alt="мозгов" width={26} height={26} draggable={false} /></>}
                </button>
              ) : (
                <button type="button" className="btn primary" onClick={() => useAccountDialog.getState().openAuth('login')}>
                  Войти
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function SumRow({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value}
        <img src={BRAIN_ICON} alt="" width={22} height={22} draggable={false} />
      </dd>
    </div>
  );
}

/** Набор тестового магазина: выдаётся бесплатно, цена из CHE-242 показана как будущая. */
function TestPack({ pack, onGet }: { pack: BrainPack; onGet: (e: MouseEvent) => void }) {
  return (
    <div className={`shop-pack ${pack.id}`}>
      {pack.badge && <span className="shop-badge">{pack.badge}</span>}
      <span className="shop-pack-art">
        {pack.id === 'medium' && <Rays />}
        <img src={pack.image} alt="" width={460} height={410} draggable={false} />
      </span>
      <span className="shop-pack-text">
        <b className="shop-pack-amount">+{pack.amount}</b>
        <span className="shop-pack-title">{pack.title}</span>
        <small className="shop-pack-sub">Будет стоить {pack.priceLabel}</small>
      </span>
      <button type="button" className="btn buy shop-buy free" aria-label={`Получить для теста: ${pack.title}, ${brainsText(pack.amount)}`} onClick={onGet}>
        Получить для теста
      </button>
    </div>
  );
}

/** Лучи и белые искры за банкой «ХИТ!», как на макете. */
function Rays() {
  const star = (x: number, y: number, r: number) =>
    `M${x},${y - r} Q${x},${y} ${x + r},${y} Q${x},${y} ${x},${y + r} Q${x},${y} ${x - r},${y} Q${x},${y} ${x},${y - r} z`;
  const rays = Array.from({ length: 12 }, (_, i) => {
    const at = (a: number) => `${50 + 60 * Math.cos(a)},${50 + 60 * Math.sin(a)}`;
    const a = (i * Math.PI) / 6;
    return `M50,50 L${at(a)} L${at(a + Math.PI / 12)} z`;
  });
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <path className="rays" d={rays.join(' ')} />
      <path fill="#ffffff" d={[star(14, 22, 5), star(91, 50, 6), star(8, 82, 6), star(86, 78, 4)].join(' ')} />
    </svg>
  );
}
