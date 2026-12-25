import { StateArt } from '@/components/ui/StateArt';

export interface ReviewExit {
  label: string;
  run: () => void;
}

/** «Разбор завершён» на месте карточки хода (CHE-270). Действие — главная кнопка панели. */
export function FinishedCard({ phone = false }: { phone?: boolean }) {
  return (
    <section className={`rv-cur rv-finished${phone ? ' ph-card' : ''}`} role="status" data-testid="review-finished">
      <StateArt name="review" />
      <div>
        <b>Разбор завершён</b>
        <p>Вы посмотрели партию до конца.</p>
      </div>
    </section>
  );
}
