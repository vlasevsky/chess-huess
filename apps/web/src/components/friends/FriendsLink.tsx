'use client';

import Link from 'next/link';
import { FriendsIcon } from '@/components/ui/icons';
import { useFriends } from '@/features/friends/friendStore';

/** Друзья в шапке; на значке — сколько заявок ждёт ответа. */
export function FriendsLink() {
  const count = useFriends((s) => s.data.incoming.length);
  const label = count > 0 ? `Друзья, новых заявок: ${count}` : 'Друзья';
  return (
    <Link className="sound-btn friends-link" href="/friends" aria-label={label} title={label}>
      <FriendsIcon size={20} />
      {count > 0 && (
        <span className="badge-count" aria-hidden>
          {count > 9 ? '9+' : count}
        </span>
      )}
    </Link>
  );
}
