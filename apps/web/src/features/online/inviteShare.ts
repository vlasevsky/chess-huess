/** Текст и ссылки для быстрой отправки приглашения в мессенджеры (CHE-128). */
export function inviteShareText(control: string): string {
  return `Сыграем партию в шахматы (${control}) в Chess-Huess!`;
}

export function telegramShareUrl(link: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
}

export function whatsappShareUrl(link: string, text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`;
}
