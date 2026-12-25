import { beforeEach, expect, it, vi } from 'vitest';

const createOnline = vi.hoisted(() => vi.fn());
vi.mock('@/features/profile/sync', () => ({ syncProfile: async () => {} }));
vi.mock('./api', async (original) => ({ ...(await original<typeof import('./api')>()), api: { createOnline } }));

import { ApiRequestError } from './api';
import { createOnlineGame } from './createGame';

const TC = { initialSec: 300, incrementSec: 0 };
beforeEach(() => createOnline.mockReset());

it('двойное нажатие и повтор до ответа — один запрос и одна партия, потом партия новая (CHE-265)', async () => {
  let answer!: (g: { id: string }) => void;
  createOnline.mockImplementationOnce(() => new Promise((r) => (answer = r)));
  const presses = [createOnlineGame('w', TC), createOnlineGame('w', { ...TC })];
  await vi.waitFor(() => expect(createOnline).toHaveBeenCalled());
  answer({ id: 'g1' });
  expect(await Promise.all(presses)).toEqual([{ ok: true, id: 'g1' }, { ok: true, id: 'g1' }]);
  expect(createOnline).toHaveBeenCalledTimes(1);

  createOnline.mockResolvedValue({ id: 'g2' });
  expect(await createOnlineGame('w', TC)).toEqual({ ok: true, id: 'g2' });
});

it('другие настройки — другая партия, её не блокируем', async () => {
  createOnline.mockImplementation(async (color: string) => ({ id: color }));
  expect(await Promise.all([createOnlineGame('w', TC), createOnlineGame('b', TC)])).toEqual([
    { ok: true, id: 'w' },
    { ok: true, id: 'b' },
  ]);
});

it('ошибка — по-русски, повтор снова уходит на сервер', async () => {
  createOnline.mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'));
  createOnline.mockRejectedValueOnce(new ApiRequestError(429, 'too_many_requests', 'Too many requests', 60));
  expect(await createOnlineGame('w', TC)).toEqual({ ok: false, error: 'Сервер недоступен. Проверьте интернет и попробуйте ещё раз.' });
  expect(await createOnlineGame('w', TC)).toMatchObject({ ok: false, error: expect.stringContaining('Слишком много попыток') });
  createOnline.mockResolvedValue({ id: 'g1' });
  expect(await createOnlineGame('w', TC)).toEqual({ ok: true, id: 'g1' });
});
