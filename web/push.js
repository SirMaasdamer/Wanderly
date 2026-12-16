// Powiadomienia push: włączanie na tym urządzeniu, test i wyłączanie. Wysyła je funkcja serwerowa daily-push.
import { sb, $, esc, toast, authError } from './app.js';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const keyBytes = k => Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((k.length + 3) % 4)), c => c.charCodeAt(0));

async function currentSub() {
  if (!supported()) return null;
  const reg = await navigator.serviceWorker.getRegistration(); if (!reg) return null;
  return reg.pushManager.getSubscription();
}
export async function pushSection() {
  const box = $('#push-box'); if (!box) return;
  let html;
  if (ios() && !standalone()) html = `<p class="sub" style="margin:0">Na iPhonie powiadomienia działają tylko w aplikacji dodanej do ekranu początkowego: w Safari stuknij Udostępnij → „Do ekranu początkowego”, otwórz Wanderly z ikony i włącz je tutaj.</p>`;
  else if (!supported()) html = '<p class="sub" style="margin:0">Ta przeglądarka nie obsługuje powiadomień.</p>';
  else if (Notification.permission === 'denied') html = '<p class="sub" style="margin:0">Powiadomienia są zablokowane w ustawieniach telefonu dla Wanderly. Odblokuj je tam i wróć tutaj.</p>';
  else {
    const sub = await currentSub();
    html = sub ? `<p class="sub" style="margin:0 0 10px">Włączone na tym urządzeniu. Codziennie rano przypomnimy o biletach, terminach i planie dnia.</p>
        <div class="row2"><button class="btn small ghost" data-act="push-test">Wyślij test</button><button class="btn small danger" data-act="push-off">Wyłącz</button></div>`
      : `<p class="sub" style="margin:0 0 10px">Rano przypomnimy o biletach na dziś i jutro, terminach zadań i planie dnia.</p>
        <button class="btn small" data-act="push-on">Włącz powiadomienia</button>`;
  }
  box.innerHTML = `<div class="card-h">🔔 Powiadomienia</div>${html}`;
}
export const pushActions = {
  'push-on': async el => {
    el.disabled = true;
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { toast('Bez zgody na powiadomienia nie da się ich włączyć.'); return pushSection(); }
      const { data, error } = await sb.functions.invoke('daily-push', { body: { mode: 'key' } });
      if (error || !data?.key) throw error || new Error('Brak klucza');
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(data.key) });
      const j = sub.toJSON();
      const r = await sb.rpc('save_push_subscription', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
      if (r.error) throw r.error;
      toast('Powiadomienia włączone');
    } catch (e) { toast('Nie udało się włączyć: ' + authError(e), 4000); }
    pushSection();
  },
  'push-test': async el => {
    el.disabled = true;
    const { data, error } = await sb.functions.invoke('daily-push', { body: { mode: 'test' } });
    el.disabled = false;
    if (error?.context?.status === 429) toast('Test można wysłać raz na minutę.');
    else if (error || !data?.sent) toast('Nie udało się wysłać testu. Spróbuj wyłączyć i włączyć powiadomienia.', 4000);
    else toast('Wysłano. Powiadomienie powinno zaraz się pojawić.');
  },
  'push-off': async el => {
    el.disabled = true;
    const sub = await currentSub();
    if (sub) { await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe().catch(() => {}); }
    toast('Powiadomienia wyłączone'); pushSection();
  },
};
