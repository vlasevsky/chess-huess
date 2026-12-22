import type { Metadata } from 'next';
import { AccountScreen } from '@/features/account/AccountScreen';

export const metadata: Metadata = {
  title: 'Аккаунт и приватность',
};

export default function AccountPage() {
  return <AccountScreen />;
}
