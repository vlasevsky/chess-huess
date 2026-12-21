import type { Metadata } from 'next';
import { HistoryScreen } from '@/features/history/HistoryScreen';

export const metadata: Metadata = {
  title: 'История партий',
};

export default function HistoryPage() {
  return <HistoryScreen />;
}
