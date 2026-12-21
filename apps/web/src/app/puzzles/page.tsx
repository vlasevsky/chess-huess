import type { Metadata } from 'next';
import { PuzzlesScreen } from '@/features/puzzles/PuzzlesScreen';

export const metadata: Metadata = {
  title: 'Мои задачи',
};

export default function PuzzlesPage() {
  return <PuzzlesScreen />;
}
