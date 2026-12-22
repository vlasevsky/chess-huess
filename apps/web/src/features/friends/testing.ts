import type { Challenge, Friend, FriendsState, PlayerInfo } from '@chess/contract';

export const player = (id: string, over: Partial<PlayerInfo> = {}): PlayerInfo => ({
  id, username: `user_${id}`, displayName: id.toUpperCase(), avatar: 1, rating: 1200, isGuest: false, ...over,
});
export const friend = (id: string, online = true): Friend => ({ player: player(id), online, since: '2026-12-01T00:00:00Z' });
export const challenge = (id: string, from: string, to: string, over: Partial<Challenge> = {}): Challenge => ({
  id, from: player(from), to: player(to), color: 'w', timeControl: { initialSec: 180, incrementSec: 2 },
  createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 300_000).toISOString(), ...over,
});
export const state = (over: Partial<FriendsState> = {}): FriendsState => ({
  friends: [], incoming: [], outgoing: [], blocked: [], challenges: [], ...over,
});
