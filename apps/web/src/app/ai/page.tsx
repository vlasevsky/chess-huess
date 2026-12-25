import type { Metadata } from 'next';
import { AiGame } from '@/features/ai/AiGame';

export const metadata: Metadata = {
  title: 'Против ИИ',
  description: 'Сыграйте в шахматы с одним из пяти монстров прямо в браузере.',
};

export default function AiGamePage() {
  return <AiGame />;
}
