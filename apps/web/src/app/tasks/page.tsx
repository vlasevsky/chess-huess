import type { Metadata } from 'next';
import { DailyPuzzleScreen } from '@/features/dailyTasks/DailyPuzzleScreen';

export const metadata: Metadata = {
  title: 'Задача дня',
  description: 'Одна шахматная задача в день: выберите сложность и найдите лучший ход.',
};

export default function TasksPage() {
  return <DailyPuzzleScreen />;
}
