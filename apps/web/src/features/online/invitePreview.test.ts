import type { InvitePreview } from '@chess/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
import { fetchInvite, inviteTexts } from './invitePreview';

const invite: InvitePreview = {
  gameId: 'g1',
  status: 'waiting',
  creator: { id: 'u1', username: 'boris', displayName: 'Boris', avatar: 1, rating: 1200, isGuest: false },
  creatorColor: 'w',
  timeControl: { initialSec: 300, incrementSec: 0 },
};
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const serve = (body: unknown, status = 200) =>
  fetchMock.mockImplementation(async (url) =>
    url.endsWith('/auth/guest') ? Response.json({ accessToken: 't1' }) : Response.json(body, { status }),
  );

beforeEach(() => void vi.stubGlobal('fetch', fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('превью приглашения (CHE-241)', () => {
  it('ник, контроль и цвет приглашённого', () => {
    expect(inviteTexts(invite)).toEqual({
      title: 'Boris challenges you to a game of chess!',
      description: '5+0 · You play Black · Tap to join — no sign-up needed.',
    });
    expect(inviteTexts({ ...invite, creatorColor: 'b', timeControl: null }).description).toBe(
      'No time limit · You play White · Tap to join — no sign-up needed.',
    );
  });

  it('читает приглашение с гостевым токеном', async () => {
    serve(invite);
    await expect(fetchInvite('g1', 'abc')).resolves.toEqual(invite);
    const [url, init] = fetchMock.mock.calls[1]!;
    expect(url).toMatch(/\/games\/g1\/invite\?code=abc$/);
    expect(init?.headers).toEqual({ Authorization: 'Bearer t1' });
  });

  it('неверный код, начатая партия и упавший сервер — общий текст без ника', async () => {
    serve({}, 404);
    await expect(fetchInvite('g1', 'bad')).resolves.toBeNull();
    serve({ ...invite, status: 'active' });
    await expect(fetchInvite('g1', 'abc')).resolves.toBeNull();
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(fetchInvite('g1', 'abc')).resolves.toBeNull();
    expect(inviteTexts(null).title).toBe("You're invited to a game of chess!");
  });
});
