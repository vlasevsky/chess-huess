import type { Metadata } from 'next';
import { FriendsScreen } from '@/features/friends/FriendsScreen';

export const metadata: Metadata = {
  title: 'Друзья',
};

export default function FriendsPage() {
  return <FriendsScreen />;
}
