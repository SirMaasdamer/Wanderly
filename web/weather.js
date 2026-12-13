// Pogoda z Open-Meteo (bez klucza): prognoza do 16 dni, a dla dalszych terminów pogoda z tych samych dni rok wcześniej.
import { S, LS, esc, destCenter, dayNo } from './app.js';
import { weatherInfo, forecastByDay, lastYearSummary, shiftYear, isoDate, parseDate } from './logic.js';

const HOURS3 = 3 * 3600e3;

// Środek wyjazdu: średnia z miejsc z mapy, inaczej położenie celu podróży
export async function tripCoords() {
  const pts = S.places.filter(p => p.lat != null);
  if (pts.length) return { lat: pts.reduce((s, p) => s + p.lat, 0) / pts.length, lng: pts.reduce((s, p) => s + p.lng, 0) / pts.length };
  try { return await destCenter(); } catch { return null; }
}

export async function loadWeather() {
  const t = S.trip; if (!t) return null;
  const key = 'wx_' + t.id, c = LS.get(key);
  if (c && Date.now() - c.at < HOURS3 && c.dest === (t.destination || '') && c.start === t.start_date) return (S.weather = c);
  if (!navigator.onLine) return (S.weather = c || null);
  const at = await tripCoords();
  if (!at) return (S.weather = null);
  const q = `latitude=${at.lat.toFixed(3)}&longitude=${at.lng.toFixed(3)}&timezone=auto`;
  const out = { at: Date.now(), dest: t.destination || '', start: t.start_date, byDay: {}, lastYear: null };
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=16`);
    if (r.ok) out.byDay = forecastByDay((await r.json()).daily);
  } catch {}
  const start = parseDate(t.start_date), end = parseDate(t.end_date) || start;
  const lastKnown = Object.keys(out.byDay).sort().pop();
  if (start && (!lastKnown || t.start_date > lastKnown)) {
    try {
      const a = shiftYear(isoDate(start)), b = shiftYear(isoDate(end));
      const r = await fetch(`https://archive-api.open-meteo.com/v1/archive?${q}&start_date=${a}&end_date=${b}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum`);
      if (r.ok) out.lastYear = lastYearSummary((await r.json()).daily);
    } catch {}
  }
  LS.set(key, out);
  return (S.weather = out);
}

export function weatherPill(day) {
  const w = S.weather?.byDay?.[day]; if (!w) return '';
  const i = weatherInfo(w.code);
  return `<span class="wx-pill" title="${esc(i.text)}">${i.icon} ${w.max}° / ${w.min}°${w.rain != null && w.rain >= 30 ? ` · 💧${w.rain}%` : ''}</span>`;
}

export function weatherCard() {
  const w = S.weather, t = S.trip; if (!w || !t) return '';
  const today = isoDate(new Date());
  let days = Object.keys(w.byDay).filter(d => (!t.start_date || d >= t.start_date) && (!t.end_date || d <= t.end_date)).sort();
  const during = t.start_date && today >= t.start_date && (!t.end_date || today <= t.end_date);
  let title = 'Pogoda na wyjeździe';
  if (!days.length && !t.start_date) { days = Object.keys(w.byDay).sort().slice(0, 7); title = 'Pogoda w ' + (t.destination || 'miejscu wyjazdu'); }
  if (days.length) {
    return `<div class="card wx"><div class="card-h">${esc(title)} <small>${during ? 'na żywo' : 'prognoza'}</small></div>
      <div class="wx-row">${days.slice(0, 16).map(d => { const x = w.byDay[d], i = weatherInfo(x.code), n = dayNo(d);
        return `<div class="wx-day ${d === today ? 'today' : ''}"><small>${n ? 'D' + n : esc(d.slice(8) + '.' + d.slice(5, 7))}</small><span title="${esc(i.text)}">${i.icon}</span>
          <b>${x.max}°</b><small>${x.min}°</small>${x.rain != null && x.rain >= 30 ? `<em>💧${x.rain}%</em>` : ''}</div>`; }).join('')}</div></div>`;
  }
  if (w.lastYear) {
    const y = w.lastYear;
    return `<div class="card wx"><div class="card-h">Pogoda na wyjeździe <small>rok temu</small></div>
      <p class="wx-ly">W tych samych dniach rok temu: średnio <b>${y.max}°</b> w dzień i <b>${y.min}°</b> w nocy,
        ${y.rainyDays ? `deszcz w ${y.rainyDays} z ${y.days} dni` : 'bez deszczu'}.</p>
      <p class="sub" style="margin:0">Prognoza pojawi się ok. 2 tygodnie przed wyjazdem.</p></div>`;
  }
  return '';
}
