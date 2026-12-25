import type { Metadata } from 'next';
import { ProfileScreen } from '@/features/history/ProfileScreen';

export const metadata: Metadata = {
  title: 'Профиль',
};

export default function ProfilePage() {
  return <ProfileScreen />;
}
