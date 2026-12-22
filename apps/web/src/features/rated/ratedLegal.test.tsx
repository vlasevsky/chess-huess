import { act, render, screen } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ config: vi.fn() }));
vi.mock('@/features/online/api', async (original) => ({ ...(await original<object>()), api }));

import AboutPage from '@/app/about/page';
import PrivacyPage from '@/app/privacy/page';
import TermsPage from '@/app/terms/page';
import { useRated } from './ratedStore';

const open = async (page: React.ReactNode, rated: boolean) => {
  api.config.mockResolvedValue({ rated });
  render(page);
  await act(async () => {});
};

beforeEach(() => {
  localStorage.clear();
  useRated.setState({ enabled: false });
});

describe('Рейтинговая игра в условиях и политике', () => {
  it('режим включён: про ИИ-игроков и рейтинг сказано прямо', async () => {
    await open(<TermsPage />, true);
    expect(screen.getByRole('heading', { name: 'Рейтинговые партии' }).nextElementSibling).toHaveTextContent(
      'В рейтинговом режиме соперником может быть ИИ-игрок клуба, если живого соперника с близким рейтингом сейчас нет. ' +
        'Партии с ИИ-игроками идут на рейтинг так же, как с людьми. ' +
        'Кнопка «Проверка хода» в рейтинговых партиях разрешена, другие шахматные программы — нет.',
    );
    await open(<PrivacyPage />, true);
    expect(screen.getByText(/сервер хранит ваш рейтинг и то, как он изменился/)).toHaveTextContent(
      'Рейтинг видят соперник',
    );
  });

  it('движок ИИ-игроков назван в «О проекте» только вместе с режимом', async () => {
    await open(<AboutPage />, false);
    expect(screen.queryByText(/За ИИ-игроков/)).toBeNull();
    await open(<AboutPage />, true);
    expect(screen.getAllByRole('link', { name: 'его исходники' })[0]).toHaveAttribute(
      'href',
      'https://github.com/official-stockfish/Stockfish/tree/sf_11',
    );
  });

  it('режим выключен: раздела нет', async () => {
    await open(<TermsPage />, false);
    await open(<PrivacyPage />, false);
    expect(screen.queryByText('Рейтинговые партии')).toBeNull();
    expect(screen.queryByText(/как он изменился/)).toBeNull();
    expect(screen.getByRole('heading', { name: 'Мозги' })).toBeInTheDocument();
  });

  it('сайт нигде не обещает только живых соперников', () => {
    const root = join(process.cwd(), 'src');
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
      (f) => /\.tsx?$/.test(f) && !f.includes('.test.'),
    );
    const promise = /только (с )?живы|только (с )?(реальн|настоящ)\S* (люд|игрок|соперник)|реальные люди|без ботов/i;
    expect(files.filter((f) => promise.test(readFileSync(join(root, f), 'utf8')))).toEqual([]);
  });
});
