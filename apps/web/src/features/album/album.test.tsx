import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { AI_LEVELS, AVATAR_IDS } from '@chess/contract';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LeftHud } from '@/components/layout/LeftHud';
import { useAiStore } from '@/features/ai/aiStore';
import { useProfile } from '@/features/profile/profileStore';
import { AI_LEVEL_MONSTER, ALBUM, ALBUM_KEY, monsterImage, SECRET_MONSTERS, silhouetteImage, unlockSecretMonster, useAlbumStore } from './albumStore';

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  useAlbumStore.setState({ owned: [1], unseen: false, open: false });
  useAiStore.getState().toSetup();
});

/** Детский мат белыми: игрок за белых выигрывает у ИИ уровня `level`. */
function winVsAi(level: (typeof AI_LEVELS)[number]) {
  const ai = useAiStore.getState();
  ai.setLevel(level);
  ai.setColorChoice('w');
  ai.setPreset('none');
  ai.start();
  for (const uci of ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7']) useAiStore.getState().move(uci);
}

describe('Альбом монстров (CHE-171)', () => {
  it('20 монстров с номерами 1–20, у каждого есть картинка', () => {
    // Порядок карточек — по номеру (CHE-181).
    expect(ALBUM.map((m) => m.no)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    for (const m of ALBUM) expect(existsSync(join(process.cwd(), 'public', monsterImage(m.no))), m.name).toBe(true);
  });

  it('номера альбома — это AvatarId контракта (CHE-184)', () => {
    expect(ALBUM.map((m) => m.no)).toEqual([...AVATAR_IDS]);
  });

  it('пять уровней ИИ дают пять разных монстров', () => {
    expect(new Set(AI_LEVELS.map((l) => AI_LEVEL_MONSTER[l])).size).toBe(5);
  });

  it('победа над ИИ выдаёт монстра один раз', () => {
    winVsAi(2);
    expect(useAiStore.getState().result).toBe('1-0');
    expect(useAiStore.getState().newMonster).toBe(5);
    expect(useAlbumStore.getState().owned).toEqual([1, 5]);
    winVsAi(2);
    expect(useAiStore.getState().newMonster).toBeNull();
    winVsAi(5);
    expect(useAlbumStore.getState().owned).toEqual([1, 5, 8]);
    expect(JSON.parse(localStorage.getItem(ALBUM_KEY)!).state.owned).toEqual([1, 5, 8]);
  });

  it('Рожок открыт сразу, старые коллекции его получают и ничего не теряют (CHE-181)', async () => {
    expect(useAlbumStore.getInitialState().owned).toEqual([1]);
    localStorage.setItem(ALBUM_KEY, JSON.stringify({ state: { owned: [5, 8], unseen: true }, version: 1 }));
    await useAlbumStore.persist.rehydrate();
    expect(useAlbumStore.getState()).toMatchObject({ owned: [1, 5, 8], unseen: true });
  });

  it('7 открытых с условием, 12 секретных с силуэтом, Рожок стартовый (CHE-204)', () => {
    expect(ALBUM.filter((m) => m.how).map((m) => m.no)).toEqual([4, 5, 6, 7, 8, 10, 18]);
    expect(SECRET_MONSTERS.map((m) => m.name).sort()).toEqual(
      ['Кепка', 'Слизняк', 'Грибок', 'Пончик', 'Сквиш', 'Клык', 'Няша', 'Ворчун', 'Спарк', 'Капитан', 'Космо', 'Астро'].sort(),
    );
    for (const m of SECRET_MONSTERS) expect(existsSync(join(process.cwd(), 'public', silhouetteImage(m.no))), m.name).toBe(true);
  });

  it('секретный монстр не повторяется: 12 наград — 12 разных, дальше ничего', () => {
    const got = Array.from({ length: 12 }, () => unlockSecretMonster()?.no);
    expect(new Set(got)).toEqual(new Set(SECRET_MONSTERS.map((m) => m.no)));
    expect(unlockSecretMonster()).toBeNull();
    expect(useAlbumStore.getState().owned).toHaveLength(13);
  });

  it('Огонёк: победа с «Блестящим» ходом открывает его один раз, поражение и идущая партия — нет', () => {
    const found = () => useAiStore.getState().brilliantFound();
    useAiStore.getState().setColorChoice('w');
    useAiStore.getState().start();
    found();
    useAiStore.getState().resign();
    found();
    expect(useAlbumStore.getState().owned).toEqual([1]);
    winVsAi(1);
    found();
    expect(useAiStore.getState().brilliantMonster).toBe(18);
    expect(useAlbumStore.getState().owned).toEqual([1, 4, 18]);
    winVsAi(1);
    found();
    expect(useAiStore.getState().brilliantMonster).toBeNull();
  });

  it('закрытые карточки: открытый монстр показывает условие, секретный — силуэт и «???»', () => {
    useAlbumStore.setState({ owned: [1, 4], open: true });
    render(<LeftHud />);
    expect(screen.getByTestId('album-10').textContent).toContain('Ушастик');
    expect(screen.getByTestId('album-10').textContent).toContain('Сыграйте с другом по ссылке');
    expect(screen.getByTestId('album-4').textContent).not.toContain('Победите Пупсика');
    const secret = screen.getByTestId('album-3');
    expect(secret.textContent).toContain('???');
    expect(secret.textContent).not.toContain('Кепка');
    expect(secret.querySelector('img')!.getAttribute('src')).toBe(silhouetteImage(3));
    expect(screen.getByText('Секретные монстры прячутся в подарке дня, сложных задачах и магазине мозгов')).toBeTruthy();
  });

  it('состояние карточки написано словами: аватар, открыт, условие, секретный (CHE-296)', () => {
    act(() => useProfile.setState({ avatar: 4 }));
    useAlbumStore.setState({ owned: [1, 4], open: true });
    render(<LeftHud />);
    const text = (no: number) => screen.getByTestId(`album-${no}`).textContent;
    expect(text(4)).toBe('Малыш★Ваш аватар');
    expect(text(1)).toBe('Рожок★✓ Открыт');
    expect(text(5)).toBe('#05ЗнайкаПобедите Знайку');
    expect(text(3)).toBe('#03???Секретный');
    act(() => useProfile.setState({ avatar: 1 }));
    expect(text(4)).toBe('Малыш★✓ Открыт');
    expect(text(1)).toBe('Рожок★Ваш аватар');
  });

  it('секрет не раскрыт в разметке: ни имени, ни редкости, ни картинки (CHE-296)', () => {
    act(() => useProfile.setState({ avatar: 1 }));
    useAlbumStore.setState({ owned: [1], open: true });
    render(<LeftHud />);
    for (const m of SECRET_MONSTERS) {
      const html = screen.getByTestId(`album-${m.no}`).outerHTML;
      for (const secret of [m.name, 'Редкость', monsterImage(m.no)]) expect(html, `${m.no}`).not.toContain(secret);
    }
  });

  it('подсказка про секретных пропадает, когда все секретные найдены (CHE-296)', () => {
    useAlbumStore.setState({ owned: [1, ...SECRET_MONSTERS.map((m) => m.no)], open: true });
    render(<LeftHud />);
    expect(screen.queryByText(/Секретные монстры прячутся/)).toBeNull();
    expect(screen.queryByText('???')).toBeNull();
  });

  it('поражение монстра не даёт', () => {
    useAiStore.getState().setColorChoice('w');
    useAiStore.getState().start();
    useAiStore.getState().resign();
    expect(useAlbumStore.getState().owned).toEqual([1]);
    expect(useAiStore.getState().newMonster).toBeNull();
  });

  it('кнопка открывает альбом и снимает точку; полученные открыты, остальные под вопросом', () => {
    useAlbumStore.setState({ owned: [4, 8], unseen: true });
    render(<LeftHud />);
    expect(screen.getByLabelText('Новый монстр')).toBeTruthy();
    act(() => screen.getByTestId('hud-album-btn').click());
    expect(screen.queryByLabelText('Новый монстр')).toBeNull();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('10');
    expect(screen.getByRole('img', { name: 'Собрано: 2 / 20 • Осталось найти: 18' })).toBeTruthy();
    expect(screen.getAllByAltText('Ещё не найден')).toHaveLength(18);
    const header = document.querySelector('.album-head img')!.getAttribute('src')!;
    expect(existsSync(join(process.cwd(), 'public', header))).toBe(true);
    expect(screen.getByTestId('album-8').querySelector('img')!.getAttribute('src')).toBe(monsterImage(8));
    fireEvent.keyDown(screen.getByTestId('album-modal'), { key: 'Escape' });
    expect(screen.queryByTestId('album-modal')).toBeNull();
  });
});
