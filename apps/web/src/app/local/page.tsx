import type { Metadata } from 'next';
import { LocalGame } from '@/features/local/LocalGame';

export const metadata: Metadata = {
  title: 'Вдвоём на одном экране',
  description: 'Шахматная партия на двоих за одним устройством с часами и разбором.',
};

export default function LocalGamePage() {
  return <LocalGame />;
}
