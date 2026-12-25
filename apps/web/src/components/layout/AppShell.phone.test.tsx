import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ai' }));

import { useAccountDialog } from '@/features/account/accountDialog';
import { AppShell } from './AppShell';
import { PHONE_QUERY } from './usePhone';

const media = (phone: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && query === PHONE_QUERY, addEventListener: vi.fn(), removeEventListener: vi.fn() }));

beforeEach(() => localStorage.clear());
afterEach(() => {
  act(() => useAccountDialog.getState().close());
  vi.unstubAllGlobals();
});

/** Вход открывают и там, где плашки гостя нет: в партии на телефоне из магазина мозгов (CHE-261). */
it.each([
  ['на телефоне', true],
  ['на компьютере', false],
])('окно входа одно: %s', (_, phone) => {
  media(phone);
  render(<AppShell board={null} panel={null} panelLabel="Партия" phone={{ view: 'match', title: 'Против ИИ' }} />);
  act(() => useAccountDialog.getState().openAuth('login'));
  expect(screen.getAllByRole('dialog', { name: 'Войти' })).toHaveLength(1);
});
