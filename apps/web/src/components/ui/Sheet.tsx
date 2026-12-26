'use client';

import type { ReactNode } from 'react';
import { Modal, ModalClose, ModalTitle } from './Modal';

/**
 * Меню снизу на телефоне (CHE-245): общее окно, прижатое к нижнему краю.
 * `pinned` — под заголовком, при прокрутке меню остаётся на месте (часы, CHE-283).
 */
export function Sheet({ title, onClose, pinned, children }: { title: string; onClose: () => void; pinned?: ReactNode; children: ReactNode }) {
  return (
    <Modal className="ph-sheet" scrimClassName="ph-scrim" onClose={onClose}>
      <div className="ph-sheet-top">
        <header className="ph-sheet-head">
          <ModalTitle className="">{title}</ModalTitle>
          <ModalClose className="ph-head-btn" />
        </header>
        {pinned}
      </div>
      {children}
    </Modal>
  );
}
