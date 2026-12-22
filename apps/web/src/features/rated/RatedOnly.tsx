'use client';

import type { ReactNode } from 'react';
import { useRatedEnabled } from './useRatedEnabled';

/** Текст, который появляется вместе с рейтинговым режимом. */
export function RatedOnly({ children }: { children: ReactNode }) {
  return useRatedEnabled() ? children : null;
}
