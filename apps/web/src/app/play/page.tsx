import type { Metadata } from 'next';
import { CreateGame } from '@/features/online/CreateGame';

export const metadata: Metadata = {
  title: 'С другом по ссылке',
  description: 'Создайте приватную партию и отправьте ссылку другу.',
};

export default function PlayPage() {
  return <CreateGame />;
}
