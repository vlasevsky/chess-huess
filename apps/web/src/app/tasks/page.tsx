import type { Metadata } from 'next';
import { DailyPuzzleScreen } from '@/features/dailyTasks/DailyPuzzleScreen';

export const metadata: Metadata = {
  title: 'Ежедневная задача',
  description: 'Одна шахматная задача в день: выберите уровень и найдите лучший ход.',
};

export default function TasksPage() {
  return <DailyPuzzleScreen />;
}
