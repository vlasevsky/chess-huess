import type { Metadata } from 'next';
import { CreateGame } from '@/features/online/CreateGame';

export const metadata: Metadata = {
  title: 'Play with a Friend',
  description: 'Create a private game and send the link to a friend.',
};

export default function PlayPage() {
  return <CreateGame />;
}
