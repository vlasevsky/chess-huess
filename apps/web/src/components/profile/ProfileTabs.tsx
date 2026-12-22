import Link from 'next/link';

const TABS = [
  { id: 'games', href: '/profile', label: 'Партии' },
  { id: 'friends', href: '/friends', label: 'Друзья' },
  { id: 'account', href: '/profile/account', label: 'Аккаунт' },
] as const;

/** Разделы кабинета игрока. Каждый — своя страница, поэтому это ссылки, а не вкладки. */
export function ProfileTabs({ current }: { current: (typeof TABS)[number]['id'] }) {
  return (
    <nav className="profile-tabs" aria-label="Кабинет игрока">
      {TABS.map((t) => (
        <Link key={t.id} href={t.href} aria-current={t.id === current ? 'page' : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
