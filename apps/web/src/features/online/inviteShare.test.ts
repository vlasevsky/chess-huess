import { describe, expect, it } from 'vitest';
import { INVITE_SHARE_TEXT, telegramShareUrl, whatsappShareUrl } from './inviteShare';

describe('inviteShare (CHE-128, CHE-241)', () => {
  it('формирует корректные ссылки для Telegram и WhatsApp с готовым текстом', () => {
    const link = 'https://example.com/play/g1?code=abc12345';
    expect(INVITE_SHARE_TEXT).toBe("Let's play chess on ChessBerry! ♟🍓");

    const tg = new URL(telegramShareUrl(link, INVITE_SHARE_TEXT));
    expect(tg.origin + tg.pathname).toBe('https://t.me/share/url');
    expect(tg.searchParams.get('url')).toBe(link);
    expect(tg.searchParams.get('text')).toBe(INVITE_SHARE_TEXT);

    const wa = new URL(whatsappShareUrl(link, INVITE_SHARE_TEXT));
    expect(wa.origin).toBe('https://wa.me');
    expect(wa.searchParams.get('text')).toBe(`Let's play chess on ChessBerry! ♟🍓 ${link}`);
  });
});
