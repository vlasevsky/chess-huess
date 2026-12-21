/** Google Identity Services: кнопка Google отдаёт ID-токен, его проверяет наш сервер (контракт §3). */

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '';
const SCRIPT = 'https://accounts.google.com/gsi/client';

/** Без client ID кнопку не показываем. */
export const googleEnabled = CLIENT_ID !== '';

interface GoogleId {
  initialize: (o: {
    client_id: string;
    callback: (r: { credential: string }) => void;
    ux_mode: 'popup';
    use_fedcm_for_button: boolean;
  }) => void;
  renderButton: (el: HTMLElement, o: Record<string, string | number>) => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let loading: Promise<GoogleId> | null = null;
let onCredential: (idToken: string) => void = () => {};

function load(): Promise<GoogleId> {
  loading ??= new Promise<GoogleId>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    const fail = () => {
      script.remove();
      loading = null; // следующая попытка загрузит скрипт заново
      reject(new Error('Google Identity Services не загрузился'));
    };
    script.onerror = fail;
    script.onload = () => {
      const id = window.google?.accounts.id;
      if (!id) return fail();
      id.initialize({
        client_id: CLIENT_ID,
        callback: (r) => onCredential(r.credential),
        ux_mode: 'popup',
        use_fedcm_for_button: true,
      });
      resolve(id);
    };
    document.head.append(script);
  });
  return loading;
}

/** Рисует кнопку Google в `el`. Кнопка на экране одна, поэтому и получатель токена один. */
export async function renderGoogleButton(el: HTMLElement, callback: (idToken: string) => void): Promise<void> {
  const id = await load();
  if (!el.isConnected) return;
  onCredential = callback;
  el.replaceChildren();
  id.renderButton(el, {
    type: 'standard',
    theme: 'outline',
    size: 'large',
    text: 'continue_with',
    shape: 'pill',
    locale: 'ru',
    width: Math.min(400, Math.max(200, Math.floor(el.clientWidth))),
  });
}
