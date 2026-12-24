import type { Metadata } from 'next';
import { LocalGame } from '@/features/local/LocalGame';

export const metadata: Metadata = {
  title: 'Pass & Play',
  description: 'Chess for two on one device, with clocks and a game review.',
};

export default function LocalGamePage() {
  return <LocalGame />;
}
