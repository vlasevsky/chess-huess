import type { Metadata } from 'next';
import { CreateGame } from '@/features/online/CreateGame';

export const metadata: Metadata = {
  title: 'Игра с другом',
  description: 'Создайте партию и отправьте ссылку другу.',
};

export default function PlayPage() {
  return <CreateGame />;
}
