import type { Metadata } from 'next';
import { AiGame } from '@/features/ai/AiGame';

export const metadata: Metadata = {
  title: 'Против ИИ',
  description: 'Партия против шахматного движка в браузере с выбором сложности.',
};

export default function AiGamePage() {
  return <AiGame />;
}
