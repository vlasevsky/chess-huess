import { describe, expect, it } from 'vitest';
import { inviteShareText, telegramShareUrl, whatsappShareUrl } from './inviteShare';

describe('inviteShare (CHE-128)', () => {
  it('формирует корректные ссылки для Telegram и WhatsApp с готовым текстом', () => {
    const link = 'https://chess-huess.vercel.app/play/g1?code=abc12345';
    const text = inviteShareText('5+0');
    expect(text).toContain('5+0');
    expect(text).toContain('Chess-Huess');

    const tg = telegramShareUrl(link, text);
    expect(tg).toContain('https://t.me/share/url?url=');
    expect(tg).toContain(encodeURIComponent(link));
    expect(tg).toContain(encodeURIComponent(text));

    const wa = whatsappShareUrl(link, text);
    expect(wa).toContain('https://wa.me/?text=');
    expect(wa).toContain(encodeURIComponent(`${text} ${link}`));
  });
});
