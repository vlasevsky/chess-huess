'use client';

import { Crash } from '@/components/layout/Crash';

/** Экран упал: вместо английского сообщения Next.js — наше (CHE-276). */
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <Crash onRetry={reset} />;
}
