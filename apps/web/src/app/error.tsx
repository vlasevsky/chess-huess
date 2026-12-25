'use client';

import { Crash } from '@/components/layout/Crash';

/** Экран упал: вместо английского сообщения Next.js — наше (CHE-276). */
export default function ErrorPage({ retry }: { retry: () => void }) {
  return <Crash onRetry={retry} />;
}
