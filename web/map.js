// Prosta mapa bez zewnętrznych bibliotek: kafelki CARTO albo OpenStreetMap, przesuwanie palcem, zoom dwoma palcami,
// podwójne stuknięcie, kółko myszy i przyciski +/−. Pinezki to przyciski z data-id.
// preview: podgląd w treści strony; palec przewija stronę, a nie mapę, stuknięcie w mapę wywołuje onTap (np. pełny ekran).
import { project, unproject, fitView, esc } from './logic.js';

const TILE = 256, MINZ = 2, MAXZ = 18;
// Podkład: CARTO „Voyager” @2x, gdy w config.js jest klucz (window.APP_CONFIG.cartoKey, darmowy z carto.com/basemaps/apikey);
// bez klucza kafelki OpenStreetMap złagodzone filtrem CSS (klasa .osm).
const CARTO_KEY = (window.APP_CONFIG || {}).cartoKey || '';
const tileUrl = CARTO_KEY
  ? (z, x, y) => `https://basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}@2x.png?key=${encodeURIComponent(CARTO_KEY)}`
  : (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

export function createMap(el, { lat = 35.3, lng = 24.5, z = 8, onTap, onMarker, onLocate, onExpand, preview = false } = {}) {
  el.classList.add('map'); el.classList.toggle('preview', preview); if (!CARTO_KEY) el.classList.add('osm');
  el.innerHTML = `<div class="map-pane"><div class="map-tiles"></div><svg class="map-path" aria-hidden="true"><polyline/></svg><div class="map-me" hidden><i></i><b></b></div><div class="map-pins"></div></div>
    <div class="map-zoom">${onExpand ? '<button type="button" data-expand aria-label="Mapa na cały ekran"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg></button>' : ''}${preview ? '' : '<button type="button" data-z="1" aria-label="Przybliż">+</button><button type="button" data-z="-1" aria-label="Oddal">−</button>'}${onLocate ? '<button type="button" class="loc" data-loc aria-label="Moja lokalizacja"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg></button>' : ''}</div>
    <div class="map-attr">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> ${CARTO_KEY ? '© <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>' : ''}</div>`;
  const pane = el.querySelector('.map-pane'), tilesEl = el.querySelector('.map-tiles'), pinsEl = el.querySelector('.map-pins');
  const pathEl = el.querySelector('.map-path polyline'), meEl = el.querySelector('.map-me');
  let me = null;
  let zoom = z, c = project(lat, lng, z), markers = [], selected = null, path = [];
  const tiles = new Map();
  const size = () => ({ w: el.clientWidth || 320, h: el.clientHeight || 240 });

  function render() {
    const { w, h } = size(), n = 2 ** zoom, ox = c.x - w / 2, oy = c.y - h / 2;
    const x0 = Math.floor(ox / TILE), x1 = Math.floor((ox + w) / TILE), y0 = Math.max(0, Math.floor(oy / TILE)), y1 = Math.min(n - 1, Math.floor((oy + h) / TILE));
    const need = new Set();
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const key = `${zoom}/${x}/${y}`; need.add(key);
      let img = tiles.get(key);
      if (!img) {
        img = document.createElement('img');
        img.alt = ''; img.draggable = false; img.decoding = 'async';
        img.referrerPolicy = 'strict-origin-when-cross-origin';   // zasady OSM: kafelki tylko z poprawnym Referer
        img.src = tileUrl(zoom, ((x % n) + n) % n, y);
        tiles.set(key, img); tilesEl.append(img);
      }
      img.style.transform = `translate(${x * TILE - ox}px,${y * TILE - oy}px)`;
    }
    for (const [k, img] of tiles) if (!need.has(k)) { img.remove(); tiles.delete(k); }
    pathEl.setAttribute('points', path.map(q => { const p = project(q.lat, q.lng, zoom); return `${(p.x - ox).toFixed(1)},${(p.y - oy).toFixed(1)}`; }).join(' '));
    if (me) {
      const p = project(me.lat, me.lng, zoom), mpp = 156543.03392 * Math.cos(me.lat * Math.PI / 180) / 2 ** zoom;
      const r = Math.min(400, Math.max(9, (me.acc || 0) / mpp));
      meEl.hidden = false; meEl.style.transform = `translate(${p.x - ox}px,${p.y - oy}px)`;
      const ring = meEl.querySelector('i'); ring.style.width = ring.style.height = `${2 * r}px`; ring.style.margin = `${-r}px 0 0 ${-r}px`;
    }
    for (const m of markers) {
      const p = project(m.lat, m.lng, zoom);
      m.el.style.transform = `translate(${p.x - ox}px,${p.y - oy}px)`;
      m.el.classList.toggle('sel', m.id === selected);
    }
  }
  function setView(lat, lng, z) { zoom = Math.max(MINZ, Math.min(MAXZ, Math.round(z ?? zoom))); c = project(lat, lng, zoom); render(); }
  function center() { return unproject(c.x, c.y, zoom); }
  function zoomAt(dz, px, py) {
    const { w, h } = size(), nz = Math.max(MINZ, Math.min(MAXZ, zoom + dz));
    if (nz === zoom) return;
    px ??= w / 2; py ??= h / 2;
    const at = unproject(c.x - w / 2 + px, c.y - h / 2 + py, zoom), p = project(at.lat, at.lng, nz);
    zoom = nz; c = { x: p.x - px + w / 2, y: p.y - py + h / 2 }; render();
  }
  function setMarkers(list) {
    pinsEl.innerHTML = '';
    markers = list.filter(m => Number.isFinite(m.lat) && Number.isFinite(m.lng)).map(m => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'pin' + (m.muted ? ' muted' : ''); b.dataset.pin = m.id;
      if (m.kind) b.dataset.kind = m.kind;
      b.setAttribute('aria-label', m.title || 'Miejsce');
      b.innerHTML = `<span>${esc(m.label || '•')}</span>${m.badge != null ? `<i>${esc(m.badge)}</i>` : ''}${m.muted ? '<b>✓</b>' : ''}`;
      pinsEl.append(b);
      return { ...m, el: b };
    });
    render();
  }
  function fit(pad = 44) {
    const { w, h } = size(), v = fitView(markers, w, h, pad, 14);
    if (v) setView(v.lat, v.lng, v.z);
  }
  function select(id) { selected = id; render(); }
  function setMe(pos) { me = pos && Number.isFinite(pos.lat) ? pos : null; meEl.hidden = !me; render(); }
  function setPath(points) { path = (points || []).filter(q => Number.isFinite(q.lat) && Number.isFinite(q.lng)); render(); }

  // ----- gesty -----
  const pts = new Map();
  let start = null, pinch = null, lastTap = 0;
  const rel = e => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  if (preview) el.addEventListener('click', e => {
    if (e.target.closest('.map-zoom,.map-attr')) return;
    const pin = e.target.closest('[data-pin]')?.dataset.pin;
    if (pin) onMarker?.(pin); else onTap?.(null);
  });
  el.addEventListener('pointerdown', e => {
    if (preview || e.target.closest('.map-zoom,.map-attr')) return;
    el.setPointerCapture?.(e.pointerId);
    pts.set(e.pointerId, rel(e));
    if (pts.size === 1) start = { ...rel(e), c: { ...c }, t: Date.now(), moved: false, pin: e.target.closest('[data-pin]')?.dataset.pin };
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, scale: 1 };
      start && (start.moved = true);
    }
  });
  el.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, rel(e));
    if (pinch && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      pinch.scale = Math.hypot(a.x - b.x, a.y - b.y) / pinch.d;
      pane.style.transformOrigin = `${pinch.mid.x}px ${pinch.mid.y}px`;
      pane.style.transform = `scale(${pinch.scale})`;
      return;
    }
    if (start && pts.size === 1) {
      const p = rel(e), dx = p.x - start.x, dy = p.y - start.y;
      if (!start.moved && Math.hypot(dx, dy) < 6) return;
      start.moved = true;
      c = { x: start.c.x - dx, y: start.c.y - dy }; render();
    }
  });
  const end = e => {
    if (!pts.has(e.pointerId)) return;
    const p = rel(e);
    pts.delete(e.pointerId);
    if (pinch) {
      if (pts.size < 2) {
        pane.style.transform = ''; const dz = Math.round(Math.log2(pinch.scale || 1));
        const mid = pinch.mid; pinch = null; start = null;
        if (dz) zoomAt(dz, mid.x, mid.y); else render();
      }
      return;
    }
    if (start && !start.moved && Date.now() - start.t < 500) {
      if (start.pin) onMarker?.(start.pin);
      else if (Date.now() - lastTap < 300) { zoomAt(1, p.x, p.y); lastTap = 0; }
      else { lastTap = Date.now(); const ll = unproject(c.x - size().w / 2 + p.x, c.y - size().h / 2 + p.y, zoom); setTimeout(() => { if (lastTap && Date.now() - lastTap >= 280) { lastTap = 0; onTap?.(ll); } }, 300); }
    }
    start = null;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', e => { pts.delete(e.pointerId); pinch = null; start = null; pane.style.transform = ''; render(); });
  el.addEventListener('wheel', e => { if (preview) return; e.preventDefault(); const p = rel(e); zoomAt(e.deltaY < 0 ? 1 : -1, p.x, p.y); }, { passive: false });
  el.querySelector('.map-zoom').addEventListener('click', e => {
    const b = e.target.closest('[data-z]'); if (b) zoomAt(Number(b.dataset.z));
    if (e.target.closest('[data-loc]')) onLocate?.();
    if (e.target.closest('[data-expand]')) onExpand?.();
  });
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => render()) : null;
  ro?.observe(el);

  render();
  return { setView, setMarkers, setPath, setMe, fit, select, center, zoomAt, get zoom() { return zoom; }, destroy() { ro?.disconnect(); el.innerHTML = ''; } };
}
