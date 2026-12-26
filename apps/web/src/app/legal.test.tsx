import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CONTACT_EMAIL } from '@/features/about/brand';
import PrivacyPage from './privacy/page';
import TermsPage from './terms/page';

describe('Политика и условия', () => {
  it('политика описывает данные Google, удаление и даёт контакт', () => {
    render(<PrivacyPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Политика конфиденциальности' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Вход через Google' })).toBeInTheDocument();
    expect(screen.getByText(/Имя и фото не сохраняем/)).toBeInTheDocument();
    expect(screen.getByText(/альбома монстров/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /как их удалить/ })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: CONTACT_EMAIL })[0]).toHaveAttribute('href', `mailto:${CONTACT_EMAIL}`);
    expect(screen.getByRole('link', { name: 'условия использования' })).toHaveAttribute('href', '/terms');
  });

  it('условия ведут на политику и дают контакт', () => {
    render(<TermsPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Условия использования' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'политике конфиденциальности' })).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: CONTACT_EMAIL })).toBeInTheDocument();
    expect(screen.getByText(/скины доски, фигур и фонов, а также на открытие случайного монстра/)).toBeInTheDocument();
  });
});
