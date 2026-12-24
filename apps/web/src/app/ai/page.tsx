import type { Metadata } from 'next';
import { AiGame } from '@/features/ai/AiGame';

export const metadata: Metadata = {
  title: 'Play vs AI',
  description: 'Play chess against five monster bots, right in your browser.',
};

export default function AiGamePage() {
  return <AiGame />;
}
