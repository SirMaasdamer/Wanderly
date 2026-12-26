// „Co nowego”: komunikat przy pierwszym uruchomieniu po aktualizacji i lista w Koncie.
// TYLKO istotne zmiany: nowa funkcja albo coś, co zmieniło miejsce lub działanie. Drobne poprawki, wygląd i błędy nie dostają wpisu.
// d – data publikacji (czas polski, nowsza niż poprzednie wpisy), i – ikona, t – tytuł, x – jedno-dwa zdania, go – zakładka wyjazdu do otwarcia.
import { S, LS, esc, me, sheet, closeAll, go } from './app.js';
import { sortTrips, unseenNews } from './logic.js';

const CHANGES = [
  { d: '2026-12-26T22:23', i: '🧭', t: 'Plan jest teraz na dolnym pasku', x: 'Rozliczenie „kto komu ile” znajdziesz w Kosztach, a ekipę i zaproszenia na Pulpicie.', go: 'plan' },
  { d: '2026-12-26T22:22', i: '🏠', t: 'Pulpit zmienia się razem z wyjazdem', x: 'Przed wyjazdem pokazuje, co jeszcze załatwić, w trakcie dzisiejszy plan i wydatki, a po powrocie rozliczenie.', go: '' },
  { d: '2026-12-26T22:21', i: '📶', t: 'Działa od razu przy słabym zasięgu', x: 'Wyjazd otwiera się z kopii w telefonie, także bez internetu. Nowe dane doczytują się w tle.' },
  { d: '2026-12-26T22:20', i: '🗺️', t: 'Mapa na cały ekran', x: 'Stuknij mapę w zakładce Miejsca, żeby ją powiększyć i swobodnie przesuwać.', go: 'miejsca' },
  { d: '2026-12-26T21:38', i: '🍲', t: 'Dania do spróbowania', x: 'Zapisuj, co warto zjeść, i podepnij restauracje, które to polecają. Lista jest w zakładce Miejsca.', go: 'dania' },
];
// testy podstawiają własną listę
const NEWS = window.__news || CHANGES;
const latest = () => NEWS.map(c => c.d).sort().pop() || '';
export const markNewsSeen = () => LS.set('news_seen', latest());

function newsTrip() { return S.trip?.id || sortTrips(S.trips || [])[0]?.id || null; }
const row = c => {
  const body = `<span class="news-i" aria-hidden="true">${c.i}</span><span class="mid"><b>${esc(c.t)}</b><span>${esc(c.x)}</span></span>`;
  return c.go != null && newsTrip() ? `<button type="button" class="news-row" data-act="news-go" data-tab="${c.go}">${body}<em aria-hidden="true">›</em></button>` : `<div class="news-row">${body}</div>`;
};
function newsSheet(list, title, sub) {
  sheet(`<h2 style="margin-bottom:4px">${title}</h2><p class="sub" style="margin:0 0 12px">${sub}</p><div class="news">${list.map(row).join('')}</div>`,
    { foot: `<button class="btn" data-act="sheet-x">${title === 'Co nowego' ? 'Super' : 'Zamknij'}</button>` });
}
// Nowy użytkownik nie dostaje komunikatu, bo dla niego wszystko jest nowe (samouczek na końcu woła markNewsSeen)
export function maybeNews() {
  if (!S.session || document.querySelector('#layer').innerHTML) return;
  if (!LS.get('tour_' + me())) return;
  const list = unseenNews(NEWS, LS.get('news_seen', '')); if (!list.length) return;
  markNewsSeen(); newsSheet(list.slice(0, 6), 'Co nowego', 'Od Twojej ostatniej wizyty w Wanderly:');
}
export const newsActions = {
  'news': () => { markNewsSeen(); newsSheet(unseenNews(NEWS, '').slice(0, 12), 'Ostatnie nowości', 'Najważniejsze zmiany w Wanderly'); },
  'news-go': el => { const id = newsTrip(); closeAll(); if (id) go(`#w/${id}${el.dataset.tab ? '/' + el.dataset.tab : ''}`); },
};
