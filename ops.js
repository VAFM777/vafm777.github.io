/* ECO RADAR AZ — əməliyyat modulu: mənbələr, axtarış, xəritə, mobil, canlı sensorlar (SCADA), risk, xəbərdarlıqlar, 3D göstəricilər, hesabatlar */
(function () {
  'use strict';
  const $id = id => document.getElementById(id);
  const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (v, d = 1) => v == null || Number.isNaN(+v) ? '—' : (+v).toFixed(d).replace('.', ',');
  const SVGNS = 'http://www.w3.org/2000/svg';

  // ---------- 02. Axtarış: Sumqayit = Sumqayıt, artıq boşluqlar nəzərə alınmır ----------
  function ecoNorm(s) {
    return String(s ?? '').replace(/[İI]/g, 'i').toLowerCase()
      .replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u')
      .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/["'“”„«»().,;:!?—–\-/]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  window.ecoNorm = ecoNorm;

  // ---------- 11. Normativ hədlər (server ilə eyni: src/core.mjs) ----------
  const LIMITS = { pm25: ['PM2.5', 15, null], pm10: ['PM10', 45, 50], no2: ['NO₂', 25, 200], so2: ['SO₂', 40, 350], o3: ['O₃', 100, 120], co: ['CO', 4000, 10000] };
  const levelOf = (k, v) => { const L = LIMITS[k]; if (!L || v == null) return null; const crit = L[2] ?? L[1] * 2; return v > crit ? 'kritik' : v > L[1] ? 'xeberdarliq' : 'norma'; };
  const LV = { norma: ['Norma', '#65eab1'], xeberdarliq: ['Xəbərdarlıq', '#f5bf61'], kritik: ['Kritik', '#ff626b'] };
  const MODE = { test: ['SENSOR · TEST', '#f5ce86', '#30291d'], real: ['SENSOR · REAL', '#9fd6f5', '#1d3a4a'] };
  const EQ = { isleyir: ['İşləyir', '#65eab1'], temir: ['Təmirdə', '#f5bf61'], dayanib: ['Dayanıb', '#a3b3ae'], xeta: ['Xəta', '#ff626b'] };

  // ---------- 01 + 03. Mənbələrin və koordinatların dəqiqləşdirilməsi ----------
  // coord: 'dəqiq' — Climate TRACE / xəritə məlumatı; 'təxmini' — sənaye parkı daxilində təxmini mövqe
  const FIXES = {
    'SOCAR Polymer': { lat: 40.6125, lon: 49.6644, coord: 'dəqiq', extra: [['GTAI — Azərbaycan sənaye parkları', 'https://www.gtai.de/resource/blob/21998/c64d118f9e7df65b8e6e31b5af2cc0bb/aserbaidschan-industrieparks-data.pdf']] },
    'SOCAR Karbamid zavodu': { lat: 40.6168, lon: 49.6560, coord: 'təxmini (Sumqayıt Kimya Sənaye Parkı)', src: 'https://report.az/en/amp/industry/socar-carbamide-plant-to-operate-at-full-capacity-starting-march', srcName: 'Report.az', extra: [['President.az — açılış (2019)', 'https://president.az/en/articles/view/31534']] },
    'Azertexnolayn — polad boru zavodu': { lat: 40.6090, lon: 49.6520, coord: 'təxmini (Sumqayıt Kimya Sənaye Parkı)', src: 'https://en.wikipedia.org/wiki/Sumgayit_Chemical_Industrial_Park', srcName: 'Sumqayıt Kimya Sənaye Parkı — rezidentlər' },
    'Azərsun istehsal müəssisələri': { lat: 40.5890, lon: 49.6680, coord: 'təxmini (Azərsun Sənaye Parkı, Sumqayıt)', src: 'https://www.azernews.az/nation/64750.html', srcName: 'AzerNews — Azərsun Sənaye Parkı', about: 'Azərsun Sənaye Parkı (Sumqayıt): kağız-karton emalı və bitki yağı zavodları. Holdinq qida, kağız və qablaşdırma istehsalı ilə məşğuldur.' },
    'Sumqayıt Aşqarlar zavodu': { coord: 'təxmini' },
    'Ağdam Sənaye Parkı — heyvan yemi sahəsi': { coord: 'təxmini (sənaye parkı)' },
    'Mingəçevir Sənaye Parkı': { lat: 40.7600, lon: 47.0820, coord: 'təxmini (sənaye parkı)' },
    'Balaxanı Sənaye Parkı': { lat: 40.4980, lon: 49.9530, coord: 'təxmini (sənaye parkı)' },
    'Gədəbəy qızıl-mis mədəni': { coord: 'təxmini (mədən sahəsi)' }
  };
  let OVERRIDES = {};
  function applyData() {
    if (typeof REAL === 'undefined') return;
    for (const r of REAL) {
      const f = r.info || {}; if (!r.__orig) r.__orig = { lat: r.lat, lon: r.lon, info: { ...f } };
      const fx = FIXES[r.name] || {}, ov = OVERRIDES[r.name] || {};
      const info = { ...r.__orig.info, ...(fx.about ? { about: fx.about } : {}), ...(fx.src ? { src: fx.src, srcName: fx.srcName } : {}), ...ov };
      info.coord = fx.coord || (f.ct && f.ct.id ? 'dəqiq (Climate TRACE)' : info.coord || 'təxmini');
      info.extraSrc = fx.extra || [];
      if (ov.equipment) info.equipment = ov.equipment;
      r.info = info; r.source = info.src;
      r.lat = ov.lat ?? fx.lat ?? r.__orig.lat; r.lon = ov.lon ?? fx.lon ?? r.__orig.lon;
    }
  }

  // ---------- 05/06. Server ilə əlaqə ----------
  const API = {
    async get(p) { const r = await fetch('/api/' + p, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); },
    async post(p, b) { const r = await fetch('/api/' + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return r.ok; }
  };
  const S = { online: null, lastOk: 0, latest: {}, alerts: [], seenAlerts: new Set(), notify: false };

  // ---------- Üslub ----------
  const css = `
.opsbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.bell{position:relative;background:transparent;border-color:transparent;color:var(--muted)}.bell b{position:absolute;top:2px;right:2px;min-width:17px;height:17px;border-radius:9px;background:#ff626b;color:#fff;font-size:10px;display:grid;place-items:center;padding:0 4px}
.chip{display:inline-flex;align-items:center;gap:6px;border-radius:99px;padding:3px 9px;font-size:10.5px;font-weight:700;letter-spacing:.3px;white-space:nowrap}
.srcchips{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.sens{margin-top:16px}.senstbl{width:100%;border-collapse:collapse;font-size:12px}.senstbl td,.senstbl th{padding:8px 6px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}.senstbl th{color:var(--muted);font-weight:600;font-size:11px}
.lv{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px}
.conn{font-size:12px;margin-top:8px}
.alertlist{display:grid;gap:8px}.alertitem{border:1px solid var(--line);border-radius:10px;padding:10px;font-size:12px}
.hist{margin-top:18px}.hist svg{width:100%;height:auto;display:block}.hist text{fill:var(--muted);font-size:10px}
.coordnote{font-size:11px;color:var(--muted)}
#spiderLines line{stroke:#c9d8cf;stroke-width:.8;opacity:.7;vector-effect:non-scaling-stroke}
.paused .pulse{animation-play-state:paused!important}
@media(max-width:680px){.mappop{max-height:55vh}.controls button{width:44px;height:44px}.senstbl{font-size:11px}#navAdmin{display:none}}
@media print{.opsbar,.bell{display:none!important}}
.detailgrid{align-items:start}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  // ---------- Başlıq: xəbərdarlıq zəngi və idarəetmə keçidi ----------
  function buildHeader() {
    const nav = document.querySelector('.topnav'); if (!nav || $id('bellBtn')) return;
    nav.insertAdjacentHTML('beforeend', `<button id="bellBtn" class="bell" title="Xəbərdarlıqlar" aria-label="Xəbərdarlıqlar">🔔<b id="bellCount" hidden>0</b></button><button id="navAdmin" title="Komanda üçün idarəetmə paneli">⚙ Panel</button>`);
    $id('bellBtn').onclick = showAlerts; $id('navAdmin').onclick = () => { location.href = '/admin.html'; };
  }

  // ---------- 10. Canlı sensor bölməsi ----------
  function buildSensorSection() {
    const anchor = $id('liveSection'); if (!anchor || $id('sensSection')) return;
    const s = document.createElement('section'); s.id = 'sensSection'; s.className = 'panel block sens';
    s.innerHTML = `<div class="eyebrow">Sensor monitorinqi · SCADA</div><h3 style="margin-top:6px">Zavod sensorlarından canlı ölçmələr</h3>
<div class="srcchips"><span class="chip" style="background:#16352a;color:#9bd9bd">MODEL · CAMS</span><span class="chip" style="background:#1d2f3a;color:#a9cbe0">QİYMƏTLƏNDİRMƏ · Climate TRACE</span><span class="chip" style="background:${MODE.test[2]};color:${MODE.test[1]}">${MODE.test[0]}</span><span class="chip" style="background:${MODE.real[2]};color:${MODE.real[1]}">${MODE.real[0]}</span></div>
<p style="font-size:12px;margin-top:8px">Məlumat növləri hər yerdə ayrıca işarələnir. Test ölçmələri sistemi yoxlamaq üçündür və real vəziyyət kimi qəbul edilmir. Real sensorlar yalnız zavodun icazəsi ilə qoşulur.</p>
<div id="sensConn" class="conn"></div><div class="tblwrap" style="overflow-x:auto"><table class="senstbl" id="sensTbl"></table></div>`;
    anchor.insertAdjacentElement('afterend', s);
  }
  function ageText(ts) { const m = Math.round((Date.now() - new Date(ts)) / 60000); return m < 1 ? 'indicə' : m < 60 ? m + ' dəq əvvəl' : Math.round(m / 60) + ' saat əvvəl'; }
  function drawSensors() {
    const c = $id('sensConn'), t = $id('sensTbl'); if (!c || !t) return;
    const rows = Object.values(S.latest).sort((a, b) => new Date(b.ts) - new Date(a.ts));
    const newest = rows[0];
    if (S.online === false) c.innerHTML = `<span style="color:#ff626b">● Serverlə əlaqə kəsildi.</span> <span class="muted">Son uğurlu yoxlama: ${S.lastOk ? ageText(S.lastOk) : '—'}. Avtomatik yenidən cəhd edilir.</span>`;
    else if (!newest) c.innerHTML = `<span class="muted">● Hələ sensor qoşulmayıb. Qoşulma qaydası metodologiyadadır (bölmə 11).</span>`;
    else { const stale = Date.now() - new Date(newest.ts) > 5 * 60000; c.innerHTML = stale ? `<span style="color:#f5bf61">● Sensor əlaqəsi kəsilib:</span> <span class="muted">son ölçmə ${ageText(newest.ts)}.</span>` : `<span style="color:#65eab1">● Canlı:</span> <span class="muted">son ölçmə ${ageText(newest.ts)}, hər 15 saniyədən bir yoxlanılır.</span>`; }
    t.innerHTML = rows.length ? `<tr><th>Müəssisə</th><th>Növ</th><th>Vaxt</th>${Object.values(LIMITS).map(L => `<th>${L[0]}</th>`).join('')}<th>Vəziyyət</th></tr>` + rows.map(r => {
      const m = MODE[r.mode] || MODE.test, lvl = LV[r.level] || LV.norma;
      return `<tr><td><b>${e(r.facility)}</b></td><td><span class="chip" style="background:${m[2]};color:${m[1]}">${m[0]}</span></td><td>${e(ageText(r.ts))}</td>${Object.keys(LIMITS).map(k => { const v = r.values?.[k]; const l = levelOf(k, v); return `<td>${v == null ? '—' : `<span class="lv" style="background:${LV[l][1]}"></span>${fmt(v)}`}</td>`; }).join('')}<td style="color:${lvl[1]}"><b>${lvl[0]}</b></td></tr>`;
    }).join('') : '';
  }
  async function pollLive() {
    if (document.hidden) return;
    try {
      const d = await API.get('live'); S.latest = d.latest || {}; S.online = true; S.lastOk = Date.now();
      const a = await API.get('alerts'); handleAlerts(a.items || []);
    } catch { S.online = false; }
    drawSensors(); updateBell();
    if (typeof current !== 'undefined' && current && typeof drawScene === 'function') drawScene();
  }

  // ---------- 12. Xəbərdarlıqlar ----------
  function handleAlerts(items) {
    const fresh = items.filter(a => !a.ack && !S.seenAlerts.has(a.id));
    S.alerts = items;
    if (S.seenAlerts.size && fresh.length && S.notify && 'Notification' in window && Notification.permission === 'granted') {
      const a = fresh[0]; try { new Notification('ECO RADAR AZ: ' + (a.level === 'kritik' ? 'kritik hədd aşıldı' : 'xəbərdarlıq'), { body: `${a.facility}: ${a.items.map(i => i.name + ' ' + i.value).join(', ')} (${a.mode === 'real' ? 'real' : 'test'})`, icon: '/icon-192.png' }); } catch {}
    }
    items.forEach(a => S.seenAlerts.add(a.id));
  }
  function updateBell() { const n = S.alerts.filter(a => !a.ack).length, b = $id('bellCount'); if (b) { b.hidden = !n; b.textContent = n > 99 ? '99+' : n; } }
  function showAlerts() {
    if (typeof modal !== 'function') return;
    const list = S.alerts.length ? S.alerts.map(a => `<div class="alertitem"><div class="flex" style="justify-content:space-between"><b>${e(a.facility)}</b><span class="chip" style="background:${(MODE[a.mode] || MODE.test)[2]};color:${(MODE[a.mode] || MODE.test)[1]}">${(MODE[a.mode] || MODE.test)[0]}</span></div><div style="color:${LV[a.level][1]};margin-top:4px"><b>${LV[a.level][0]}</b> · ${e(new Date(a.ts).toLocaleString('az'))}${a.ack ? ' · <span class="muted">təsdiqlənib</span>' : ''}</div><div class="muted" style="margin-top:4px">${a.items.map(i => `${e(i.name)}: ${fmt(i.value)} µg/m³ (ÜST həddinin ${fmt(i.ratio, 2)} misli)`).join('<br>')}</div></div>`).join('') : '<p>Hazırda xəbərdarlıq yoxdur.</p>';
    modal('Normativ həddi aşma xəbərdarlıqları', `<p style="margin-bottom:12px">Sensor ölçməsi ÜST 2021 təlimatını aşanda <b style="color:#f5bf61">xəbərdarlıq</b>, Aİ 2008/50/EC hüquqi həddini (qısamüddətli həddi olmayan PM2.5 üçün 2×ÜST) aşanda <b style="color:#ff626b">kritik</b> yaradılır və serverdə saxlanılır.</p>${'Notification' in window ? `<button id="notifBtn" style="margin-bottom:12px">${Notification.permission === 'granted' && S.notify ? '✓ Brauzer bildirişləri aktivdir' : '🔔 Yeni xəbərdarlıqda brauzer bildirişi göstər'}</button>` : ''}<div class="alertlist">${list}</div>`);
    const nb = $id('notifBtn'); if (nb) nb.onclick = async () => { try { const p = await Notification.requestPermission(); S.notify = p === 'granted'; nb.textContent = S.notify ? '✓ Brauzer bildirişləri aktivdir' : 'Bildiriş icazəsi verilmədi'; } catch {} };
  }

  // ---------- 03. Xəritədə üst-üstə düşən nöqtələrin aralanması ----------
  function spread() {
    const g = $id('markers'), world = $id('world'); if (!g || !world || typeof proj !== 'function' || typeof view === 'undefined') return;
    let lines = $id('spiderLines'); if (!lines) { lines = document.createElementNS(SVGNS, 'g'); lines.id = 'spiderLines'; world.insertBefore(lines, g); }
    lines.replaceChildren();
    const ms = [...g.querySelectorAll('.marker')].map(m => { const r = typeof REAL !== 'undefined' && REAL.find(x => x.id === m.dataset.id); if (!r) return null; const [x, y] = proj(r.lon, r.lat); return { m, x, y }; }).filter(Boolean);
    const ctm = $id('map').getScreenCTM(); const px = (ctm ? ctm.a : 1) * view.z || 1; // ekranda 1 xəritə vahidi = px piksel
    const thr = 20 / px;
    // Yaxın nöqtələri bir-birindən itələyərək aralayır (sadə qüvvə üsulu), həqiqi yerə nazik xətt çəkilir
    const P = ms.map(m => ({ ...m, nx: m.x, ny: m.y }));
    for (let it = 0; it < 60; it++) {
      let moved = false;
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
        const a = P[i], b = P[j]; let dx = b.nx - a.nx, dy = b.ny - a.ny, d = Math.hypot(dx, dy);
        if (d >= thr) continue;
        if (d < 1e-6) { const ang = (i * 2.399) % (2 * Math.PI); dx = Math.cos(ang); dy = Math.sin(ang); d = 1; }
        const push = (thr - d) / 2 + .01 / px; dx /= d; dy /= d;
        a.nx -= dx * push; a.ny -= dy * push; b.nx += dx * push; b.ny += dy * push; moved = true;
      }
      if (!moved) break;
    }
    for (const q of P) {
      q.m.setAttribute('transform', `translate(${q.nx} ${q.ny})`);
      if (Math.hypot(q.nx - q.x, q.ny - q.y) > 2 / px) { const l = document.createElementNS(SVGNS, 'line'); l.setAttribute('x1', q.x); l.setAttribute('y1', q.y); l.setAttribute('x2', q.nx); l.setAttribute('y2', q.ny); lines.appendChild(l); }
    }
  }
  let spreadT; const spreadSoon = () => { clearTimeout(spreadT); spreadT = setTimeout(spread, 60); };

  // ---------- 04. Mobil: iki barmaqla yaxınlaşdırma ----------
  function pinch() {
    const map = $id('map'); if (!map || map.dataset.pinch) return; map.dataset.pinch = '1';
    let d0 = 0;
    const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    map.addEventListener('touchstart', ev => { if (ev.touches.length === 2) { d0 = dist(ev.touches); try { drag = null; } catch {} } }, { passive: true });
    map.addEventListener('touchmove', ev => {
      if (ev.touches.length !== 2 || !d0 || typeof zoom !== 'function') return;
      ev.preventDefault();
      const d = dist(ev.touches), f = d / d0; if (Math.abs(f - 1) < 0.04) return;
      const mid = { clientX: (ev.touches[0].clientX + ev.touches[1].clientX) / 2, clientY: (ev.touches[0].clientY + ev.touches[1].clientY) / 2 };
      const p = typeof svgPoint === 'function' ? svgPoint(mid) : { x: 425, y: 285 };
      zoom(f, p.x, p.y); d0 = d;
    }, { passive: false });
    map.addEventListener('touchend', ev => { if (ev.touches.length < 2) d0 = 0; }, { passive: true });
  }

  // ---------- 15. Sürət: görünməyəndə animasiyaları dayandır ----------
  function perf() {
    const w = $id('mapWrap'); if (!w || !('IntersectionObserver' in window)) return;
    new IntersectionObserver(es => es.forEach(x => w.classList.toggle('paused', !x.isIntersecting))).observe(w);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pollLive(); });
  }

  // ---------- 13. 3D modeldə sensor göstəriciləri və avadanlıq vəziyyəti ----------
  function hook3D() {
    if (typeof window.drawScene !== 'function' || window.drawScene.__ops) return;
    const orig = window.drawScene;
    window.drawScene = function () {
      orig.apply(this, arguments);
      try {
        if (typeof current === 'undefined' || !current || typeof ctx === 'undefined') return;
        const rect = canvas.getBoundingClientRect(); if (!rect.width) return;
        const rd = S.latest[current.name], eq = rd && Object.keys(rd.equipment || {}).length ? Object.entries(rd.equipment).map(([name, status]) => ({ name, status })) : (current.info?.equipment || []);
        const lines = [];
        if (rd) { const m = MODE[rd.mode] || MODE.test; lines.push([m[0] + ' · ' + ageText(rd.ts), m[1], true]); for (const [k, v] of Object.entries(rd.values || {})) { const l = levelOf(k, v); lines.push([`${LIMITS[k]?.[0] || k}: ${fmt(v)} µg/m³ — ${LV[l][0]}`, LV[l][1]]); } }
        else lines.push(['Sensor qoşulmayıb', '#a3b3ae', true]);
        if (eq.length) { lines.push(['Avadanlıq', '#cfe0d6', true]); eq.slice(0, 5).forEach(x => lines.push([`${x.name}: ${(EQ[x.status] || EQ.isleyir)[0]}`, (EQ[x.status] || EQ.isleyir)[1]])); }
        const lh = 15, w = 210, h = lines.length * lh + 12, x0 = 14, y0 = Math.max(74, rect.height - 78 - h);
        ctx.save(); ctx.fillStyle = '#0b201be6'; ctx.strokeStyle = '#3a5a48'; ctx.lineWidth = 1;
        ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x0, y0, w, h, 9); else ctx.rect(x0, y0, w, h); ctx.fill(); ctx.stroke();
        lines.forEach(([t, c, bold], i) => { ctx.fillStyle = c; ctx.font = (bold ? 'bold ' : '') + '11px system-ui'; ctx.textAlign = 'left'; ctx.fillText(t, x0 + 10, y0 + 18 + i * lh, w - 18); });
        if (rd && rd.level !== 'norma' && typeof hotScreen !== 'undefined' && hotScreen[0]) { const hs = hotScreen.find(q => q.i === 0); if (hs) { ctx.beginPath(); ctx.arc(hs.x, hs.y, 20, 0, Math.PI * 2); ctx.strokeStyle = LV[rd.level][1]; ctx.lineWidth = 2.5; ctx.stroke(); } }
        ctx.restore();
      } catch (err) { console.warn('[EcoRadar] 3D sensor qatı:', err); }
    };
    window.drawScene.__ops = true;
  }

  // ---------- 14. Hesabatlar: ölçmə tarixçəsi, CSV və PDF ----------
  const HKEYS = ['pm25', 'pm10', 'no2', 'so2', 'o3'];
  async function areaHistory(r) {
    const u = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${r.lat}&longitude=${r.lon}&hourly=pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,ozone&past_days=7&forecast_days=1&timezone=Asia%2FBaku`;
    const ck = 'ecoHist:' + r.name;
    try {
      const d = await (await fetch(u)).json(); const h = d.hourly, now = new Date().toISOString().slice(0, 13);
      const rows = h.time.map((t, i) => ({ ts: t, pm25: h.pm2_5[i], pm10: h.pm10[i], no2: h.nitrogen_dioxide[i], so2: h.sulphur_dioxide[i], o3: h.ozone[i] })).filter(x => x.ts.slice(0, 13) <= now);
      try { localStorage.setItem(ck, JSON.stringify(rows)); } catch {}
      return rows;
    } catch { try { return JSON.parse(localStorage.getItem(ck) || '[]'); } catch { return []; } }
  }
  function chartSVG(rows, key, color) {
    const pts = rows.filter(x => x[key] != null); if (pts.length < 2) return '';
    const W = 520, H = 120, L = 34, B = 18, mx = Math.max(LIMITS[key][1] * 1.2, ...pts.map(p => p[key]));
    const x = i => L + i / (pts.length - 1) * (W - L - 6), y = v => 6 + (1 - v / mx) * (H - B - 6);
    const path = pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(p[key]).toFixed(1)).join(' ');
    const wy = y(LIMITS[key][1]);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${LIMITS[key][0]} tarixçəsi"><line x1="${L}" x2="${W - 6}" y1="${wy}" y2="${wy}" stroke="#ff626b" stroke-dasharray="4 4"/><text x="${W - 8}" y="${wy - 4}" text-anchor="end" style="fill:#ff8a90">ÜST ${LIMITS[key][1]}</text><path d="${path}" fill="none" stroke="${color}" stroke-width="1.8"/><text x="2" y="12">${fmt(mx, 0)}</text><text x="2" y="${H - B}">0</text><text x="${L}" y="${H - 4}">${e(pts[0].ts.slice(5, 16).replace('T', ' '))}</text><text x="${W - 6}" y="${H - 4}" text-anchor="end">${e(pts[pts.length - 1].ts.slice(5, 16).replace('T', ' '))}</text></svg>`;
  }
  async function renderHistory() {
    if (typeof current === 'undefined' || !current || current.demo) return;
    const dd = $id('detailData'); if (!dd || dd.querySelector('.hist')) return;
    const r = current, box = document.createElement('div'); box.className = 'hist';
    box.innerHTML = `<div class="eyebrow">Ölçmələrin tarixçəsi və hesabat</div><p class="coordnote" style="margin-top:4px">Mövqe: ${e(r.info?.coord || 'təxmini')} · ${fmt(r.lat, 4)}, ${fmt(r.lon, 4)}</p><div id="histBody" class="muted" style="font-size:12px">Yüklənir…</div>`;
    dd.appendChild(box);
    const [area, sens] = await Promise.all([areaHistory(r), API.get('measurements?facility=' + encodeURIComponent(r.name) + '&limit=300').then(d => d.items || []).catch(() => [])]);
    if (current !== r) return;
    const sensRows = sens.map(m => ({ ts: m.ts, mode: m.mode, ...m.values }));
    const sel = `<select id="histKey" style="background:#152823;color:var(--txt);border:1px solid var(--line);border-radius:8px;padding:6px">${HKEYS.map(k => `<option value="${k}">${LIMITS[k][0]}</option>`).join('')}</select>`;
    $id('histBody').innerHTML = `<div class="flex" style="margin:8px 0">${sel}<button id="histCsv">↓ CSV</button><button id="histPdf">↓ PDF hesabat</button></div><div id="histCharts"></div>
<p class="airnote">Yaşıl xətt — ərazinin son 7 günü (CAMS modeli, saatlıq). ${sensRows.length ? 'Narıncı xətt — zavod sensorunun ölçmələri (' + e([...new Set(sensRows.map(x => x.mode === 'real' ? 'real' : 'test'))].join(', ')) + ').' : 'Bu zavod üçün sensor ölçməsi hələ yoxdur.'}</p>`;
    const draw = () => { const k = $id('histKey').value; $id('histCharts').innerHTML = chartSVG(area, k, '#63edb3') + (sensRows.length ? chartSVG(sensRows, k, '#f79b54') : ''); };
    $id('histKey').onchange = draw; draw();
    $id('histCsv').onclick = () => {
      const head = ['Mənbə', 'Rejim', 'Vaxt', ...HKEYS.map(k => LIMITS[k][0] + ' µg/m³')];
      const rows = [...area.map(x => ['CAMS modeli', 'model', x.ts, ...HKEYS.map(k => x[k] ?? '')]), ...sensRows.map(x => ['Sensor', x.mode, x.ts, ...HKEYS.map(k => x[k] ?? '')])];
      const csv = [head, ...rows].map(rw => rw.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\r\n');
      const a = document.createElement('a'), u = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
      a.href = u; a.download = 'eco-radar-' + ecoNorm(r.name).replace(/\s+/g, '-').slice(0, 40) + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1500);
    };
    $id('histPdf').onclick = () => printReport(r, area, sensRows);
  }
  function printReport(r, area, sensRows) {
    const f = r.info || {}, ct = f.ct;
    const stat = (rows, k) => { const v = rows.map(x => x[k]).filter(x => x != null); return v.length ? [Math.min(...v), v.reduce((a, b) => a + b, 0) / v.length, Math.max(...v)] : null; };
    const tbl = (rows, title) => `<h3>${title}</h3><table><tr><th>Göstərici</th><th>Min</th><th>Orta</th><th>Maks</th><th>ÜST həddi</th><th>Vəziyyət (orta)</th></tr>${HKEYS.map(k => { const s = stat(rows, k); if (!s) return ''; const l = levelOf(k, s[1]); return `<tr><td>${LIMITS[k][0]}</td><td>${fmt(s[0])}</td><td>${fmt(s[1])}</td><td>${fmt(s[2])}</td><td>${LIMITS[k][1]}</td><td>${LV[l][0]}</td></tr>`; }).join('')}</table>`;
    const w = window.open('', '_blank'); if (!w) { if (typeof toast === 'function') toast('Brauzer yeni pəncərəni blokladı'); return; }
    w.document.write(`<!DOCTYPE html><html lang="az"><head><meta charset="UTF-8"><title>Hesabat — ${e(r.name)}</title><style>body{font:13px/1.5 system-ui,sans-serif;color:#111;margin:28px}h1{font-size:20px;margin:0}h3{margin:18px 0 6px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #bbb;padding:5px 7px;text-align:left}th{background:#eef3f0}.m{color:#555;font-size:12px}svg text{fill:#555}</style></head><body>
<h1>ECO RADAR AZ — müəssisə hesabatı</h1><p class="m">${e(new Date().toLocaleString('az'))} · vafm777.github.io</p>
<h3>${e(r.name)}</h3><p>${e(r.city)} · ${e(typeof catName === 'function' ? catName(r.cat) : r.cat)} · Operator: ${e(f.operator || '—')} · Güc: ${e(f.capacity || '—')}</p><p>${e(f.about || '')}</p>
${ct ? `<h3>Atmosferə illik tullantılar (Climate TRACE, 2024 — müstəqil qiymətləndirmə)</h3><table><tr><th>CO₂e</th><th>NOₓ</th><th>SO₂</th><th>PM2.5</th><th>CO</th><th>NMVOC</th></tr><tr><td>${fmt(ct.co2e, 0)} t</td><td>${fmt(ct.nox, 1)} t</td><td>${fmt(ct.so2, 1)} t</td><td>${fmt(ct.pm25, 1)} t</td><td>${fmt(ct.co, 1)} t</td><td>${fmt(ct.voc, 1)} t</td></tr></table>` : ''}
${tbl(area, 'Ərazinin hava keyfiyyəti — son 7 gün (CAMS modeli, µg/m³)')}
${sensRows.length ? tbl(sensRows, 'Zavod sensoru (' + [...new Set(sensRows.map(x => x.mode === 'real' ? 'REAL' : 'TEST'))].join(', ') + '), µg/m³') : '<p class="m">Bu müəssisə üçün sensor ölçməsi yoxdur.</p>'}
<h3>Metodologiya</h3><p class="m">Normativlər: ÜST 2021 qısamüddətli təlimat dəyərləri; kritik hədd — Aİ 2008/50/EC qısamüddətli həddi (PM2.5 üçün 2×ÜST). CAMS — model hesablaması, stansiya ölçməsi deyil. Climate TRACE — müstəqil qiymətləndirmə, rəsmi ölçmə deyil. Test sensor məlumatı real vəziyyəti əks etdirmir. Mənbə: ${e(f.src || '')}</p>
<script>setTimeout(()=>print(),400)<\/script></body></html>`);
    w.document.close();
  }

  // ---------- 01. Detal səhifəsində bütün mənbələr ----------
  function sourcesInDetail() {
    if (typeof current === 'undefined' || !current || current.demo) return;
    const note = document.querySelector('#detailData .note'); const f = current.info || {};
    if (!note || note.dataset.ops || !f.extraSrc?.length) return; note.dataset.ops = '1';
    note.insertAdjacentHTML('beforeend', f.extraSrc.map(([n, u]) => ` · <a href="${e(u)}" target="_blank" rel="noopener">${e(n)} ↗</a>`).join(''));
  }

  // ---------- Vətəndaş bildirişi serverə də göndərilir ----------
  document.addEventListener('submit', ev => {
    if (ev.target?.id !== 'reportForm') return;
    const city = $id('repCity')?.value, type = $id('repType')?.value, text = $id('repText')?.value;
    API.post('reports', { city, type, text }).then(ok => { if (ok && typeof toast === 'function') setTimeout(() => toast('Bildiriş komandaya göndərildi'), 3200); });
  }, true);

  // ---------- Mövcud funksiyalara qoşulma ----------
  function hooks() {
    if (typeof window.renderMarkers === 'function' && !window.renderMarkers.__ops) { const o = window.renderMarkers; window.renderMarkers = function () { const r = o.apply(this, arguments); spreadSoon(); return r; }; window.renderMarkers.__ops = true; }
    if (typeof window.applyView === 'function' && !window.applyView.__ops) { const o = window.applyView; window.applyView = function () { clampView(); const r = o.apply(this, arguments); spreadSoon(); return r; }; window.applyView.__ops = true; }
    if (typeof window.renderDetail === 'function' && !window.renderDetail.__ops) { const o = window.renderDetail; window.renderDetail = function () { const r = o.apply(this, arguments); try { sourcesInDetail(); renderHistory(); } catch (err) { console.warn(err); } return r; }; window.renderDetail.__ops = true; }
    hook3D();
  }

  // ---------- Xəritə: yalnız Azərbaycan Respublikası, ətrafında maneə ----------
  let AZB = null;
  function isolateMap() {
    const az = document.querySelector('#countries .az'), countries = $id('countries'); if (!az || !countries) return;
    document.querySelectorAll('#labels .maptext').forEach(t => { if (!/AZƏRBAYCAN|XƏZƏR/.test(t.textContent)) t.style.display = 'none'; });
    if (!$id('azBarrier')) {
      const d = az.getAttribute('d');
      const mk = (cls, before) => { const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', d); p.setAttribute('class', cls); p.setAttribute('aria-hidden', 'true'); before ? countries.insertBefore(p, az) : countries.appendChild(p); return p; };
      mk('azb moat', true).id = 'azBarrier'; mk('azb glow', true); mk('azb ticks'); mk('azb line');
    }
    try { AZB = az.getBBox(); } catch { AZB = null; }
  }
  // Xəritəni sürüşdürəndə ölkə görünüş sahəsindən çıxmır
  function clampView() {
    if (!AZB || !AZB.width || typeof view === 'undefined') return;
    const m = 150, W = 850, H = 570, z = view.z;
    view.x = Math.min(W - m - AZB.x * z, Math.max(m - (AZB.x + AZB.width) * z, view.x));
    view.y = Math.min(H - m - AZB.y * z, Math.max(m - (AZB.y + AZB.height) * z, view.y));
  }

  // ---------- Dizayn: bölmə etiketlərində nömrə və böyük hərf yoxdur ----------
  function cleanEyebrows() {
    document.querySelectorAll('.eyebrow:not([data-c])').forEach(el => {
      el.dataset.c = '1';
      if (el.children.length) return;
      let t = el.textContent.replace(/^\s*\d{1,2}\s*\/\s*/, '').trim();
      if (t.length > 3 && t === t.toLocaleUpperCase('az')) t = t[0] + t.slice(1).toLocaleLowerCase('az');
      if (t !== el.textContent) el.textContent = t;
    });
  }
  let ebT; const ebSoon = () => { clearTimeout(ebT); ebT = setTimeout(cleanEyebrows, 40); };

  // Server olmayan (statik) hostinqdə: sensor, xəbərdarlıq və panel gizlədilir, qalan hər şey işləyir
  function staticMode() {
    ['navAdmin', 'bellBtn'].forEach(id => { const el = $id(id); if (el) el.style.display = 'none'; });
    const c = $id('sensConn'); if (c) c.innerHTML = '<span class="muted">● Bu ünvanda sensor serveri qoşulmayıb. Zavod sensorları və SCADA qoşulanda canlı ölçmələr burada görünəcək. Hava keyfiyyəti (CAMS) və tullantı (Climate TRACE) məlumatları işləyir.</span>';
  }

  async function init() {
    applyData(); buildHeader(); buildSensorSection(); hooks(); pinch(); perf(); isolateMap();
    const bs = document.querySelector('.brand small'); if (bs) bs.textContent = 'Ekoloji monitorinq platforması';
    cleanEyebrows(); new MutationObserver(ebSoon).observe(document.body, { childList: true, subtree: true });
    if (typeof render === 'function') render();
    let server = false;
    try { server = !!(await API.get('health')).ok; } catch { server = false; }
    if (!server) { staticMode(); return; }
    try { OVERRIDES = (await API.get('facilities')).overrides || {}; applyData(); if (typeof render === 'function') render(); } catch { /* server əlçatan deyilsə statik məlumat qalır */ }
    pollLive(); setInterval(pollLive, 15000);
  }
  // Canlı hava modulu DOMContentLoaded-da qurulur; bu modul ondan sonra işə düşməlidir
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(init, 0)); else setTimeout(init, 0);
  window.addEventListener('resize', () => spreadSoon());
})();
