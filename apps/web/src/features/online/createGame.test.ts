import { beforeEach, expect, it, vi } from 'vitest';

const createOnline = vi.hoisted(() => vi.fn());
vi.mock('@/features/profile/sync', () => ({ syncProfile: async () => {} }));
vi.mock('./api', async (original) => ({ ...(await original<typeof import('./api')>()), api: { createOnline } }));

import { ApiRequestError } from './api';
import { createOnlineGame } from './createGame';

const TC = { initialSec: 300, incrementSec: 0 };
beforeEach(() => createOnline.mockReset());

it('ошибка — по-русски, повтор снова уходит на сервер', async () => {
  createOnline.mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'));
  createOnline.mockRejectedValueOnce(new ApiRequestError(429, 'too_many_requests', 'Too many requests', 60));
  expect(await createOnlineGame('w', TC)).toEqual({ ok: false, error: 'Сервер недоступен. Проверьте интернет и попробуйте ещё раз.' });
  expect(await createOnlineGame('w', TC)).toMatchObject({ ok: false, error: expect.stringContaining('Слишком много попыток') });
  createOnline.mockResolvedValue({ id: 'g1' });
  expect(await createOnlineGame('w', TC)).toEqual({ ok: true, id: 'g1' });
});
