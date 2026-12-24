import type { Metadata } from 'next';
import { DailyPuzzleScreen } from '@/features/dailyTasks/DailyPuzzleScreen';

export const metadata: Metadata = {
  title: 'Daily Puzzle',
  description: 'One chess puzzle a day: pick your level and find the best move.',
};

export default function TasksPage() {
  return <DailyPuzzleScreen />;
}
