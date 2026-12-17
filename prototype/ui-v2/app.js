{
const D = window.DATA;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n).toLocaleString('th-TH');
const baht = (n) => '฿' + fmt(Math.round(n));
const IMG = (k) => `img/${k}.webp`;
const P = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4"/><path d="M12 17h.01"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  box: '<path d="M21 8l-9-5-9 5 9 5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  doc: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h4"/>',
  clip: '<path d="M9 4h6l1 2h3v15H5V6h3z"/><path d="M9 12h6M9 16h4"/>',
  truck: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>',
  dl: '<path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  out: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  cal: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'
};
const ic = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k]}</svg>`;

// ---------- data ----------
const items = D.items.map(([code, name, cat, unit, qty, min, price, img, loc]) => ({ code, name, cat: D.cats[cat], unit, qty, min, price, img, loc: D.locs[loc] }));
const byCode = Object.fromEntries(items.map((i) => [i.code, i]));
const stOf = (i) => (i.qty === 0 ? 'bad' : i.qty <= i.min ? 'warn' : 'good');
const stTx = { bad: 'หมด', warn: 'ใกล้หมด', good: 'พร้อมเบิก' };
const MINE = ['2569/0151', '2569/0148'];
const reqs = D.requests.map(([no, at, who, dept, lines, paid, note]) => ({ no, at, who, dept, lines, paid, note, mine: MINE.includes(no), sum: lines.reduce((s, [c, q]) => s + byCode[c].price * q, 0) }));
const reqBy = (no) => reqs.find((r) => r.no === no);
const deptName = (d) => (D.depts.find((x) => x[0] === d) || [d, d, ''])[1];
const head = (d) => (D.depts.find((x) => x[0] === d) || ['', '', 'หัวหน้าหน่วยงาน'])[2];
const S = { staff: false, cart: { 'NSO-240': 2, 'NSO-208': 10 }, form: { fn: '', ln: '', dept: 'ICU', note: '', rem: true }, err: {}, rc: 'ทั้งหมด', iq: '', if: 'all', rq: '', rf: 'all', hf: 'all', hm: 'all', mf: 'all', tf: 'open', hq: '', hd: 'all', mq: '', pick: {}, fy: 2570, sel: [], tour: 0, pin: '', user: 'admin', stock: 'receive', ref: 'all' };

// ---------- routes ----------
const R = {
  home: ['หน้าแรก', pHome], request: ['เบิกพัสดุ', pRequest], items: ['พัสดุคงเหลือ', pItems], mine: ['ใบเบิกของฉัน', pMine], help: ['วิธีใช้งาน', pHelp],
  dashboard: ['ภาพรวม', pDash, 'dash'], users: ['สถิติผู้ใช้งาน', pUsers, 'dash'], board: ['Live board', pBoard, 'dash'],
  requests: ['ประวัติใบเบิก', pReqs, 'hist'], movements: ['ความเคลื่อนไหวสต็อก', pMoves, 'hist'],
  reports: ['รายงาน', pReports, 'rep'], budget: ['งบประมาณแผนก', pBudget, 'rep'],
  suppliers: ['บริษัทผู้จำหน่าย', pSup, 'sup'], tempdn: ['ใบส่งของชั่วคราว', pTemp, 'sup'],
  options: ['ตั้งค่า', pOptions, 'set'], sheet: ['Google Sheet', pSheet, 'set'],
  map: ['ทุกหน้าจอ', pMap]
};
const SUB = { dash: [['dashboard', 'ภาพรวม'], ['users', 'สถิติผู้ใช้งาน'], ['board', 'Live board']], hist: [['requests', 'ใบเบิก'], ['movements', 'ความเคลื่อนไหวสต็อก']], rep: [['reports', 'รายงาน'], ['budget', 'งบประมาณแผนก']], sup: [['suppliers', 'บริษัท'], ['tempdn', 'ใบส่งของชั่วคราว']], set: [['options', 'รายการตัวเลือก'], ['sheet', 'Google Sheet']] };
const PUB = [['home', 'หน้าแรก'], ['request', 'เบิกพัสดุ'], ['items', 'พัสดุคงเหลือ'], ['mine', 'ใบเบิกของฉัน'], ['help', 'วิธีใช้งาน']];
const STAFF = [['home', 'หน้าแรก'], ['request', 'เบิกพัสดุ'], ['items', 'พัสดุคงเหลือ'], ['dashboard', 'ภาพรวม', 'dash'], ['requests', 'ประวัติ', 'hist'], ['reports', 'รายงาน', 'rep'], ['suppliers', 'บริษัท', 'sup'], ['options', 'ตั้งค่า', 'set']];
const route = () => { const k = location.hash.slice(1); return R[k] ? k : 'home'; };
let clock = 0;

function nav() {
  const k = route(), g = R[k][2];
  const links = (S.staff ? STAFF : PUB).map(([r, t, gg]) => `<a href="#${r}" class="${r === k || (gg && gg === g) ? 'on' : ''}">${t}</a>`).join('') + `<a href="#map" class="${k === 'map' ? 'on' : ''}">ทุกหน้าจอ</a>`;
  const right = S.staff
    ? `<button class="ib" data-m="notes" aria-label="การแจ้งเตือน 5 รายการ">${ic('bell')}<span class="dot">5</span></button><button class="ib desk" data-m="tour" aria-label="วิธีใช้งาน">${ic('help')}</button><button class="who" data-m="logout"><i>จ</i><span>จันทร์เพ็ญ</span></button>`
    : `<button class="ib" data-m="tour" aria-label="วิธีใช้งาน">${ic('help')}</button><button class="btn ink desk" data-m="login">${ic('lock')}เจ้าหน้าที่</button>`;
  $('#nav').innerHTML = `<div class="wrap"><a class="brand" href="#home"><img src="${IMG('cross')}" alt="">เบิกพัสดุ</a><nav class="links" aria-label="เมนูหลัก">${links}</nav>${right}</div>`;
  const tb = S.staff
    ? [['dashboard', 'ภาพรวม', 'grid'], ['requests', 'ใบเบิก', 'clip'], ['request', 'เบิก', 'plus', 1], ['items', 'คงเหลือ', 'box'], ['menu', 'เมนู', 'menu']]
    : [['home', 'หน้าแรก', 'home'], ['items', 'คงเหลือ', 'box'], ['request', 'เบิก', 'plus', 1], ['mine', 'ของฉัน', 'clip'], ['menu', 'เมนู', 'menu']];
  $('#tabs').innerHTML = tb.map(([r, t, i, mid]) => r === 'menu'
    ? `<button data-m="menu">${ic(i)}${t}</button>`
    : mid ? `<a href="#${r}" class="mid" aria-label="${t}พัสดุ">${ic(i)}</a>` : `<a href="#${r}" class="${r === k || (R[r][2] && R[r][2] === g) ? 'on' : ''}">${ic(i)}${t}</a>`).join('');
}
const sub = (g) => `<div class="seg subnav" role="tablist">${SUB[g].map(([r, t]) => `<a href="#${r}" class="${r === route() ? 'on' : ''}">${t}${r === 'tempdn' ? ` <span class="c">${D.temps.filter((x) => !x[5]).length}</span>` : ''}</a>`).join('')}</div>`;
const pageHead = (t, p, act = '', extra = '') => `<div class="head"><div class="t"><h1>${t}</h1>${p ? `<p>${p}</p>` : ''}</div>${act ? `<div class="row">${act}</div>` : ''}</div>${extra}`;

// ---------- motion ----------
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FINE = matchMedia('(hover: hover) and (pointer: fine)').matches;
if (!RM) document.documentElement.dataset.anim = '1';
let lastK = null, io = null;
function decorate(root) {
  if (RM || !FINE) return;
  root.querySelectorAll('.kpi, .mapc .card, .g4 > .card, .g3 > .card, .thumbs span, .frow button').forEach((el) => el.classList.add('tilt'));
}
function reveal(root) {
  if (RM) return;
  const per = new Map();
  root.querySelectorAll('.head, .subnav, .hero, .dhero, .card, .it, .flow .s, .steps3 > *, .freq, .cats').forEach((el) => {
    if (el.parentElement.closest('.rv') || !el.getClientRects().length) return;
    const n = per.get(el.parentElement) || 0; per.set(el.parentElement, n + 1);
    el.classList.add('rv'); el.style.setProperty('--d', Math.min(n, 8) * 70 + 'ms');
  });
  io?.disconnect();
  if (!('IntersectionObserver' in window)) { root.querySelectorAll('.rv').forEach((el) => { el.classList.add('in'); countUp(el); }); return; }
  io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); countUp(e.target); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
  root.querySelectorAll('.rv').forEach((el) => io.observe(el));
}
function countUp(root) {
  if (RM) return;
  root.querySelectorAll('.kpi .v, p.num, div.num').forEach((el) => {
    if (el.id || el.children.length || el.dataset.cu) return;
    const m = el.textContent.match(/^(\D*?)([\d,]+)(.*)$/s); if (!m) return;
    const n = Number(m[2].replace(/,/g, '')); if (!(n > 2)) return;
    el.dataset.cu = '1';
    const t0 = performance.now(), dur = 900;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3; el.textContent = m[1] + Math.round(n * e).toLocaleString('th-TH') + m[3]; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
function fly(btn) {
  if (RM) return;
  const img = btn.closest('.it, .frow button')?.querySelector('img'); if (!img) return;
  const target = () => [$('#slip .cnt'), $('#mbar')].find((t) => t && t.getClientRects().length);
  const tg = target(); if (!tg) return;
  const a = img.getBoundingClientRect(), b = tg.getBoundingClientRect();
  const c = img.cloneNode(); c.className = 'flyer'; c.alt = '';
  Object.assign(c.style, { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' });
  document.body.appendChild(c);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
  c.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx * 0.45}px,${dy * 0.45 - 110}px) scale(.75) rotate(-18deg)`, opacity: 1, offset: 0.5 }, { transform: `translate(${dx}px,${dy}px) scale(.18) rotate(-40deg)`, opacity: 0.2 }], { duration: 720, easing: 'cubic-bezier(.5,0,.25,1)' }).onfinish = () => { c.remove(); const t = target(); if (t) { t.classList.remove('bump'); void t.offsetWidth; t.classList.add('bump'); } };
}
function confetti() {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const C = ['#1d66dd', '#5b9bf5', '#38b6a0', '#f0a13a', '#f06b8b', '#a9c8f5'];
  return `<div class="confetti" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => { const ang = rnd() * Math.PI * 2, d = 70 + rnd() * 120; return `<i style="--x:${Math.round(Math.cos(ang) * d * 1.3)}px;--y:${Math.round(Math.sin(ang) * d - 40)}px;--r:${Math.round(rnd() * 720 - 360)}deg;--t:${(rnd() * 0.25).toFixed(2)}s;background:${C[i % C.length]};${i % 3 ? '' : 'border-radius:50%;'}"></i>`; }).join('')}</div>`;
}
let sraf = 0, tiltEl = null;
addEventListener('scroll', () => { if (RM || sraf) return; sraf = requestAnimationFrame(() => { sraf = 0; document.documentElement.style.setProperty('--s', Math.round(scrollY)); }); }, { passive: true });
const untilt = () => { if (tiltEl) { tiltEl.classList.remove('on'); tiltEl.style.removeProperty('--rx'); tiltEl.style.removeProperty('--ry'); tiltEl = null; } };
document.addEventListener('pointermove', (e) => {
  if (RM || e.pointerType !== 'mouse') return;
  const h = e.target.closest?.('.hero, .dhero');
  if (h) { const r = h.getBoundingClientRect(); h.style.setProperty('--mx', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3)); h.style.setProperty('--my', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3)); }
  const t = e.target.closest?.('.tilt');
  if (t !== tiltEl) untilt();
  if (t) { tiltEl = t; const r = t.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; t.style.setProperty('--rx', ((0.5 - y) * 7).toFixed(2) + 'deg'); t.style.setProperty('--ry', ((x - 0.5) * 9).toFixed(2) + 'deg'); t.style.setProperty('--gx', Math.round(x * 100) + '%'); t.style.setProperty('--gy', Math.round(y * 100) + '%'); t.classList.add('on'); }
}, { passive: true });
document.addEventListener('pointerout', (e) => { if (!e.relatedTarget) untilt(); });

function render() {
  const k = route();
  clearInterval(clock);
  document.body.classList.toggle('full', k === 'board');
  nav();
  const main = $('#main');
  if (R[k][2] && !S.staff) { main.innerHTML = `<div class="wrap">${locked(R[k][0])}</div>`; return; }
  const fresh = k !== lastK; lastK = k;
  main.innerHTML = `<div class="wrap${fresh && !RM ? ' enter' : ''}">${R[k][1]()}</div>`;
  document.title = R[k][0] + ' · ต้นแบบระบบเบิกพัสดุ';
  after[k]?.();
  main.querySelectorAll('table.stack').forEach((t) => { const h = [...t.querySelectorAll('thead th')].map((x) => x.textContent); t.querySelectorAll('tbody tr:not(.gr)').forEach((tr) => [...tr.children].forEach((td, i) => (td.dataset.l = h[i] || ''))); });
  decorate(main); if (fresh) reveal(main);
}
const after = {};
const locked = (t) => `<div class="card empty" style="margin-top:40px"><img src="${IMG('bell')}" alt=""><h2 style="margin-top:8px">${t} สำหรับเจ้าหน้าที่พัสดุ</h2><p class="mut" style="margin:8px auto 18px;max-width:40ch">เข้าสู่ระบบด้วยชื่อผู้ใช้และรหัส PIN ก่อน หน้านี้จึงจะเปิดได้</p><div class="row" style="justify-content:center"><button class="btn pri" data-m="login">${ic('lock')}เข้าสู่ระบบ</button><button class="btn" data-act="asStaff">ดูตัวอย่างในโหมดเจ้าหน้าที่</button></div></div>`;

// ---------- public pages ----------
function pHome() {
  const n = { good: 0, warn: 0, bad: 0 }; items.forEach((i) => n[stOf(i)]++);
  const mine = myReqs().slice(0, 3);
  return `<section class="hero">
    <div class="tx"><span class="tag good">เปิดรับใบเบิก 08:30–16:00</span>
      <h1 style="margin-top:14px">เบิกพัสดุ<span>ง่ายใน 3 ขั้นตอน</span></h1>
      <p>เห็นสต็อกจริงก่อนเบิก ไม่ต้องกรอกกระดาษ ได้ใบเบิก PDF ทันที</p>
      <form class="hsearch" data-act="hsearch"><label class="search">${ic('search')}<input id="hq" placeholder="พิมพ์ชื่อพัสดุ เช่น ถุงมือ, Foley" aria-label="ค้นหาพัสดุที่จะเบิก" enterkeyhint="search"></label><button class="btn pri lg" type="submit">เริ่มเบิก</button></form>
      <p class="sm" style="margin-top:12px">หรือ <a href="#items">ดูพัสดุคงเหลือทั้งหมด</a></p></div>
    <div class="art" aria-hidden="true"><img class="f" src="${IMG('glove')}" alt="" style="left:6%;top:14%;rotate:-12deg;--k:1.8"><img class="f" src="${IMG('mask')}" alt="" style="right:6%;top:8%;width:96px;--k:-1.4;animation-delay:-2s"><img class="f" src="${IMG('capsule')}" alt="" style="left:2%;bottom:8%;width:84px;--k:2.4;animation-delay:-4s"><img class="big" src="${IMG('hero')}" alt=""></div>
  </section>
  <div class="grid g3 sec keep">${[['good', 'box', 'รายการพร้อมเบิก', 'var(--ink)'], ['warn', 'bottle', 'ใกล้หมด เบิกได้แต่เหลือน้อย', 'var(--warnf)'], ['bad', 'tape', 'หมดชั่วคราว ต้องโทรถามก่อน', 'var(--badf)']].map(([k, im, l, c]) => `<a class="card kpi lnk" href="#items" data-act="if" data-a="${k}"><img src="${IMG(im)}" alt=""><div><div class="v" style="color:${c}">${n[k]}</div><div class="l">${l}</div></div></a>`).join('')}</div>
  <div class="grid g2 sec">
    <div class="card p0"><div class="row" style="padding:18px 20px 8px"><h3>ใบเบิกของฉัน</h3><span class="sp"></span><a class="link" href="#mine">ดูทั้งหมด ›</a></div>
      <div class="list">${mine.length ? mine.map((r) => `<div class="li" style="cursor:default"><span class="dept d-${r.dept}">${r.dept}</span><button class="m bare" data-m="myReq" data-a="${r.no}"><b>${r.no} · ${r.lines.length} รายการ</b><small>${r.at}</small></button>${stTag(r)}<button class="btn sm" data-act="repeat" data-a="${r.no}">เบิกซ้ำ</button></div>`).join('') : `<div class="empty sm">ยังไม่มีใบเบิกจากเครื่องนี้</div>`}</div></div>
    <div class="card"><div class="row"><h3 class="sp">เบิกอย่างไร</h3><button class="link" data-m="tour">ดูแบบสไลด์ ›</button></div>
      <ol class="how">${[['เลือกพัสดุ', 'กด + หรือพิมพ์จำนวน ไม่เกินสต็อก'], ['กรอกชื่อและหน่วยงาน', 'ระบบใส่ผู้อนุมัติให้ และจำชื่อไว้ครั้งต่อไป'], ['ส่งและบันทึก PDF', 'ติดตามสถานะได้ที่ ใบเบิกของฉัน']].map(([t, d]) => `<li><b>${t}</b><span class="mut sm">${d}</span></li>`).join('')}</ol></div>
  </div>
  <div class="card contact sec"><img src="${IMG('bell')}" alt=""><div class="sp"><h3>ของหมดหรือไม่แน่ใจ</h3><p class="mut sm">ติดต่องานพัสดุก่อนเบิก จันทร์–ศุกร์ 08:30–16:30</p></div><div class="row"><a class="btn" href="tel:0817345983">${ic('phone')}โทร ${D.phone}</a><button class="btn" data-save="เปิด LINE งานพัสดุ (ตัวอย่าง)">${ic('chat')}LINE</button></div></div>`;
}
const myReqs = () => reqs.filter((r) => r.mine);
const stTag = (r) => (r.paid ? '<span class="tag good">รับของแล้ว</span>' : '<span class="tag warn">กำลังจัดของ</span>');
const tline = (r) => `<div class="tl"><div class="dn">ส่งแล้ว<br><span class="mut2">${r.at.slice(-5)}</span></div><div class="${r.paid ? 'dn' : 'on'}">กำลังจัดของ<br><span class="mut2">งานพัสดุ</span></div><div class="${r.paid ? 'dn' : ''}">รับของแล้ว<br><span class="mut2">${r.paid ? 'ที่คลัง' : 'รอ'}</span></div></div>`;

function pMine() {
  const mine = myReqs();
  return `${pageHead('ใบเบิกของฉัน', 'ใบเบิกที่ส่งจากเครื่องนี้ ดูสถานะ บันทึก PDF อีกครั้ง หรือเบิกซ้ำรายการเดิม', `<a class="btn pri" href="#request">${ic('plus')}เบิกใหม่</a>`)}
  ${mine.length ? `<div class="grid g2">${mine.map((r) => `<div class="card"><div class="row"><span class="dept d-${r.dept}">${r.dept}</span><div class="sp"><h3>${r.no}</h3><p class="xs mut2">${r.at} · ${esc(r.who)}</p></div>${stTag(r)}</div>
    <div class="thumbs">${r.lines.slice(0, 4).map(([c, q]) => `<span title="${esc(byCode[c].name)}"><img src="${IMG(byCode[c].img)}" alt=""><b>${q}</b></span>`).join('')}${r.lines.length > 4 ? `<span class="more">+${r.lines.length - 4}</span>` : ''}<span class="sm mut sp" style="align-self:center">${r.lines.length} รายการ · ${fmt(r.lines.reduce((a, l) => a + l[1], 0))} หน่วย</span></div>
    ${tline(r)}
    <div class="row" style="margin-top:16px"><button class="btn sm" data-m="myReq" data-a="${r.no}">รายละเอียด</button><button class="btn sm" data-save="บันทึก ใบเบิก-${r.no.replace('/', '-')}.pdf แล้ว (ตัวอย่าง)">${ic('dl')}PDF</button><span class="sp"></span><button class="btn sm pri" data-act="repeat" data-a="${r.no}">เบิกซ้ำ</button></div></div>`).join('')}</div>`
    : `<div class="card empty"><img src="${IMG('clipboard')}" alt=""><h3>ยังไม่มีใบเบิกจากเครื่องนี้</h3><p class="mut sm" style="margin:6px 0 16px">ใบเบิกที่ส่งแล้วจะแสดงที่นี่ พร้อมสถานะการจัดของ</p><a class="btn pri" href="#request">เริ่มเบิกพัสดุ</a></div>`}
  <p class="sample" style="margin-top:12px">รายการเก็บในเครื่องนี้เท่านั้น ถ้าเปลี่ยนเครื่องหรือล้างเบราว์เซอร์ ขอดูใบเบิกได้จากเจ้าหน้าที่พัสดุ · ข้อมูลตัวอย่าง</p>`;
}

const THAI = /^[\u0E00-\u0E7F\s.]+$/;
function check() {
  const f = S.form, e = {};
  if (!f.fn.trim()) e.fn = 'กรอกชื่อ'; else if (!THAI.test(f.fn.trim())) e.fn = 'ใช้ตัวอักษรภาษาไทย';
  if (!f.ln.trim()) e.ln = 'กรอกนามสกุล'; else if (!THAI.test(f.ln.trim())) e.ln = 'ใช้ตัวอักษรภาษาไทย';
  return e;
}
const stepNow = () => (!cartN() ? 1 : Object.keys(check()).length ? 2 : 3);
function pRequest() {
  return `${pageHead('เลือกพัสดุ', 'กด + หรือพิมพ์จำนวน ระบบไม่ให้เกินสต็อกที่มี', `<ol class="steps" id="steps" aria-label="ขั้นตอน"></ol>`)}
  <div class="req"><div>
    <div class="tools"><label class="search">${ic('search')}<input id="rq" type="search" placeholder="ค้นหาชื่อหรือรหัส เช่น Foley, ถุงมือ" value="${esc(S.rq)}" aria-label="ค้นหาพัสดุ"></label>
      <div class="seg" id="rfseg"></div></div>
    <div class="chips cats" id="rcat"></div>
    <div id="freq"></div>
    <div class="items" id="ritems"></div></div>
    <aside class="slip card" id="slip" aria-label="ใบเบิก"></aside></div>
  <div class="mbar" id="mbar"></div>`;
}
after.request = () => { drawReq(); $('#rq').addEventListener('input', (e) => { S.rq = e.target.value; drawItems(); }); };
const cartN = () => Object.keys(S.cart).length;
const cartQ = () => Object.values(S.cart).reduce((a, b) => a + b, 0);
function drawReq() { drawItems(); drawSlip(); }
const stepper = (c, q, max, sm) => `<div class="step${sm ? ' sm' : ''}"><button data-act="dec" data-a="${c}" aria-label="ลดจำนวน">−</button><input class="qin" type="number" inputmode="numeric" min="0" max="${max}" value="${q}" data-q="${c}" aria-label="จำนวน ${esc(byCode[c].name)}"><button data-act="inc" data-a="${c}" aria-label="เพิ่มจำนวน" ${q >= max ? 'disabled' : ''}>+</button></div>`;
function freqFor(d) {
  const cnt = {}; reqs.filter((r) => r.dept === d).forEach((r) => r.lines.forEach(([c]) => (cnt[c] = (cnt[c] || 0) + 1)));
  const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
  return [...new Set([...top, 'NSO-240', 'NSO-262', 'NSO-089', 'NSO-208'])].filter((c) => byCode[c].qty > 0).slice(0, 4);
}
function drawItems() {
  $('#rfseg').innerHTML = [['all', 'ทั้งหมด'], ['has', 'มีของ'], ['pick', `เลือกแล้ว (${cartN()})`]].map(([v, t]) => `<button class="${S.rf === v ? 'on' : ''}" data-act="rf" data-a="${v}">${t}</button>`).join('');
  $('#rcat').innerHTML = ['ทั้งหมด', ...D.cats].map((c) => `<button class="${S.rc === c ? 'on' : ''}" data-act="rc" data-a="${c}">${c}</button>`).join('');
  const fq = freqFor(S.form.dept);
  $('#freq').innerHTML = !S.rq && S.rf === 'all' && S.rc === 'ทั้งหมด' ? `<div class="freq"><p class="sm b">${S.form.dept} เบิกบ่อย <span class="mut2" style="font-weight:400">· กดเพื่อเพิ่มทีละ 1</span></p><div class="frow">${fq.map((c) => `<button data-act="inc" data-a="${c}"><img src="${IMG(byCode[c].img)}" alt=""><span>${esc(byCode[c].name)}</span>${S.cart[c] ? `<b class="cnt">${S.cart[c]}</b>` : `<i>${ic('plus')}</i>`}</button>`).join('')}</div></div>` : '';
  const q = S.rq.trim().toLowerCase();
  const list = items.filter((i) => (!q || (i.name + i.code).toLowerCase().includes(q)) && (S.rf !== 'has' || i.qty > 0) && (S.rf !== 'pick' || S.cart[i.code]) && (S.rc === 'ทั้งหมด' || i.cat === S.rc));
  $('#ritems').innerHTML = list.length ? list.map((i) => {
    const s = stOf(i), c = S.cart[i.code];
    const ft = c ? `<div class="row" style="justify-content:space-between">${stepper(i.code, c, i.qty)}<span class="xs ${c >= i.qty ? 'b' : 'mut2'}" style="${c >= i.qty ? 'color:var(--warnf)' : ''}">${c >= i.qty ? 'สูงสุดแล้ว' : esc(i.unit)}</span></div>`
      : i.qty === 0 ? `<button class="btn full" data-m="callus" data-a="${i.code}">${ic('phone')}หมด · ติดต่อเจ้าหน้าที่</button>` : `<button class="btn pri full" data-act="inc" data-a="${i.code}">${ic('plus')}เพิ่มลงใบเบิก</button>`;
    return `<div class="it tilt${c ? ' pk' : ''}${i.qty === 0 ? ' out' : ''}"><div class="pic"><img src="${IMG(i.img)}" alt=""><span class="tag ${s}">${stTx[s]}</span></div><span class="code">${i.code}</span><h4>${esc(i.name)}</h4><p class="q">คงเหลือ <b>${fmt(i.qty)}</b> ${i.unit}${s === 'warn' ? ' · เหลือน้อย' : ''}</p><div class="ft">${ft}</div></div>`;
  }).join('') : `<div class="card empty" style="grid-column:1/-1"><img src="${IMG('box')}" alt=""><p>ไม่พบ "${esc(S.rq)}" ลองพิมพ์สั้นลง หรือค้นด้วยรหัส NSO</p><button class="btn" data-act="clearq" style="margin-top:12px">ล้างการค้นหา</button></div>`;
}
function slipHTML(p) {
  const ln = Object.entries(S.cart), f = S.form, e = S.err || {};
  const field = (k, l, ac) => `<label class="fl">${l}<input class="in${e[k] ? ' bad' : ''}" id="${p}${k}" data-f="${k}" value="${esc(f[k])}" autocomplete="${ac}" aria-invalid="${!!e[k]}" ${e[k] ? `aria-describedby="${p}${k}e"` : ''}>${e[k] ? `<span class="err" id="${p}${k}e">${e[k]}</span>` : ''}</label>`;
  return `<div class="row">${p ? '' : '<h2>ใบเบิก</h2>'}<span class="cnt">${ln.length} รายการ · ${fmt(cartQ())} หน่วย</span><span class="sp"></span>${ln.length ? `<button class="link" data-act="clearCart">ล้างทั้งหมด</button>` : ''}</div>
  <div class="lines">${ln.length ? ln.map(([c, q]) => `<div class="ln"><img src="${IMG(byCode[c].img)}" alt=""><span class="m">${esc(byCode[c].name)}<small>${q >= byCode[c].qty ? 'สูงสุดตามสต็อก' : `คงเหลือ ${fmt(byCode[c].qty)} ${byCode[c].unit}`}</small></span>${stepper(c, q, byCode[c].qty, 1)}<button class="rm" data-act="rm" data-a="${c}" aria-label="เอา ${esc(byCode[c].name)} ออก">${ic('x')}</button></div>`).join('') : `<div class="empty" style="padding:18px 0"><img src="${IMG('clipboard')}" alt="" style="width:80px"><p class="sm">ยังไม่ได้เลือกรายการ<br>กด + ที่พัสดุเพื่อเพิ่ม</p></div>`}</div>
  <div class="f"><div class="f2">${field('fn', 'ชื่อ', 'given-name')}${field('ln', 'นามสกุล', 'family-name')}</div>
  <label class="fl">หน่วยงาน<select class="in" id="${p}dept" data-f="dept">${D.depts.map(([d, n]) => `<option value="${d}" ${d === f.dept ? 'selected' : ''}>${d} · ${n}</option>`).join('')}</select></label>
  <div class="note" style="align-items:center"><span class="dept d-${f.dept}" style="width:38px;height:38px;font-size:12px">${f.dept}</span><span class="sp sm"><span class="mut2 xs">ผู้อนุมัติ ใส่ให้อัตโนมัติ</span><br><b>${head(f.dept)}</b></span></div>
  <label class="fl">หมายเหตุ <small>ถ้ามี เช่น ใช้เวรบ่าย</small><input class="in" id="${p}note" data-f="note" value="${esc(f.note)}"></label>
  <label class="rem"><input type="checkbox" class="chk" id="${p}rem" data-f="rem" ${f.rem ? 'checked' : ''}>จำชื่อและหน่วยงานไว้ในเครื่องนี้</label>
  <button class="btn pri lg full" data-act="review">${ln.length ? 'ตรวจและยืนยันใบเบิก' : 'เลือกพัสดุก่อน'}</button>
  <p class="xs mut2" style="text-align:center">ตรวจรายการอีกครั้งก่อนส่ง · บันทึกเป็น PDF ได้หลังส่ง</p></div>`;
}
function drawSteps() { const st = $('#steps'); if (st) { const n = stepNow(); st.innerHTML = ['เลือกพัสดุ', 'กรอกชื่อ', 'ส่งใบเบิก'].map((t, i) => `<li class="${i + 1 < n ? 'dn' : i + 1 === n ? 'on' : ''}" ${i + 1 === n ? 'aria-current="step"' : ''}><i>${i + 1 < n ? ic('check') : i + 1}</i>${t}</li>`).join(''); } }
function drawSlip() {
  drawSteps();
  const sl = $('#slip'); if (sl) sl.innerHTML = slipHTML('');
  const mb = curM?.[0] === 'slip' && $('#ov .bd'); if (mb) mb.innerHTML = slipHTML('m');
  const bar = $('#mbar'); if (bar) bar.innerHTML = cartN() ? `<span class="thumbs sm">${Object.keys(S.cart).slice(0, 3).map((c) => `<img src="${IMG(byCode[c].img)}" alt="">`).join('')}</span><span class="sp"><b>${cartN()} รายการ</b> · ${fmt(cartQ())} หน่วย</span><button class="btn pri" data-m="slip">ดูใบเบิก</button>` : `<span class="sp">ยังไม่ได้เลือกพัสดุ</span>`;
}

function pItems() {
  const val = items.reduce((s, i) => s + i.qty * i.price, 0);
  const n = { warn: items.filter((i) => stOf(i) === 'warn').length, bad: items.filter((i) => stOf(i) === 'bad').length };
  const act = S.staff ? `<button class="btn" data-m="balance">แก้ยอดคงเหลือ</button><button class="btn" data-save="ส่งออก stock.csv แล้ว (ตัวอย่าง)">${ic('dl')}ส่งออก CSV</button><button class="btn" data-m="itemEdit">${ic('plus')}เพิ่มพัสดุ</button><button class="btn pri" data-m="batch">${ic('truck')}รับพัสดุเข้า</button>` : '';
  return `${pageHead('พัสดุคงเหลือ', 'ยอดล่าสุดจาก Google Sheet อัปเดตเองทุก 45 วินาที', act)}
  <div class="grid g3 keep">
    <div class="card kpi"><img src="${IMG('chart')}" alt=""><div><div class="v">${baht(val)}</div><div class="l">มูลค่าพัสดุในคลังตอนนี้</div></div></div>
    <div class="card kpi"><img src="${IMG('bottle')}" alt=""><div><div class="v" style="color:var(--warnf)">${n.warn}</div><div class="l">ใกล้หมด (ถึงจุดสั่งซื้อ)</div></div></div>
    <div class="card kpi"><img src="${IMG('tape')}" alt=""><div><div class="v" style="color:var(--badf)">${n.bad}</div><div class="l">หมด / คงเหลือ 0</div></div></div>
  </div>
  ${S.staff ? '' : `<div class="note warn sec">${ic('phone')}<span class="sp"><b>ของหมดหรือคงเหลือ 0</b> ต้องติดต่อสอบถามเจ้าหน้าที่พัสดุก่อนเบิกทุกครั้ง โทร ${D.phone}</span></div>`}
  <div class="tools sec"><label class="search">${ic('search')}<input id="iq" placeholder="ค้นหาชื่อหรือรหัสพัสดุ" value="${esc(S.iq)}" aria-label="ค้นหาพัสดุ"></label><div class="seg" id="ifseg"></div></div>
  <div class="card p0"><div class="list" id="ilist"></div></div><p class="sample" style="margin-top:10px">ข้อมูลตัวอย่าง ${items.length} รายการ</p>`;
}
after.items = () => { drawIL(); $('#iq').addEventListener('input', (e) => { S.iq = e.target.value; drawIL(); }); };
function drawIL() {
  $('#ifseg').innerHTML = [['all', 'ทั้งหมด'], ['warn', 'ใกล้หมด'], ['bad', 'หมด'], ['good', 'พร้อมเบิก']].map(([v, t]) => `<button class="${S.if === v ? 'on' : ''}" data-act="if" data-a="${v}">${t}</button>`).join('');
  const q = S.iq.trim().toLowerCase();
  const list = items.filter((i) => (!q || (i.name + i.code).toLowerCase().includes(q)) && (S.if === 'all' || stOf(i) === S.if));
  $('#ilist').innerHTML = list.length ? list.map((i) => { const s = stOf(i), pct = Math.min(100, (i.qty / Math.max(i.min * 3, 1)) * 100); return S.staff ? `<div class="li srow" style="cursor:default"><button class="bare open" data-m="item" data-a="${i.code}" aria-label="เปิด ${esc(i.name)}"><span class="thumb"><img src="${IMG(i.img)}" alt=""></span><span class="m"><b>${esc(i.name)}</b><small>${i.code} · จุดสั่งซื้อ ${fmt(i.min)} · ${baht(i.price)}/${i.unit} · ${i.loc}</small><span class="bar" style="margin-top:8px;display:block"><i class="${s === 'good' ? '' : s}" style="width:${Math.max(pct, s === 'bad' ? 3 : 4)}%"></i></span></span></button><span class="qk"><button class="btn sm" data-m="stock" data-a="${i.code}|receive">${ic('plus')}รับเข้า</button><button class="btn sm ghost" data-m="stock" data-a="${i.code}|adjust">นับ</button></span><span style="text-align:right"><span class="tag ${s}">${stTx[s]}</span><span class="num" style="display:block;font-size:20px;margin-top:4px">${fmt(i.qty)} <small class="mut2" style="font-size:13px">${i.unit}</small></span></span></div>` : `<button class="li" data-m="item" data-a="${i.code}"><span class="thumb"><img src="${IMG(i.img)}" alt=""></span><span class="m"><b>${esc(i.name)}</b><small>${i.code} · จุดสั่งซื้อ ${fmt(i.min)} · ${baht(i.price)}/${i.unit} · ${i.loc}</small><span class="bar" style="margin-top:8px;display:block"><i class="${s === 'good' ? '' : s}" style="width:${Math.max(pct, s === 'bad' ? 3 : 4)}%"></i></span></span><span style="text-align:right"><span class="tag ${s}">${stTx[s]}</span><span class="num" style="display:block;font-size:20px;margin-top:4px">${fmt(i.qty)} <small class="mut2" style="font-size:13px">${i.unit}</small></span></span></button>`; }).join('') : `<div class="empty"><p>ไม่พบรายการ</p></div>`;
}

function pHelp() {
  const st = [['box', 'เลือกพัสดุ', 'ค้นหาด้วยชื่อหรือรหัส กด + ตามจำนวน ปุ่มจะหยุดเองเมื่อถึงยอดคงเหลือ'], ['clipboard', 'กรอกชื่อและหน่วยงาน', 'ใส่ชื่อ–นามสกุลภาษาไทย เลือกหน่วยงาน ระบบใส่ผู้อนุมัติให้'], ['check', 'ส่งใบเบิก', 'ตรวจรายการอีกครั้งแล้วกดยืนยัน เจ้าหน้าที่ได้รับแจ้งเตือนทันที'], ['gauze', 'บันทึก PDF และรับของ', 'บันทึกใบเบิกเป็น PDF หรือพิมพ์ แล้วนำไปรับของที่คลัง']];
  const faq = [['ของหมด เบิกได้ไหม', `ระบบไม่ให้กดเกินยอดคงเหลือ หากจำเป็นโทร ${D.phone} เพื่อสอบถามก่อน`], ['ส่งใบเบิกผิด แก้อย่างไร', 'แจ้งเจ้าหน้าที่พัสดุ เจ้าหน้าที่แก้ไขหรือยกเลิกใบเบิกได้ และคืนของเข้าสต็อกให้'], ['ใบเบิก PDF หาย', 'ดูได้ที่หน้าแรก หัวข้อ "ใบเบิกในเครื่องนี้" หรือขอให้เจ้าหน้าที่ส่งให้'], ['เปิดบนมือถือได้ไหม', 'ได้ และเพิ่มลงหน้าจอโฮมเพื่อเปิดเต็มจอเหมือนแอป']];
  return `${pageHead('วิธีใช้งาน', 'เบิกพัสดุได้ใน 4 ขั้นตอน ทำบนมือถือหรือคอมพิวเตอร์ก็ได้', `<button class="btn pri" data-m="tour">ดูแบบสไลด์</button>`)}
  <div class="grid g4">${st.map(([im, t, d], i) => `<div class="card"><div class="thumb" style="width:64px;height:64px">${im === 'check' ? `<span style="color:var(--acc);width:34px;height:34px;display:block">${ic('check')}</span>` : `<img src="${IMG(im)}" alt="">`}</div><p class="xs mut2 b" style="margin-top:12px">ขั้นที่ ${i + 1}</p><h3>${t}</h3><p class="mut sm" style="margin-top:6px">${d}</p></div>`).join('')}</div>
  <div class="grid g2 sec"><div class="card"><h2>คำถามที่พบบ่อย</h2>${faq.map(([q, a]) => `<details style="border-top:1px solid var(--line);padding:12px 0;margin-top:8px"><summary class="b" style="cursor:pointer;min-height:32px">${q}</summary><p class="mut" style="margin-top:6px">${a}</p></details>`).join('')}</div>
  <div class="card contact" style="align-content:start"><img src="${IMG('bell')}" alt=""><div class="sp"><h3>ติดต่องานพัสดุ</h3><p class="mut sm">จันทร์–ศุกร์ 08:30–16:30</p></div><div class="row"><a class="btn" href="tel:0817345983">${ic('phone')}${D.phone}</a><button class="btn" data-save="เปิด LINE งานพัสดุ (ตัวอย่าง)">${ic('chat')}LINE</button></div></div></div>`;
}

// ---------- staff pages ----------
const FY_MONTHS = 2.55;
const NOW = 10 * 60 + 48;
const waitMin = (r) => { if (!r.at.startsWith('17/12')) return null; const [h, m] = r.at.slice(-5).split(':').map(Number); return NOW - (h * 60 + m); };
const waitTx = (n) => (n >= 60 ? `${Math.floor(n / 60)} ชม. ${n % 60} นาที` : `${n} นาที`);
const DAYS = { '17/12': 'วันนี้ · พฤ. 17 ธ.ค.', '16/12': 'เมื่อวาน · พ. 16 ธ.ค.', '15/12': 'อ. 15 ธ.ค.' };
const pendToday = () => reqs.filter((r) => !r.paid && r.at.startsWith('17/12'));
const lowItems = () => items.filter((i) => stOf(i) !== 'good');
const EXP = [['NSO-208', '2412', '05/01/2570', 19, 19], ['NSO-033', '2408', '28/12/2569', 11, 6]];
function tasks() {
  const p = pendToday(), out = items.filter((i) => !i.qty), tmp = D.temps.filter((t) => !t[5]), over = D.budgets.filter(([, b, u]) => (u / FY_MONTHS) * 12 > b);
  return [
    [p.length, 'ใบเบิกรอจัดของ', p.length ? `เก่าสุดรอ ${waitTx(Math.max(...p.map(waitMin)))}` : 'จ่ายครบแล้ว', 'clipboard', 'goto', 'requests', 'open'],
    [out.length, 'ของหมด ต้องสั่ง', out.slice(0, 2).map((i) => i.name.split(' (')[0]).join(', '), 'bottle', 'goto', 'items', 'bad'],
    [tmp.length, 'ใบส่งของรอเลขจริง', tmp.map((t) => t[0]).join(', '), 'box', 'goto', 'tempdn'],
    [EXP.length, 'ล็อตใกล้หมดอายุ', 'ภายใน 30 วัน', 'capsule', 'm', 'expiry'],
    [over.length, 'แผนกเสี่ยงใช้เกินงบ', over.length ? over.map((o) => o[0]).join(', ') + ' · ตามอัตราที่ใช้ตอนนี้' : 'ทุกแผนกอยู่ในงบ', 'chart', 'goto', 'budget']
  ];
}
function pDash() {
  const today = reqs.filter((r) => r.at.startsWith('17/12')), pend = pendToday();
  const paid = today.length - pend.length, off = 402 * (1 - paid / today.length);
  const share = [['ICU', 42, '#1d66dd'], ['ER', 32, '#c24a20'], ['OR', 18, '#17785f'], ['อื่น ๆ', 8, '#a9c8f5']];
  const mx = Math.max(...D.monthly.map((m) => m[1]));
  const oldest = pend.length ? pend.reduce((a, b) => (waitMin(a) > waitMin(b) ? a : b)) : null;
  const T = tasks(), left = T.filter((t) => t[0]).length;
  return `${sub('dash')}<p class="mut b" style="margin-bottom:12px">${D.today} · 10:48 น.</p>
  <section class="dhero"><div style="position:relative;z-index:2"><p class="b" style="color:var(--acc)">ภาพรวมวันนี้</p><h1 style="margin-top:4px">สวัสดี คุณจันทร์เพ็ญ</h1><p class="mut" style="margin-top:8px">${pend.length ? `มีใบเบิกรอจัดของ <b style="color:var(--ink)">${pend.length} ใบ</b> · งานค้างทั้งหมด ${left} เรื่อง` : 'จ่ายของครบทุกใบแล้ว เยี่ยมมาก'}</p><div class="row" style="margin-top:18px">${pend.length ? `<button class="btn pri" data-m="reqDetail" data-a="${oldest.no}">จัดของใบที่รอนานสุด</button>` : `<a class="btn pri" href="#requests">ดูใบเบิกทั้งหมด</a>`}<button class="btn" data-m="batch">${ic('truck')}รับพัสดุเข้า</button></div></div>
    <img class="art" src="${IMG('hero')}" alt="">
    <div class="ringcard"><div class="ring"><svg width="150" height="150" viewBox="0 0 150 150" aria-hidden="true"><circle cx="75" cy="75" r="64" fill="none" stroke="#e4effd" stroke-width="14"/><circle cx="75" cy="75" r="64" fill="none" stroke="${pend.length ? '#1d66dd' : '#38b6a0'}" stroke-width="14" stroke-linecap="round" stroke-dasharray="402" stroke-dashoffset="${off}"/></svg><div class="c"><span><b>${paid}</b><span class="mut2">/${today.length}</span><br><span class="xs mut2">จ่ายแล้ววันนี้</span></span></div></div><div>${oldest ? `<p class="sm mut">เก่าสุดรอ</p><p class="num" style="font-size:clamp(18px,5vw,24px);white-space:nowrap;color:${waitMin(oldest) > 30 ? 'var(--warnf)' : 'var(--ink)'}">${waitTx(waitMin(oldest))}</p><p class="xs mut2">${oldest.dept} · ${esc(oldest.who)}</p>` : `<p class="num" style="font-size:22px;color:var(--goodf)">ครบแล้ว</p>`}</div></div>
  </section>
  <div class="sec"><div class="row"><h2>งานวันนี้</h2><span class="tag ${left ? 'warn' : 'good'}">${left ? `ค้าง ${left} เรื่อง` : 'เสร็จหมดแล้ว'}</span></div>
  <div class="todo">${T.map(([n, t, d, im, k, v, f]) => `<button class="card ${n ? '' : 'done'}" ${k === 'goto' ? `data-goto="${v}"` : `data-m="${v.split('|')[0]}" ${v.includes('|') ? `data-a="${v.split('|')[1]}"` : ''}`} ${f ? `data-flt="${f}"` : ''}><img src="${IMG(im)}" alt=""><span class="n num">${n ? n : ic('check')}</span><b>${t}</b><small>${esc(d)}</small></button>`).join('')}</div></div>
  <div class="grid g21 sec">
    <div class="card"><div class="row"><h3>ใบเบิกรายเดือน</h3><span class="sp"></span><span class="xs mut2">6 เดือนล่าสุด · หน่วย: ใบ</span></div><div class="bars">${D.monthly.map(([m, v]) => `<div><b>${v}</b><i style="height:${(v / mx) * 100}%"></i><small>${m}</small></div>`).join('')}</div></div>
    <div class="card"><h3>เบิกตามหน่วยงาน</h3><p class="xs mut2">ธันวาคม · สัดส่วนใบเบิก</p><div style="margin-top:12px">${share.map(([d, p, c]) => `<div class="hbar"><b>${d}</b><span class="bar"><i style="width:${p}%;background:${c}"></i></span><span class="num" style="text-align:right">${p}%</span></div>`).join('')}</div></div>
  </div>
  <div class="grid g2 sec">
    <div class="card p0"><div class="row" style="padding:18px 20px 8px"><h3>ใบเบิกวันนี้</h3><span class="sp"></span><a class="link" href="#requests">ทั้งหมด ›</a></div><div class="list">${today.map((r) => reqRow(r)).join('')}</div></div>
    <div class="card p0"><div class="row" style="padding:18px 20px 8px"><h3>ใกล้หมด · ต้องสั่ง</h3><span class="sp"></span><button class="link" data-m="repStock">รายงานคงเหลือ ›</button></div><div class="list">${lowItems().map((i) => `<button class="li" data-m="item" data-a="${i.code}"><span class="thumb"><img src="${IMG(i.img)}" alt=""></span><span class="m"><b>${esc(i.name)}</b><small>${i.code} · จุดสั่งซื้อ ${fmt(i.min)}</small></span><span class="tag ${stOf(i)}">${fmt(i.qty)} / ${fmt(i.min)}</span></button>`).join('')}</div></div>
  </div>`;
}
const reqRow = (r, sel) => { const w = waitMin(r); return `<div class="li rq${r.paid ? ' paid' : ''}" style="cursor:default">${sel ? `<input type="checkbox" class="chk" data-act="sel" data-a="${r.no}" ${S.sel.includes(r.no) ? 'checked' : ''} aria-label="เลือกใบเบิก ${r.no}">` : ''}<span class="dept d-${r.dept}">${r.dept}</span><button class="m bare" data-m="reqDetail" data-a="${r.no}"><b>${esc(r.who)}${r.note ? ` <span class="tag plain warn" style="font-size:12px">${esc(r.note)}</span>` : ''}</b><small>${r.no} · ${r.at.slice(-5)} · ${r.lines.length} รายการ · ${baht(r.sum)}</small></button><span class="act">${r.paid ? `<span class="tag good">จ่ายแล้ว</span>` : `${w !== null ? `<span class="wait${w > 30 ? ' late' : ''}">รอ ${waitTx(w)}</span>` : ''}<button class="btn pri sm" data-m="reqDetail" data-a="${r.no}">จัดของ</button>`}</span></div>`; };

function pReqs() {
  const pend = reqs.filter((r) => !r.paid).length, q = S.hq.trim().toLowerCase();
  const list = reqs.filter((r) => (S.hf === 'all' || (S.hf === 'open' ? !r.paid : r.paid)) && (S.hm === 'all' || (S.hm === 'today' ? r.at.startsWith('17/12') : true)) && (S.hd === 'all' || r.dept === S.hd) && (!q || (r.no + r.who + r.dept).toLowerCase().includes(q)));
  const groups = [...new Set(list.map((r) => r.at.slice(0, 5)))];
  const selPend = S.sel.filter((n) => !reqBy(n)?.paid);
  return `${sub('hist')}${pageHead('ใบเบิก', 'กดจัดของเพื่อหยิบทีละรายการ แล้วจ่ายของ ระบบตัดสต็อกและงบให้', `<button class="btn" data-save="ส่งออก requests.csv แล้ว (ตัวอย่าง)">${ic('dl')}ส่งออก CSV</button><button class="btn" data-m="repSummary">${ic('doc')}สรุปรายงาน PDF</button>`)}
  <div class="tools"><label class="search">${ic('search')}<input id="hq" type="search" placeholder="ค้นหาเลขที่ ชื่อผู้เบิก หรือหน่วยงาน" value="${esc(S.hq)}" aria-label="ค้นหาใบเบิก"></label><div class="seg">${[['all', 'ทั้งหมด'], ['open', `รอจัดของ <span class="c">${pend}</span>`], ['done', 'จ่ายแล้ว']].map(([v, t]) => `<button class="${S.hf === v ? 'on' : ''}" data-act="hf" data-a="${v}">${t}</button>`).join('')}</div></div>
  <div class="row" style="margin-bottom:14px"><div class="seg">${[['all', 'ทุกวัน'], ['today', 'วันนี้'], ['pick', 'เลือกเดือน']].map(([v, t]) => `<button class="${S.hm === v ? 'on' : ''}" data-act="hm" data-a="${v}">${t}</button>`).join('')}</div>${S.hm === 'pick' ? `<select class="in" style="width:auto;min-height:44px" aria-label="เดือน"><option>ธันวาคม 2569</option><option>พฤศจิกายน 2569</option><option>ตุลาคม 2569</option></select>` : ''}<div class="chips">${['all', ...D.depts.map((d) => d[0])].map((d) => `<button class="${S.hd === d ? 'on' : ''}" data-act="hd" data-a="${d}">${d === 'all' ? 'ทุกหน่วยงาน' : d}</button>`).join('')}</div></div>
  ${S.sel.length ? `<div class="selbar"><b class="sp">เลือก ${S.sel.length} ใบ</b>${selPend.length ? `<button class="btn sm pri" data-m="bulkPay">จ่ายของ ${selPend.length} ใบ</button>` : ''}${S.sel.length > 1 ? `<button class="btn sm" data-m="merge">รวมใบเบิก</button>` : ''}<button class="btn sm ghost" data-act="clearSel">ล้างที่เลือก</button></div>` : ''}
  ${groups.length ? groups.map((g) => `<h3 class="grp">${DAYS[g] || g}</h3><div class="card p0"><div class="list">${list.filter((r) => r.at.startsWith(g)).map((r) => reqRow(r, 1)).join('')}</div></div>`).join('') : `<div class="card empty"><img src="${IMG('clipboard')}" alt=""><p>ไม่พบใบเบิกตามที่ค้นหา</p><button class="btn" data-act="resetH" style="margin-top:12px">ล้างตัวกรอง</button></div>`}
  <p class="sample" style="margin-top:10px">ติ๊กหน้าใบเบิกเพื่อจ่ายหลายใบพร้อมกันหรือรวมใบเบิก · ข้อมูลตัวอย่าง</p>`;
}
after.requests = () => { $('#hq')?.addEventListener('input', (e) => { S.hq = e.target.value; clearTimeout(S.ht); S.ht = setTimeout(() => { const pos = e.target.selectionStart; render(); const n = $('#hq'); n.focus(); n.setSelectionRange(pos, pos); }, 250); }); };

function pMoves() {
  const T = { receive: ['รับเข้า', 'good'], issue: ['จ่ายออก', ''], adjust: ['ปรับยอด', 'warn'], lost: ['ชำรุด/สูญหาย', 'bad'] };
  const q = S.mq.trim().toLowerCase();
  const list = D.moves.filter((m) => (S.mf === 'all' || m[1] === S.mf) && (!q || (byCode[m[2]].name + m[2] + m[6] + m[5]).toLowerCase().includes(q)));
  const sum = Object.fromEntries(Object.keys(T).map((k) => [k, list.filter((m) => m[1] === k).reduce((a, m) => a + m[3], 0)]));
  const groups = [...new Set(list.map((m) => m[0].slice(0, 5)))];
  return `${sub('hist')}${pageHead('ความเคลื่อนไหวสต็อก', 'ทุกการรับเข้า จ่ายออก ตรวจนับ และตัดชำรุด พร้อมชื่อผู้บันทึก', `<button class="btn" data-save="ส่งออก movements.csv แล้ว (ตัวอย่าง)">${ic('dl')}ส่งออก CSV</button>`)}
  <div class="tools"><label class="search">${ic('search')}<input id="mq" type="search" placeholder="ค้นหาพัสดุ เลขใบส่งของ หรือผู้บันทึก" value="${esc(S.mq)}" aria-label="ค้นหาความเคลื่อนไหว"></label><div class="seg">${[['all', 'ทั้งหมด'], ['receive', 'รับเข้า'], ['issue', 'จ่ายออก'], ['adjust', 'ปรับยอด'], ['lost', 'ชำรุด/สูญหาย']].map(([v, t]) => `<button class="${S.mf === v ? 'on' : ''}" data-act="mf" data-a="${v}">${t}</button>`).join('')}</div></div>
  <div class="grid g4 keep" style="margin-bottom:16px">${Object.entries(T).map(([k, [t, c]]) => `<button class="card sumc${S.mf === k ? ' on' : ''}" data-act="mf" data-a="${S.mf === k ? 'all' : k}"><span class="tag ${c}">${t}</span><span class="num" style="font-size:28px;color:${sum[k] > 0 ? 'var(--goodf)' : 'var(--ink)'}">${sum[k] > 0 ? '+' : ''}${fmt(sum[k])}</span><small class="mut2">${list.filter((m) => m[1] === k).length} รายการ</small></button>`).join('')}</div>
  ${list.length ? `<div class="card p0"><div class="scroll"><table class="stack"><thead><tr><th>เวลา</th><th>ชนิด</th><th>พัสดุ</th><th class="r">จำนวน</th><th class="r">คงเหลือ</th><th>รายละเอียด</th><th></th></tr></thead><tbody>${groups.map((g) => `<tr class="gr"><td colspan="7">${DAYS[g] || g}</td></tr>${list.filter((m) => m[0].startsWith(g)).map(([at, t, c, qq, bal, by, note]) => `<tr><td class="mut">${at.slice(-5)}</td><td><span class="tag ${T[t][1]}">${T[t][0]}</span></td><td class="b">${esc(byCode[c].name)}</td><td class="r num" style="color:${qq > 0 ? 'var(--goodf)' : 'var(--ink)'}">${qq > 0 ? '+' : ''}${fmt(qq)}</td><td class="r num">${fmt(bal)}</td><td class="sm"><span class="mut">${esc(note)}</span><br><span class="xs mut2">บันทึกโดย ${by}</span></td><td>${t === 'receive' ? `<button class="link" data-m="lot" data-a="${c}">แก้ไขล็อต</button>` : ''}</td></tr>`).join('')}`).join('')}</tbody></table></div></div>` : `<div class="card empty"><p>ไม่พบรายการ</p></div>`}`;
}
after.movements = () => { $('#mq')?.addEventListener('input', (e) => { S.mq = e.target.value; clearTimeout(S.ht); S.ht = setTimeout(() => { const pos = e.target.selectionStart; render(); const n = $('#mq'); n.focus(); n.setSelectionRange(pos, pos); }, 250); }); };

function pBudget() {
  const tot = D.budgets.reduce((a, b) => a + b[1], 0), used = D.budgets.reduce((a, b) => a + b[2], 0), proj = (used / FY_MONTHS) * 12;
  const risk = D.budgets.filter(([, b, u]) => (u / FY_MONTHS) * 12 > b).length;
  return `${sub('rep')}${pageHead('งบประมาณแผนก', `ปีงบ ${S.fy} · ผ่านมา 2.5 จาก 12 เดือน · ตัดงบอัตโนมัติเมื่อจ่ายของ`, `<div class="seg">${[2570, 2569].map((y) => `<button class="${S.fy === y ? 'on' : ''}" data-act="fy" data-a="${y}">ปีงบ ${y}</button>`).join('')}</div><button class="btn" data-save="ส่งออก budget.csv แล้ว (ตัวอย่าง)">${ic('dl')}ส่งออก CSV</button><button class="btn pri" data-m="budSet">${ic('plus')}ตั้งงบ</button>`)}
  <div class="card budsum"><div><p class="sm mut b">งบรวม</p><p class="num big">${baht(tot)}</p></div><div><p class="sm mut b">ตัดไปแล้ว</p><p class="num big">${baht(used)} <small class="mut2">${Math.round((used / tot) * 100)}%</small></p></div><div><p class="sm mut b">คาดว่าใช้ทั้งปี</p><p class="num big" style="color:${proj > tot ? 'var(--badf)' : 'var(--ink)'}">${baht(proj)}</p></div><div><p class="sm mut b">แผนกเสี่ยงเกินงบ</p><p class="num big" style="color:${risk ? 'var(--warnf)' : 'var(--goodf)'}">${risk} แผนก</p></div>
    <div class="bar duo" style="grid-column:1/-1"><i style="width:${(used / tot) * 100}%"></i><em style="left:${(FY_MONTHS / 12) * 100}%" title="ตอนนี้ของปีงบ"></em></div><p class="xs mut2" style="grid-column:1/-1">เส้นตั้ง = ช่วงเวลาที่ผ่านไปของปีงบ ถ้าแถบยาวกว่าเส้นแปลว่าใช้เร็วกว่ากำหนด</p></div>
  <div class="grid g4 sec">${D.budgets.map(([d, b, u]) => { const p = Math.round((u / b) * 100), pj = (u / FY_MONTHS) * 12, c = p > 100 ? 'bad' : pj > b ? 'warn' : ''; return `<button class="card" data-m="budDept" data-a="${d}" style="text-align:left;cursor:pointer"><div class="row"><span class="dept d-${d}" style="width:38px;height:38px;font-size:12px">${d}</span><span class="sp"></span><span class="num" style="font-size:26px;color:${c === 'bad' ? 'var(--badf)' : c === 'warn' ? 'var(--warnf)' : 'var(--ink)'}">${p}%</span></div><div class="bar duo" style="margin:14px 0 10px"><i class="${c}" style="width:${Math.min(p, 100)}%"></i><em style="left:${(FY_MONTHS / 12) * 100}%"></em></div><div class="row xs mut"><span class="sp">ตัดไป ${baht(u)}</span><span>งบ ${baht(b)}</span></div><p class="sm b" style="margin-top:6px;color:${p > 100 ? 'var(--badf)' : pj > b ? 'var(--warnf)' : 'var(--goodf)'}">${p > 100 ? 'เกินงบแล้ว ' + baht(u - b) : pj > b ? `คาดว่าเกินงบ ${baht(pj - b)}` : 'คงเหลือ ' + baht(b - u)}</p></button>`; }).join('')}</div>
  <p class="sample" style="margin-top:10px">ประมาณการ = ยอดที่ใช้ ÷ เดือนที่ผ่านมา × 12 · ข้อมูลตัวอย่าง</p>`;
}
function pSup() {
  return `${sub('sup')}${pageHead('บริษัทผู้จำหน่าย', 'รับพัสดุเข้าตามใบส่งของ ดูยอดซื้อ และข้อมูลติดต่อ', `<button class="btn" data-save="ส่งออก suppliers.csv แล้ว (ตัวอย่าง)">${ic('dl')}ส่งออก CSV</button><button class="btn" data-m="supEdit">${ic('plus')}เพิ่มบริษัท</button><button class="btn pri" data-m="batch">${ic('truck')}รับพัสดุเข้า</button>`)}
  <div class="grid g3">${D.suppliers.map(([n, c, ph, em, k, y], i) => `<div class="card"><div class="row" style="align-items:flex-start"><span class="thumb"><img src="${IMG('box')}" alt=""></span><div class="sp"><h3>${n}</h3><p class="sm mut">${c} · ${ph}</p></div></div><div class="grid g2 keep" style="margin:16px 0;grid-template-columns:repeat(2,minmax(0,1fr))"><div><p class="xs mut2">ส่งของปีนี้</p><p class="num" style="font-size:24px">${k} ครั้ง</p></div><div><p class="xs mut2">ยอดซื้อปีนี้</p><p class="num" style="font-size:24px">${baht(y)}</p></div></div><p class="xs mut2" style="margin-bottom:12px">ส่งล่าสุด ${['17 ธ.ค.', '15 ธ.ค.', '16 ธ.ค.'][i]} · ${D.temps.filter((t) => t[1] === n && !t[5]).length ? `<span style="color:var(--warnf);font-weight:600">มีใบชั่วคราวรอเลขจริง</span>` : 'ไม่มีงานค้าง'}</p><div class="row"><button class="btn sm pri" data-m="batch" data-a="${i}">รับพัสดุเข้า</button><button class="btn sm" data-m="supDetail" data-a="${i}">รายละเอียด</button></div></div>`).join('')}</div>
  <p class="sample" style="margin-top:10px">ชื่อบริษัท เบอร์โทร และอีเมลเป็นข้อมูลตัวอย่าง</p>`;
}
function pTemp() {
  const age = { '17/12/2569': 0, '16/12/2569': 1, '09/12/2569': 8 };
  const list = D.temps.filter((t) => S.tf === 'all' || (S.tf === 'open' ? !t[5] : t[5]));
  return `${sub('sup')}${pageHead('ใบส่งของชั่วคราว', 'ของมาถึงแล้วแต่บริษัทยังไม่ส่งเลขใบส่งของ ระบบตั้งเลขชั่วคราวให้ ใส่เลขจริงภายหลังได้', `<button class="btn pri" data-m="batch" data-a="temp">${ic('truck')}รับเข้าด้วยใบชั่วคราว</button>`)}
  <div class="seg" style="margin-bottom:14px">${[['open', `ยังไม่ได้กรอก <span class="c">${D.temps.filter((x) => !x[5]).length}</span>`], ['done', 'กรอกแล้ว'], ['all', 'ทั้งหมด']].map(([v, t]) => `<button class="${S.tf === v ? 'on' : ''}" data-act="tf" data-a="${v}">${t}</button>`).join('')}</div>
  <div class="card p0"><div class="list">${list.map(([no, s, d, n, v, real]) => `<div class="li" style="cursor:default"><span class="thumb"><img src="${IMG('clipboard')}" alt=""></span><span class="m"><b>${no}${real ? ` → ${real}` : ''}</b><small>${s} · รับ ${d} · ${n} รายการ · ${baht(v)}</small></span>${real ? `<span class="tag good">กรอกเลขจริงแล้ว</span><button class="btn sm" data-m="realNo" data-a="${no}">แก้ไข</button>` : `<span class="wait${age[d] >= 7 ? ' late' : ''}">${age[d] ? `รอ ${age[d]} วัน` : 'รับวันนี้'}</span><button class="btn sm pri" data-m="realNo" data-a="${no}">ใส่เลขจริง</button>`}</div>`).join('') || '<div class="empty">ไม่มีรายการ</div>'}</div></div>
  <p class="sample" style="margin-top:10px">ควรใส่เลขจริงภายใน 7 วัน เพื่อให้รายงานประจำเดือนถูกต้อง</p>`;
}

function pUsers() {
  const users = [['สมหญิง ใจงาม', 'ICU', 14, 'วันนี้ 10:42'], ['วิชัย ทองดี', 'ER', 11, 'วันนี้ 10:15'], ['นภา ศรีสุข', 'OR', 9, 'วันนี้ 09:30'], ['ปรียา มีสุข', 'IPD5', 6, 'เมื่อวาน'], ['อรุณี ทองดี', 'LR', 4, 'เมื่อวาน'], ['สุดา รักดี', 'OPD', 3, '15 ธ.ค.']];
  const mx = Math.max(...D.hours);
  return `${sub('dash')}${pageHead('สถิติผู้ใช้งาน', 'ใครเบิกบ่อย ช่วงเวลาไหนคนเบิกมาก และแต่ละหน่วยงานใช้ระบบอย่างไร', `<button class="btn" data-save="ส่งออก users.csv แล้ว (ตัวอย่าง)">${ic('dl')}ส่งออก CSV</button>`)}
  <div class="grid g3 keep">${[['ผู้เบิกเดือนนี้', '47 คน'], ['ใบเบิกเดือนนี้', '38 ใบ'], ['หน่วยงานที่เบิกมากสุด', 'ICU']].map(([l, v]) => `<div class="card"><p class="sm mut b">${l}</p><p class="num" style="font-size:34px">${v}</p></div>`).join('')}</div>
  <div class="grid g2 sec"><div class="card"><h3>ช่วงเวลาที่มีคนเบิก</h3><p class="xs mut2">08:00–17:00 · ใบเบิกเฉลี่ยต่อชั่วโมง</p><div class="bars" style="height:170px">${D.hours.map((v, i) => `<div><i style="height:${(v / mx) * 100}%;${v === mx ? 'background:linear-gradient(#3584f5,#1d66dd)' : ''}"></i><small>${8 + i}</small></div>`).join('')}</div></div>
  <div class="card p0"><div style="padding:18px 20px 8px"><h3>หน่วยงาน</h3></div><div class="list">${D.depts.slice(0, 6).map(([d, n], i) => `<button class="li" data-m="deptStats" data-a="${d}"><span class="dept d-${d}">${d}</span><span class="m"><b>${n}</b><small>${[14, 11, 9, 4, 6, 3][i]} ใบเดือนนี้</small></span><span class="link">ดู ›</span></button>`).join('')}</div></div></div>
  <div class="card p0 sec"><div class="scroll"><table class="stack"><thead><tr><th>ผู้ใช้งาน</th><th>หน่วยงาน</th><th class="r">ใบเบิกเดือนนี้</th><th>ใช้ล่าสุด</th></tr></thead><tbody>${users.map(([n, d, c, l]) => `<tr><td class="b">${n}</td><td>${d}</td><td class="r num">${c}</td><td class="mut">${l}</td></tr>`).join('')}</tbody></table></div></div>`;
}

function pBoard() {
  const today = reqs.filter((r) => r.at.startsWith('17/12')), low = items.filter((i) => stOf(i) !== 'good');
  return `<div class="row" style="padding-top:24px"><div class="sp"><p class="mut b">Live board · คลังเวชภัณฑ์ · ${D.todayShort}</p><div class="clock num" id="clock" style="font-size:clamp(56px,9vw,104px);line-height:1">10:48:00</div></div><button class="btn" data-save="เปิดเสียงแจ้งเตือนแล้ว">เปิดเสียง</button><button class="btn" data-act="fs">เต็มจอ</button><a class="btn pri" href="#dashboard">ออก</a></div>
  <div class="grid g3 sec keep"><div class="card"><p class="mut b">ใบเบิกวันนี้</p><p class="num" style="font-size:64px;color:var(--acc)">${today.length}</p></div><div class="card"><p class="mut b">มูลค่าเบิกวันนี้</p><p class="num" style="font-size:64px">${baht(today.reduce((s, r) => s + r.sum, 0))}</p></div><div class="card"><p class="mut b">หน่วยงานที่เบิกวันนี้</p><div class="chips" style="margin-top:14px">${[...new Set(today.map((r) => r.dept))].map((d) => `<span class="tag" style="font-size:18px;padding:8px 16px">${d}</span>`).join('')}</div></div></div>
  <div class="grid g2 sec"><div class="card p0"><div style="padding:18px 20px 8px"><h2>ใบเบิกล่าสุด</h2></div><div class="list">${today.map((r, i) => `<div class="li"><span class="dept d-${r.dept}">${r.dept}</span><span class="m"><b style="font-size:19px">${r.who}</b><small>${r.no} · ${r.at}</small></span>${i === 0 ? '<span class="tag warn">ใหม่</span>' : r.paid ? '<span class="tag good">จ่ายแล้ว</span>' : ''}</div>`).join('')}</div></div>
  <div class="card p0"><div style="padding:18px 20px 8px"><h2>ใกล้หมด / หมด</h2></div><div class="list">${low.map((i) => `<div class="li"><span class="thumb"><img src="${IMG(i.img)}" alt=""></span><span class="m"><b style="font-size:18px">${esc(i.name)}</b><small>${i.code} · จุดสั่งซื้อ ${i.min}</small></span><span class="num" style="font-size:30px;color:${i.qty ? 'var(--warnf)' : 'var(--badf)'}">${i.qty}</span></div>`).join('')}</div></div></div>
  <p class="sample" style="padding:16px 0 30px">ดึงข้อมูลใหม่ทุก 60 วินาที · ข้อมูลตัวอย่าง</p>`;
}
after.board = () => { let t = 10 * 3600 + 48 * 60; const tick = () => { t++; const h = String(Math.floor(t / 3600) % 24).padStart(2, '0'), m = String(Math.floor(t / 60) % 60).padStart(2, '0'), s = String(t % 60).padStart(2, '0'); const c = $('#clock'); if (c) c.textContent = `${h}:${m}:${s}`; }; tick(); clock = setInterval(tick, 1000); };



function pReports() {
  const R4 = [['chart', 'สรุปรายปี', 'รายงานบัญชีวัสดุประจำปี PDF แนวนอน พร้อมช่องลงนามกรรมการ 7 ท่าน', 'repAnnual'], ['clipboard', 'สรุปการเบิก', 'รายเดือน / รายปี ทุกแผนก หรือเฉพาะแผนก', 'repSummary'], ['box', 'พัสดุคงเหลือ', 'ยอดคงเหลือและมูลค่า ณ สิ้นงวด', 'repStock'], ['capsule', 'มูลค่ารับเข้า–จ่ายออก', 'เลือกรับเข้า / จ่ายออก / ทั้งสองอย่าง', 'repValue']];
  return `${sub('rep')}${pageHead('รายงาน', 'สร้าง PDF และ CSV สำหรับส่งผู้บริหารและกรรมการตรวจรับ')}
  <div class="grid g4">${R4.map(([im, t, d, m]) => `<button class="card" data-m="${m}" style="text-align:left;cursor:pointer;display:flex;flex-direction:column;gap:6px"><img src="${IMG(im)}" alt="" style="width:76px"><h3 style="margin-top:6px">${t}</h3><p class="mut sm">${d}</p><span class="link" style="margin-top:auto">สร้างรายงาน ›</span></button>`).join('')}</div>
  <div class="card sec"><h3>ส่งออกข้อมูล (CSV)</h3><p class="mut sm">เปิดต่อใน Excel หรือ Google Sheets</p><div class="row" style="margin-top:14px">${['พัสดุคงเหลือ', 'ใบเบิกทั้งหมด', 'ประวัติสต็อก', 'บริษัทผู้จำหน่าย', 'งบประมาณแผนก'].map((t) => `<button class="btn" data-save="ส่งออก ${t} แล้ว (ตัวอย่าง)">${ic('dl')}${t}</button>`).join('')}</div></div>`;
}




function pOptions() {
  const chips = (k, t, arr) => `<div class="card"><div class="row"><h3 class="sp">${t}</h3><button class="btn sm" data-m="optEdit" data-a="${k}">${ic('plus')}เพิ่ม</button></div><div class="chips" style="margin-top:12px">${arr.map((x) => `<button data-m="optEdit" data-a="${k}|${x}">${x}</button>`).join('')}</div></div>`;
  return `${sub('set')}${pageHead('รายการตัวเลือก', 'หน่วยงาน หัวหน้าหน่วยงาน ตัวเลือกในฟอร์ม และบัญชีเจ้าหน้าที่')}
  <div class="grid g2"><div class="card p0"><div class="row" style="padding:18px 20px 8px"><h3 class="sp">หน่วยงาน</h3><button class="btn sm" data-m="optEdit" data-a="dept">${ic('plus')}เพิ่ม</button></div><div class="list">${D.depts.map(([d, n, h]) => `<button class="li" data-m="optEdit" data-a="dept|${d}"><span class="dept d-${d}">${d}</span><span class="m"><b>${n}</b><small>ผู้อนุมัติ: ${h}</small></span><span class="link">แก้ไข</span></button>`).join('')}</div></div>
  <div class="grid" style="align-content:start">${chips('cat', 'หมวดหมู่', D.cats)}${chips('unit', 'หน่วยนับ', D.units)}${chips('loc', 'สถานที่เก็บ', D.locs)}</div></div>
  <div class="grid g2 sec"><div class="card p0"><div class="row" style="padding:18px 20px 8px"><h3 class="sp">บัญชีเจ้าหน้าที่</h3><button class="btn sm pri" data-m="staffEdit">${ic('plus')}เพิ่มบัญชี</button></div><div class="list">${D.staff.map(([u, n, r, l], i) => `<button class="li" data-m="staffEdit" data-a="${i}"><span class="dept" style="background:var(--acc)">${n[0]}</span><span class="m"><b>${n}</b><small>${u} · ${r} · ใช้ล่าสุด ${l}</small></span><span class="link">แก้ไข</span></button>`).join('')}</div></div>
  <div class="card"><h3>โหมดทดลอง</h3><p class="mut sm">ใช้ฝึกเบิกและจ่ายของ ข้อมูลเก็บในเบราว์เซอร์นี้เท่านั้น ไม่เข้า Google Sheet จริง</p><label class="toggle" style="margin-top:12px"><span>เปิดโหมดทดลอง</span><input type="checkbox" class="sw" id="demo" checked></label><div class="toggle"><span>ล้างข้อมูลทดลองทั้งหมด<br><small class="mut2">ใบเบิกและความเคลื่อนไหวที่ลองทำจะหายไป</small></span><button class="btn dang sm" data-m="clearDemo">ล้างข้อมูล</button></div></div></div>`;
}

function pSheet() {
  const tabs = [['Items', 301], ['Requests', 1248], ['Movements', 3410], ['Suppliers', 12], ['Budgets', 16], ['Staff', 3]];
  return `${sub('set')}${pageHead('Google Sheet', 'ที่เก็บข้อมูลจริงของระบบ ดูการเชื่อมต่อ ความเร็ว และการแจ้งเตือน LINE')}
  <div class="grid g2"><div class="card"><div class="row"><span class="thumb"><img src="${IMG('chart')}" alt=""></span><div class="sp"><h3>คลังเวชภัณฑ์ 2570</h3><p class="sm mut">เชื่อมต่อแล้ว · ซิงก์ล่าสุด 10:48:12</p></div><span class="tag good">ออนไลน์</span></div><div class="row" style="margin-top:16px"><button class="btn" data-save="คัดลอกลิงก์ชีตแล้ว">${ic('link')}คัดลอกลิงก์</button><button class="btn" data-save="เปิด Google Sheet (ตัวอย่าง)">เปิดชีต</button><button class="btn" data-save="ซิงก์ข้อมูลใหม่แล้ว">ซิงก์ตอนนี้</button></div>
    <h3 style="margin-top:22px">แท็บในชีต</h3><div class="scroll" style="margin-top:8px"><table><thead><tr><th>แท็บ</th><th class="r">แถว</th></tr></thead><tbody>${tabs.map(([t, n]) => `<tr><td class="b">${t}</td><td class="r num">${fmt(n)}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="grid" style="align-content:start"><div class="card"><h3>ความเร็วการเชื่อมต่อ</h3><p class="mut sm">เวลาตอบกลับของ Apps Script 5 ครั้งล่าสุด</p><div class="bars" style="height:130px">${[620, 540, 710, 480, 560].map((v) => `<div><b>${v}</b><i style="height:${(v / 710) * 100}%"></i><small>ms</small></div>`).join('')}</div><p class="sm" style="margin-top:8px"><span class="tag good">เร็วดี</span> เฉลี่ย 582 ms</p></div>
  <div class="card"><h3>แจ้งเตือนผ่าน LINE OA</h3><p class="mut sm">ส่งข้อความหาเจ้าหน้าที่พัสดุเมื่อมีเหตุการณ์</p>${[['ใบเบิกใหม่', 1], ['ของหมดหรือใกล้หมด', 1], ['ใกล้หมดอายุ', 1], ['งบแผนกเกิน 80%', 0]].map(([t, on], i) => `<label class="toggle"><span>${t}</span><input type="checkbox" class="sw" id="ln${i}" ${on ? 'checked' : ''}></label>`).join('')}<button class="btn sm" data-save="ส่งข้อความทดสอบไป LINE แล้ว" style="margin-top:10px">ส่งข้อความทดสอบ</button></div></div></div>`;
}

// ---------- screen map ----------
const PAGES = [
  ['home', 'หน้าแรก', 'ทุกคน', 'ทางเข้าเบิก สรุปสต็อก ใบเบิกในเครื่องนี้ ติดต่องานพัสดุ'],
  ['request', 'เบิกพัสดุ', 'ทุกคน', 'ค้นหา เลือกจำนวน กรอกชื่อ ส่งใบเบิก'],
  ['items', 'พัสดุคงเหลือ', 'ทุกคน', 'ดูยอด กรองใกล้หมด/หมด · เจ้าหน้าที่จัดการสต็อกจากหน้านี้'],
  ['mine', 'ใบเบิกของฉัน', 'ทุกคน', 'สถานะใบเบิกจากเครื่องนี้ บันทึก PDF อีกครั้ง เบิกซ้ำ'],
  ['help', 'วิธีใช้งาน', 'ทุกคน', 'ขั้นตอน คำถามที่พบบ่อย ติดต่อ'],
  ['dashboard', 'ภาพรวม', 'เจ้าหน้าที่', 'งานวันนี้ 5 เรื่องกดไปทำได้เลย ใบเบิกรอนานสุด กราฟ ของต้องสั่ง'],
  ['users', 'สถิติผู้ใช้งาน', 'เจ้าหน้าที่', 'ผู้เบิก ช่วงเวลา หน่วยงาน'],
  ['board', 'Live board', 'เจ้าหน้าที่', 'จอแสดงผลหน้าคลัง นาฬิกา ใบเบิกล่าสุด'],
  ['requests', 'ประวัติ · ใบเบิก', 'เจ้าหน้าที่', 'ค้นหา กรองหน่วยงาน แยกตามวัน เวลารอ จัดของ จ่ายหลายใบ รวม ยกเลิก'],
  ['movements', 'ประวัติ · ความเคลื่อนไหวสต็อก', 'เจ้าหน้าที่', 'ค้นหา ยอดรวมแต่ละชนิด แยกตามวัน แก้ล็อต'],
  ['reports', 'รายงาน', 'เจ้าหน้าที่', 'สรุปรายปี การเบิก คงเหลือ มูลค่า CSV'],
  ['budget', 'งบประมาณแผนก', 'เจ้าหน้าที่', 'ตั้งงบ ดูการตัดงบ คาดการณ์ทั้งปี เพิ่ม/ลดงบ'],
  ['suppliers', 'บริษัท', 'เจ้าหน้าที่', 'รับพัสดุเข้าตามใบส่งของ ข้อมูลบริษัท'],
  ['tempdn', 'ใบส่งของชั่วคราว', 'เจ้าหน้าที่', 'รับของก่อนได้เลขจริง นับวันรอ แล้วใส่เลขภายหลัง'],
  ['options', 'ตั้งค่า · รายการตัวเลือก', 'เจ้าหน้าที่', 'หน่วยงาน หมวด หน่วย สถานที่ บัญชีเจ้าหน้าที่ โหมดทดลอง'],
  ['sheet', 'ตั้งค่า · Google Sheet', 'เจ้าหน้าที่', 'การเชื่อมต่อ แท็บในชีต LINE OA']
];
const POPS = [
  ['ทุกคน', [['tour', 'วิธีใช้งานแบบสไลด์'], ['login', 'เข้าสู่ระบบเจ้าหน้าที่ (PIN)'], ['menu', 'เมนูบนมือถือ'], ['callus', 'ของหมด · ติดต่อก่อนเบิก', 'NSO-011'], ['slip', 'ใบเบิกบนมือถือ'], ['confirmReq', 'ตรวจใบเบิกก่อนส่ง'], ['success', 'ส่งใบเบิกสำเร็จ + PDF', '2569/0151'], ['item', 'รายละเอียดพัสดุ', 'NSO-240'], ['myReq', 'ใบเบิกของฉัน · สถานะ', '2569/0151'], ['askFix', 'ขอแก้ไข / ยกเลิกใบเบิก', '2569/0151']]],
  ['สต็อก', [['itemEdit', 'เพิ่ม / แก้ไขข้อมูลพัสดุ', 'NSO-240'], ['pack', 'ขนาดบรรจุ', 'NSO-240'], ['balance', 'แก้ยอดคงเหลือ'], ['stock', 'รับเข้า / ตรวจนับ / ตัดชำรุด', 'NSO-240'], ['batch', 'รับพัสดุเข้าตามใบส่งของ'], ['near', 'เตือนรับซ้ำใกล้วันเดิม'], ['backdate', 'เพิ่มประวัติย้อนหลัง', 'NSO-240'], ['lot', 'แก้ไขล็อตที่รับเข้า', 'NSO-262']]],
  ['ใบเบิก', [['notes', 'การแจ้งเตือน'], ['reqDetail', 'จัดของ (ติ๊กหยิบทีละรายการ) + จ่ายของ', '2569/0150'], ['bulkPay', 'จ่ายของหลายใบพร้อมกัน'], ['expiry', 'ล็อตใกล้หมดอายุ'], ['reqEdit', 'แก้ไขใบเบิก', '2569/0150'], ['merge', 'รวมใบเบิก'], ['cancelReq', 'ยกเลิกใบเบิก', '2569/0149']]],
  ['รายงานและงบ', [['repSummary', 'สรุปรายงาน (PDF)'], ['repAnnual', 'รายงานบัญชีวัสดุประจำปี'], ['repValue', 'สรุปมูลค่ารับเข้า–จ่ายออก'], ['repStock', 'รายงานพัสดุคงเหลือ'], ['budDept', 'งบประมาณแผนก', 'OR'], ['budSet', 'ตั้งงบประมาณ'], ['budAdj', 'เพิ่ม / ลดงบ', 'ICU'], ['deptStats', 'สถิติแผนก', 'ICU']]],
  ['บริษัทและตั้งค่า', [['supDetail', 'รายละเอียดบริษัท', '0'], ['supEdit', 'เพิ่ม / แก้ไขบริษัท', '0'], ['realNo', 'ใส่เลขใบส่งของจริง', 'ชค-2569/005'], ['optEdit', 'แก้ไขหน่วยงาน', 'dept|ICU'], ['staffEdit', 'บัญชีเจ้าหน้าที่', '0'], ['clearDemo', 'ล้างข้อมูลทดลอง'], ['logout', 'ออกจากระบบ']]]
];
const FLOWS = [
  ['เบิกพัสดุ', 'ผู้ใช้', [['ค้นหาจากหน้าแรก', 'go', 'home'], ['เลือกพัสดุ / เบิกบ่อย', 'go', 'request'], ['กรอกชื่อ (จำไว้ให้)', 'm', 'slip'], ['ตรวจใบเบิก', 'm', 'confirmReq'], ['สำเร็จ · บันทึก PDF', 'm', 'success|2569/0151'], ['ติดตามสถานะ', 'go', 'mine']]],
  ['เบิกซ้ำรายการเดิม', 'ผู้ใช้', [['ใบเบิกของฉัน', 'go', 'mine'], ['ดูใบเดิม', 'm', 'myReq|2569/0148'], ['กดเบิกซ้ำ · ปรับจำนวน', 'go', 'request'], ['ตรวจและส่ง', 'm', 'confirmReq']]],
  ['จ่ายของตามใบเบิก', 'เจ้าหน้าที่', [['ได้รับแจ้งเตือน', 'm', 'notes'], ['งานวันนี้ · ใบที่รอนานสุด', 'go', 'dashboard'], ['ติ๊กหยิบทีละรายการ ของไม่พอแก้จำนวนได้', 'm', 'reqDetail|2569/0150'], ['จ่ายของ · ตัดสต็อกและงบ · เลิกทำได้', 'm', 'reqDetail|2569/0150']]],
  ['จ่ายหลายใบพร้อมกัน', 'เจ้าหน้าที่', [['กรองใบรอจัดของ', 'go', 'requests'], ['ติ๊กเลือกหลายใบ', 'go', 'requests'], ['ตรวจยอดแล้วจ่าย', 'm', 'bulkPay']]],
  ['รับพัสดุเข้าตามใบส่งของ', 'เจ้าหน้าที่', [['เลือกบริษัท', 'go', 'suppliers'], ['กรอกเลขใบส่งของ วันที่', 'm', 'batch'], ['ใส่จำนวน ราคา วันหมดอายุ', 'm', 'batch'], ['เตือนถ้ารับซ้ำ', 'm', 'near'], ['บันทึก · ยอดเพิ่ม', 'go', 'movements']]],
  ['ของมาก่อนเลขใบส่งของ', 'เจ้าหน้าที่', [['รับด้วยใบชั่วคราว', 'm', 'batch|temp'], ['ระบบตั้งเลข ชค-', 'go', 'tempdn'], ['บริษัทส่งเลขจริง', 'm', 'realNo|ชค-2569/005'], ['รายงานใช้เลขจริง', 'go', 'reports']]],
  ['ตรวจนับและตัดชำรุด', 'เจ้าหน้าที่', [['เปิดพัสดุ', 'm', 'item|NSO-150'], ['ตรวจนับ / ปรับยอด', 'm', 'stock|NSO-150|adjust'], ['ตัดชำรุด / สูญหาย', 'm', 'stock|NSO-011|lost'], ['ดูประวัติ', 'go', 'movements']]],
  ['งบประมาณและรายงานปี', 'เจ้าหน้าที่', [['ตั้งงบต้นปี', 'm', 'budSet'], ['จ่ายของ ตัดงบอัตโนมัติ', 'go', 'budget'], ['เพิ่ม / ลดงบระหว่างปี', 'm', 'budAdj|ICU'], ['รายงานบัญชีวัสดุประจำปี', 'm', 'repAnnual']]]
];
function pMap() {
  return `${pageHead('ทุกหน้าจอและป๊อปอัป', `${PAGES.length} หน้า ${POPS.reduce((a, g) => a + g[1].length, 0)} ป๊อปอัป และขั้นตอนการทำงานหลัก กดเพื่อเปิดดูได้ทุกอัน หน้าของเจ้าหน้าที่จะสลับเป็นโหมดเจ้าหน้าที่ให้เอง`, `<div class="seg"><button class="${S.staff ? '' : 'on'}" data-act="role" data-a="0">มุมมองผู้ใช้</button><button class="${S.staff ? 'on' : ''}" data-act="role" data-a="1">มุมมองเจ้าหน้าที่</button></div>`)}
  <h2>ขั้นตอนการทำงาน</h2><p class="mut sm" style="margin:4px 0 14px">แต่ละกล่องคือหน้าจอหรือป๊อปอัปที่ใช้ในขั้นนั้น กดเพื่อเปิด</p>
  <div class="grid">${FLOWS.map(([t, w, s]) => `<div class="card"><div class="row" style="margin-bottom:12px"><h3>${t}</h3><span class="tag plain ${w === 'ผู้ใช้' ? 'good' : ''}">${w}</span></div><div class="flow">${s.map(([x, k, v], i) => `<button class="s" data-${k === 'go' ? 'goto' : 'm'}="${v.split('|')[0]}" ${k === 'm' && v.includes('|') ? `data-a="${v.split('|').slice(1).join('|')}"` : ''}><span class="w ${k === 'go' ? 'st' : ''}">${i + 1} · ${k === 'go' ? 'หน้า' : 'ป๊อปอัป'}</span><b>${x}</b></button>`).join('')}</div></div>`).join('')}</div>
  <h2 class="sec">หน้าทั้งหมด</h2><div class="mapc" style="margin-top:14px">${PAGES.map(([r, t, w, d]) => `<div class="card"><div class="row"><h3 class="sp">${t}</h3><span class="tag plain ${w === 'ทุกคน' ? 'good' : ''}">${w}</span></div><p class="mut sm">${d}</p><div class="row"><button class="btn sm pri" data-goto="${r}">เปิดหน้า</button><span class="xs mut2">#${r}</span></div></div>`).join('')}</div>
  <h2 class="sec">ป๊อปอัปทั้งหมด</h2><div class="grid g2" style="margin-top:14px">${POPS.map(([g, l]) => `<div class="card"><h3>${g}</h3><div class="chips" style="margin-top:12px">${l.map(([m, t, a]) => `<button data-m="${m}" ${a ? `data-a="${a}"` : ''}>${t}</button>`).join('')}</div></div>`).join('')}</div>
  <p class="sample" style="margin:18px 0 30px">ต้นแบบนี้ใช้ข้อมูลตัวอย่าง ไม่เชื่อมกับ Google Sheet จริง ปุ่มบันทึกจะแสดงผลลัพธ์ให้ดูเท่านั้น</p>`;
}

// ---------- modals ----------
const line = (c, q, extra = '') => { const i = byCode[c]; return `<div class="li" style="cursor:default;padding:10px 0"><span class="thumb"><img src="${IMG(i.img)}" alt=""></span><span class="m"><b>${esc(i.name)}</b><small>${c} · ${baht(i.price)}/${i.unit}</small></span>${extra || `<span class="cnt">${q} ${i.unit}</span>`}</div>`; };
const fld = (l, inner, hint = '') => `<label class="fl">${l}${hint ? ` <small>${hint}</small>` : ''}${inner}</label>`;
const inp = (id, v = '', t = 'text', ph = '') => `<input class="in" id="${id}" type="${t}" value="${esc(v)}" ${ph ? `placeholder="${ph}"` : ''}>`;
const sel = (id, opts, v) => `<select class="in" id="${id}">${opts.map((o) => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
const supN = D.suppliers.map((s) => s[0]);
const foot = (save, label = 'บันทึก', cls = 'pri') => `<button class="btn" data-close>ยกเลิก</button><button class="btn ${cls}" data-save="${save}">${label}</button>`;

const M = {
  tour: () => { const sl = [['hero', 'เบิกพัสดุได้เองจากมือถือ', 'ดูสต็อกจริงก่อนเบิก ไม่ต้องเดินไปถามที่คลัง'], ['box', 'เลือกพัสดุ', 'ค้นหาชื่อหรือรหัส กด + ตามจำนวน ไม่เกินยอดคงเหลือ'], ['clipboard', 'กรอกชื่อและหน่วยงาน', 'ระบบใส่ผู้อนุมัติตามหน่วยงานให้เอง'], ['bell', 'ส่งแล้วได้ PDF ทันที', 'เจ้าหน้าที่ได้รับแจ้งเตือน และคุณบันทึกใบเบิกเก็บไว้ได้']]; const i = S.tour, s = sl[i]; return { t: 'วิธีใช้งาน', k: `${i + 1} จาก ${sl.length}`, w: 'sm', b: `<div class="tour"><div class="shot"><img src="${IMG(s[0])}" alt=""></div><h2>${s[1]}</h2><p class="mut" style="margin-top:6px">${s[2]}</p><div class="pg">${sl.map((_, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('')}</div></div>`, f: `<button class="btn" ${i ? 'data-act="tour" data-a="-1"' : 'data-close'}>${i ? 'ก่อนหน้า' : 'ข้าม'}</button><button class="btn pri" ${i < sl.length - 1 ? 'data-act="tour" data-a="1"' : 'data-close'}>${i < sl.length - 1 ? 'ถัดไป' : 'เริ่มใช้งาน'}</button>` }; },
  login: () => ({ t: 'เข้าสู่ระบบเจ้าหน้าที่', w: 'sm', b: `<div class="pin"><p class="mut sm" id="pmsg">ใส่ชื่อผู้ใช้ แล้วกดรหัส PIN 4 หลัก</p><input class="in" id="puser" value="${esc(S.user)}" aria-label="ชื่อผู้ใช้" style="text-align:center;max-width:260px" autocomplete="username"><div class="dots" id="pdots">${[0, 1, 2, 3].map((j) => `<i class="${j < S.pin.length ? 'on' : ''}"></i>`).join('')}</div><div class="pad">${[['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ']].map(([n, l]) => `<button data-act="key" data-a="${n}">${n}<small>${l}</small></button>`).join('')}<button class="x" data-close>ยกเลิก</button><button data-act="key" data-a="0">0</button><button class="x" data-act="key" data-a="del">ลบ</button></div><p class="xs mut2">ตัวอย่าง: ชื่อผู้ใช้ admin รหัส 1234</p></div>` }),
  menu: () => ({ t: 'เมนู', w: 'sm', b: `<div class="list">${(S.staff ? [...STAFF, ['users', 'สถิติผู้ใช้งาน'], ['board', 'Live board'], ['movements', 'ความเคลื่อนไหวสต็อก'], ['budget', 'งบประมาณแผนก'], ['tempdn', 'ใบส่งของชั่วคราว'], ['sheet', 'Google Sheet'], ['help', 'วิธีใช้งาน']] : PUB).map(([r, t]) => `<a class="li" href="#${r}" data-close style="text-decoration:none;color:inherit"><span class="m"><b>${t}</b></span>›</a>`).join('')}<a class="li" href="#map" data-close style="text-decoration:none;color:inherit"><span class="m"><b>ทุกหน้าจอและป๊อปอัป</b></span>›</a></div>`, f: S.staff ? `<button class="btn dang full" data-m="logout">${ic('out')}ออกจากระบบ</button>` : `<button class="btn ink full" data-m="login">${ic('lock')}เข้าสู่ระบบเจ้าหน้าที่</button>` }),
  callus: (c) => ({ t: 'ของหมดชั่วคราว', w: 'sm', b: `<div class="ok"><img src="${IMG(byCode[c || 'NSO-011'].img)}" alt="" style="width:110px"><h3 style="margin-top:8px">${esc(byCode[c || 'NSO-011'].name)}</h3><p class="mut" style="margin-top:6px">คงเหลือ 0 ติดต่องานพัสดุเพื่อสอบถามของเข้าหรือของทดแทนก่อนเบิก</p></div>`, f: `<button class="btn" data-close>ปิด</button><a class="btn pri" href="tel:0817345983">${ic('phone')}โทร ${D.phone}</a>` }),
  confirmReq: () => { const ln = Object.entries(S.cart).length ? Object.entries(S.cart) : [['NSO-240', 2], ['NSO-208', 10]]; const f = S.form; return { t: 'ตรวจใบเบิกก่อนส่ง', k: 'ขั้นที่ 3 จาก 3', b: `<div class="note" style="margin-bottom:10px"><span class="dept d-${f.dept}">${f.dept}</span><span><b>${esc((f.fn + ' ' + f.ln).trim() || 'สมหญิง ใจงาม')}</b><br><span class="sm mut">${deptName(f.dept)} · ผู้อนุมัติ ${head(f.dept)}</span></span></div>${ln.map(([c, q]) => line(c, q)).join('')}${f.note ? `<p class="sm mut">หมายเหตุ: ${esc(f.note)}</p>` : ''}`, f: `<button class="btn" data-close>กลับไปแก้</button><button class="btn pri" data-act="submit">ยืนยันส่งใบเบิก</button>` }; },
  slip: () => ({ t: 'ใบเบิก', k: `${cartN()} รายการ · ${fmt(cartQ())} หน่วย`, b: slipHTML('m') }),
  myReq: (no) => { const r = reqBy(no) || myReqs()[0]; return { t: `ใบเบิก ${r.no}`, k: `${r.at} · ${r.dept}`, b: `<div class="row">${stTag(r)}<span class="sm mut">${esc(r.who)} · ผู้อนุมัติ ${head(r.dept)}</span></div>${tline(r)}<div style="margin-top:14px">${r.lines.map(([c, q]) => line(c, q)).join('')}</div>${r.note ? `<p class="sm mut">หมายเหตุ: ${esc(r.note)}</p>` : ''}`, f: `<button class="btn sm" data-m="askFix" data-a="${r.no}">ขอแก้ไข / ยกเลิก</button><span class="sp"></span><button class="btn" data-save="บันทึก ใบเบิก-${r.no.replace('/', '-')}.pdf แล้ว (ตัวอย่าง)">${ic('dl')}PDF</button><button class="btn pri" data-act="repeat" data-a="${r.no}">เบิกซ้ำ</button>` }; },
  askFix: (no) => ({ t: 'ขอแก้ไขหรือยกเลิกใบเบิก', w: 'sm', b: `<p>ใบเบิกที่ส่งแล้วแก้ได้โดยเจ้าหน้าที่พัสดุ แจ้งเลขที่ใบเบิก <b>${esc(no || '2569/0151')}</b> และสิ่งที่ต้องการแก้</p><div class="note" style="margin-top:12px">${ic('info')}<span class="sm">ถ้าของยังไม่ถูกจัด เจ้าหน้าที่แก้จำนวนหรือยกเลิกให้ได้ทันที</span></div>`, f: `<button class="btn" data-close>ปิด</button><a class="btn pri" href="tel:0817345983">${ic('phone')}โทร ${D.phone}</a>` }),
  success: (no) => { const r = reqBy(no) || reqs[0]; return { t: '', w: 'sm', b: `<div class="ok">${confetti()}<div class="ck"><svg viewBox="0 0 64 64"><path d="M16 33.5l11 11L49 21"/></svg></div><h2>เบิกพัสดุเรียบร้อย</h2><div class="doc"><span class="sm mut">เลขที่เอกสาร</span><b>${r.no}</b></div><p class="sm mut" style="margin-top:8px">${r.lines.length} รายการ · เจ้าหน้าที่ได้รับแจ้งเตือนแล้ว</p><div class="tl"><div class="dn">ส่งแล้ว<br><span class="mut2">${r.at.slice(-5)}</span></div><div class="${r.paid ? 'dn' : 'on'}">กำลังจัดของ<br><span class="mut2">งานพัสดุ</span></div><div class="${r.paid ? 'dn' : ''}">รับของ<br><span class="mut2">ที่หน่วยงาน</span></div></div></div>`, f: `<a class="btn full" href="#mine" data-close>ดูใบเบิกของฉัน</a><button class="btn pri full" data-save="บันทึก ใบเบิก-${r.no.replace('/', '-')}.pdf แล้ว (ตัวอย่าง)">${ic('dl')}บันทึกเป็น PDF</button>` }; },
  item: (c) => { const i = byCode[c] || items[0], s = stOf(i); if (!S.staff) return { t: i.name, k: `${i.code} · ${i.cat}`, w: 'sm', b: `<div class="ok" style="text-align:left"><div class="thumb" style="width:100%;height:170px;border-radius:24px"><img src="${IMG(i.img)}" alt="" style="width:150px;height:150px"></div><div class="row" style="margin-top:14px"><span class="tag ${s}">${stTx[s]}</span><span class="sp"></span><span class="num" style="font-size:30px">${fmt(i.qty)} <small class="mut2" style="font-size:15px">${i.unit}</small></span></div><p class="sm mut" style="margin-top:6px">เก็บที่ ${i.loc} · ยอดอัปเดตเมื่อ 10:48${s === 'bad' ? ` · ของหมด ติดต่อ ${D.phone}` : ''}</p>${S.cart[i.code] ? `<div class="note good" style="margin-top:12px">${ic('check')}<span>อยู่ในใบเบิกแล้ว ${S.cart[i.code]} ${i.unit}</span></div>` : ''}</div>`, f: i.qty ? `<button class="btn" data-close>ปิด</button><a class="btn pri" href="#request" data-close data-act="addc" data-a="${i.code}">${S.cart[i.code] ? 'ไปที่ใบเบิก' : 'เบิกรายการนี้'}</a>` : `<button class="btn" data-close>ปิด</button><a class="btn pri" href="tel:0817345983">${ic('phone')}โทรถาม</a>` }; return { t: i.name, k: `${i.code} · ${i.cat}`, b: `<div class="row" style="align-items:center"><div class="thumb" style="width:110px;height:110px;border-radius:24px"><img src="${IMG(i.img)}" alt="" style="width:96px;height:96px"></div><div class="sp"><span class="tag ${s}">${stTx[s]}</span><p class="num" style="font-size:40px;margin-top:6px">${fmt(i.qty)} <small class="mut2" style="font-size:16px">${i.unit}</small></p><p class="sm mut">จุดสั่งซื้อ ${fmt(i.min)} · ${baht(i.price)}/${i.unit} · ${i.loc}</p></div></div>
      <h3 class="sec" style="margin-top:20px">ล็อตในคลัง</h3><div class="scroll"><table><thead><tr><th>ล็อต</th><th>รับเข้า</th><th>หมดอายุ</th><th class="r">คงเหลือ</th></tr></thead><tbody><tr><td>2412</td><td>16/12/2569</td><td><span class="tag warn">05/01/2570</span></td><td class="r num">${Math.round(i.qty * .4)}</td></tr><tr><td>2410</td><td>02/11/2569</td><td>30/06/2571</td><td class="r num">${i.qty - Math.round(i.qty * .4)}</td></tr></tbody></table></div>
      <h3 style="margin-top:18px">ความเคลื่อนไหวล่าสุด</h3><div class="xs mut" style="margin-top:6px;display:grid;gap:6px"><span>17/12 10:05 · รับเข้า +60 · จันทร์เพ็ญ</span><span>16/12 09:15 · จ่าย ICU −2 · ใบเบิก 2569/0146</span></div>`, f: S.staff ? `<button class="btn sm" data-m="itemEdit" data-a="${i.code}">${ic('edit')}แก้ไข</button><button class="btn sm" data-m="pack" data-a="${i.code}">ขนาดบรรจุ</button><button class="btn sm" data-m="backdate" data-a="${i.code}">ประวัติย้อนหลัง</button><button class="btn sm" data-m="stock" data-a="${i.code}|lost">ตัดชำรุด</button><button class="btn sm" data-m="stock" data-a="${i.code}|adjust">ตรวจนับ</button><button class="btn sm pri" data-m="stock" data-a="${i.code}|receive">รับเข้า</button>` : `<button class="btn" data-close>ปิด</button><a class="btn pri" href="#request" data-close data-act="addc" data-a="${i.code}">เบิกรายการนี้</a>` }; },
  itemEdit: (c) => { const i = byCode[c]; return { t: i ? 'แก้ไขข้อมูลพัสดุ' : 'เพิ่มพัสดุใหม่', k: i ? i.code : 'รหัสถัดไป NSO-302', b: `<div class="f">${fld('ชื่อพัสดุ', inp('ie1', i?.name))}<div class="f2">${fld('หมวดหมู่', sel('ie2', D.cats, i?.cat))}${fld('หน่วยนับ', sel('ie3', D.units, i?.unit))}${fld('จุดสั่งซื้อขั้นต่ำ', inp('ie4', i?.min ?? '', 'number'), 'เตือนเมื่อเหลือเท่านี้')}${fld('ราคาต่อหน่วย (บาท)', inp('ie5', i?.price ?? '', 'number'))}${fld('สถานที่เก็บ', sel('ie6', D.locs, i?.loc))}${fld('ยอดตั้งต้น', inp('ie7', i ? i.qty : 0, 'number'), i ? 'แก้ที่ ตรวจนับ' : '')}</div><label class="toggle"><span>ให้ผู้ใช้เห็นและเบิกได้</span><input type="checkbox" class="sw" id="ie8" checked></label></div>`, f: (i ? `<button class="btn dang" data-m="confirmDel" data-a="${i.code}">ลบ</button><span class="sp"></span>` : '') + foot(i ? 'บันทึกการแก้ไขแล้ว' : 'เพิ่มพัสดุแล้ว') }; },
  confirmDel: (c) => ({ t: 'ลบพัสดุนี้?', w: 'sm', b: `<p>${esc(byCode[c]?.name)} จะไม่แสดงในหน้าเบิก ประวัติเดิมยังอยู่ครบ</p>`, f: foot('ลบพัสดุแล้ว', 'ลบพัสดุ', 'dang fill') }),
  pack: (c) => { const i = byCode[c] || items[0]; return { t: 'ขนาดบรรจุ', k: i.name, w: 'sm', b: `<p class="mut sm">ใช้แปลงหน่วยตอนรับเข้า เช่น ซื้อเป็นลัง จ่ายเป็นกล่อง</p><div class="f" style="margin-top:12px"><div class="f2">${fld('หน่วยใหญ่', sel('pk1', ['ลัง', 'แพ็ค', 'กล่อง'], 'ลัง'))}${fld(`จำนวน ${i.unit} ต่อหน่วยใหญ่`, inp('pk2', 10, 'number'))}</div><div class="note">1 ลัง = 10 ${i.unit} · รับเข้า 3 ลัง จะเพิ่มสต็อก 30 ${i.unit}</div></div>`, f: foot('บันทึกขนาดบรรจุแล้ว') }; },
  balance: () => ({ t: 'แก้ยอดคงเหลือ', k: 'ตรวจนับทั้งคลังครั้งเดียว', w: 'lg', b: `<p class="mut sm">ใส่ยอดที่นับได้จริง ระบบบันทึกส่วนต่างเป็น "ปรับยอด" ให้อัตโนมัติ</p><div class="scroll" style="margin-top:10px"><table><thead><tr><th>พัสดุ</th><th class="r">ในระบบ</th><th class="r">นับได้</th><th class="r">ส่วนต่าง</th></tr></thead><tbody>${items.slice(0, 6).map((i, n) => `<tr><td class="b">${esc(i.name)}</td><td class="r num">${i.qty}</td><td class="r"><input class="in" id="bl${n}" type="number" value="${n === 1 ? i.qty - 2 : i.qty}" style="width:96px;text-align:right" aria-label="นับได้ ${esc(i.name)}"></td><td class="r num" style="color:${n === 1 ? 'var(--badf)' : 'var(--mut2)'}">${n === 1 ? '−2' : '0'}</td></tr>`).join('')}</tbody></table></div>`, f: foot('ปรับยอด 1 รายการแล้ว', 'บันทึกยอดที่นับ') }),
  stock: (a) => { const [c, t] = (a || 'NSO-240|receive').split('|'); const i = byCode[c] || items[0]; const T = { receive: 'รับเข้าสต็อก', adjust: 'ตรวจนับ / ปรับยอด', lost: 'ตัดชำรุด / สูญหาย' }; return { t: T[t], k: i.name, b: `<div class="seg" style="margin-bottom:14px">${Object.entries(T).map(([k, v]) => `<button class="${k === t ? 'on' : ''}" data-m="stock" data-a="${c}|${k}">${v}</button>`).join('')}</div><div class="f">${t === 'receive' ? `<div class="f2">${fld('จำนวนที่รับ', inp('sk1', '', 'number', '0'), i.unit)}${fld('ราคาต่อหน่วยล็อตนี้', inp('sk2', i.price, 'number'), 'บาท')}${fld('บริษัท', sel('sk3', ['- ไม่ระบุ -', ...supN], supN[0]))}${fld('เลขใบส่งของ', inp('sk4', '', 'text', 'เช่น IV-2569/0412'))}${fld('วันที่รับ', inp('sk5', '2026-12-17', 'date'))}${fld('วันหมดอายุ', inp('sk6', '', 'date'), 'ถ้ามี')}</div>` : t === 'adjust' ? `<div class="f2">${fld('ยอดในระบบ', `<input class="in" id="sk1" value="${i.qty}" disabled>`)}${fld('นับได้จริง', inp('sk2', i.qty, 'number'))}</div><div class="note">ส่วนต่างจะบันทึกเป็น "ปรับยอด" พร้อมชื่อผู้นับ</div>` : `<div class="f2">${fld('จำนวนที่ตัด', inp('sk1', 1, 'number'), i.unit)}${fld('สาเหตุ', sel('sk2', ['ชำรุด', 'สูญหาย', 'หมดอายุ'], 'ชำรุด'))}</div>`}${fld(t === 'receive' ? 'หมายเหตุ' : 'หมายเหตุ / เลขที่เอกสาร', inp('sk9'))}</div>`, f: foot(t === 'receive' ? 'รับเข้าแล้ว ยอดเพิ่มขึ้น' : t === 'adjust' ? 'บันทึกการตรวจนับแล้ว' : 'ตัดชำรุดแล้ว', 'บันทึก', t === 'lost' ? 'dang fill' : 'pri') }; },
  batch: (a) => { const temp = a === 'temp', s = supN[Number(a)] || supN[0]; return { t: temp ? 'รับพัสดุเข้า · ใบส่งของชั่วคราว' : 'รับพัสดุเข้าตามใบส่งของ', k: temp ? 'ระบบตั้งเลข ชค-2569/006 ให้' : s, w: 'lg', b: `<div class="f"><div class="f2">${fld('บริษัท / ผู้จำหน่าย', sel('bt1', supN, s))}${temp ? fld('เลขใบส่งของ', `<input class="in" id="bt2" value="ชค-2569/006 (ชั่วคราว)" disabled>`) : fld('เลขใบส่งของ', inp('bt2', '', 'text', 'เช่น IV-2569/0412'))}${fld('วันที่รับ', inp('bt3', '2026-12-17', 'date'))}${fld('ผู้รับ', inp('bt4', 'จันทร์เพ็ญ ใจดี'))}</div>
      <label class="search">${ic('search')}<input id="bt5" placeholder="ค้นหาพัสดุเพื่อเพิ่มลงใบส่งของ" aria-label="ค้นหาพัสดุ"></label>
      <div class="scroll"><table><thead><tr><th>พัสดุ</th><th class="r">จำนวน</th><th class="r">ราคา/หน่วย</th><th>หมดอายุ</th><th class="r">รวม</th></tr></thead><tbody>${[['NSO-262', 120, 95], ['NSO-240', 60, 160], ['NSO-146', 30, 48]].map(([c, q, p], n) => `<tr><td class="b">${esc(byCode[c].name)}</td><td class="r"><input class="in" id="bq${n}" type="number" value="${q}" style="width:86px;text-align:right" aria-label="จำนวน"></td><td class="r"><input class="in" id="bp${n}" type="number" value="${p}" style="width:96px;text-align:right" aria-label="ราคา"></td><td><input class="in" id="be${n}" type="date" style="width:160px" aria-label="หมดอายุ"></td><td class="r num">${baht(q * p)}</td></tr>`).join('')}<tr><td class="b" colspan="4" style="text-align:right">รวมทั้งใบ</td><td class="r num" style="font-size:18px">${baht(120 * 95 + 60 * 160 + 30 * 48)}</td></tr></tbody></table></div></div>`, f: `<button class="btn" data-close>ยกเลิก</button><button class="btn pri" data-m="near">บันทึกรับเข้า 3 รายการ</button>` }; },
  near: () => ({ t: 'รับซ้ำใกล้วันเดิม?', w: 'sm', b: `<div class="note warn">${ic('alert')}<span>หน้ากากอนามัย 3 ชั้น รับเข้า 120 กล่องไปแล้วเมื่อ <b>วันนี้ 10:05</b> จากใบส่งของ IV-2569/0412 ตรวจว่าไม่ได้ลงซ้ำ</span></div>`, f: `<button class="btn" data-close>กลับไปตรวจ</button><button class="btn pri" data-save="รับเข้า 3 รายการแล้ว ยอดคงเหลือเพิ่มขึ้น">ไม่ซ้ำ บันทึกต่อ</button>` }),
  backdate: (c) => ({ t: 'เพิ่มประวัติย้อนหลัง', k: byCode[c]?.name || items[0].name, b: `<p class="mut sm">ใช้บันทึกใบเบิกหรือการรับเข้าที่เกิดก่อนเริ่มใช้ระบบ ไม่กระทบยอดคงเหลือปัจจุบัน</p><div class="f" style="margin-top:12px"><div class="seg"><button class="on">จ่ายตามใบเบิกเดิม</button><button>รับเข้าย้อนหลัง</button></div><div class="f2">${fld('วันที่', inp('bd1', '2026-10-05', 'date'))}${fld('จำนวน', inp('bd2', 5, 'number'))}${fld('หน่วยงาน', sel('bd3', D.depts.map((d) => d[0]), 'ICU'))}${fld('เลขที่ใบเบิกเดิม', inp('bd4', '', 'text', 'ถ้ามี'))}</div></div>`, f: `<button class="btn" data-m="pickOld">เลือกจากใบเบิกที่มี</button><span class="sp"></span>${foot('เพิ่มประวัติย้อนหลังแล้ว')}` }),
  pickOld: () => ({ t: 'เลือกใบเบิกที่จะเพิ่ม', w: 'sm', b: `<div class="list">${reqs.slice(4).map((r) => `<button class="li" data-save="เพิ่มเข้าใบเบิก ${r.no} แล้ว"><span class="dept d-${r.dept}">${r.dept}</span><span class="m"><b>${r.no}</b><small>${r.who} · ${r.at}</small></span></button>`).join('')}</div>` }),
  notes: () => { const N = [['bad', 'ของหมด 4 รายการ', 'Alcohol Hand Rub gel, Foley no 18 และอีก 2 รายการ', '10 นาทีที่แล้ว', 'ดูรายการ', 'data-goto="items" data-flt="bad"'], ['info', 'ใบเบิกใหม่จาก ICU', 'สมหญิง ใจงาม · 2 รายการ', '10:42', 'จัดของ', 'data-m="reqDetail" data-a="2569/0151"'], ['warn', 'ใกล้หมดอายุ 2 ล็อต', 'Tegaderm ล็อต 2412 หมดอายุ 05/01/2570', '08:00', 'ดูล็อต', 'data-m="expiry"'], ['warn', 'งบ ICU และ OR เสี่ยงเกิน', 'ใช้เร็วกว่าเวลาที่ผ่านไปของปีงบ', 'เมื่อวาน', 'ดูงบ', 'data-goto="budget"'], ['info', 'ใบส่งของชั่วคราวรอเลขจริง 2 ใบ', 'ชค-2569/005, ชค-2569/004', 'เมื่อวาน', 'ใส่เลข', 'data-goto="tempdn"']]; return { t: 'การแจ้งเตือน', k: `${N.length} รายการใหม่`, b: `<div class="grid" style="gap:10px">${N.map(([l, t, d, w, bt, at]) => `<div class="note ntf ${l === 'info' ? '' : l}">${ic(l === 'info' ? 'info' : 'alert')}<span class="sp"><b>${t}</b><br><span class="sm">${d}</span><br><span class="xs mut2">${w}</span></span><button class="btn sm" ${at}>${bt}</button></div>`).join('')}</div>`, f: `<button class="btn" data-save="อ่านทั้งหมดแล้ว">อ่านทั้งหมด</button><button class="btn pri" data-goto="requests" data-flt="open">ใบเบิกรอจัดของ</button>` }; },
  expiry: () => ({ t: 'ล็อตใกล้หมดอายุ', k: 'ภายใน 30 วัน · จ่ายล็อตนี้ก่อน', b: `<div class="list">${EXP.map(([c, lot, exp, left, days]) => { const i = byCode[c]; return `<div class="li" style="cursor:default"><span class="thumb"><img src="${IMG(i.img)}" alt=""></span><span class="m"><b>${esc(i.name)}</b><small>ล็อต ${lot} · หมดอายุ ${exp} · ${i.loc}</small></span><span style="text-align:right"><span class="tag ${days <= 14 ? 'bad' : 'warn'}">อีก ${days} วัน</span><span class="num" style="display:block;margin-top:4px">${left} ${i.unit}</span></span></div>`; }).join('')}</div><p class="xs mut2" style="margin-top:10px">ตอนจัดของ ระบบจะแนะนำให้หยิบล็อตที่หมดอายุก่อน (FEFO)</p>`, f: `<button class="btn" data-m="stock" data-a="NSO-033|lost">ตัดหมดอายุ</button><button class="btn pri" data-save="ตั้งให้จ่ายล็อตใกล้หมดอายุก่อนแล้ว">จ่ายล็อตนี้ก่อน</button>` }),
  reqDetail: (no) => { const r = reqBy(no) || reqs[1]; const head1 = `<div class="note"><span class="dept d-${r.dept}">${r.dept}</span><span class="sp"><b>${esc(r.who)}</b><br><span class="sm mut">${deptName(r.dept)} · ผู้อนุมัติ ${head(r.dept)}</span></span>${r.paid ? '<span class="tag good">จ่ายแล้ว</span>' : waitMin(r) !== null ? `<span class="wait${waitMin(r) > 30 ? ' late' : ''}">รอ ${waitTx(waitMin(r))}</span>` : '<span class="tag warn">รอจ่าย</span>'}</div>${r.note ? `<p class="sm" style="margin-top:10px"><b>หมายเหตุ:</b> ${esc(r.note)}</p>` : ''}`;
    const tools = `<button class="btn sm dang" data-m="cancelReq" data-a="${r.no}">ยกเลิก</button><button class="btn sm" data-m="reqEdit" data-a="${r.no}">${ic('edit')}แก้ไข</button><button class="btn sm" data-save="บันทึก PDF แล้ว (ตัวอย่าง)">${ic('dl')}PDF</button><span class="sp"></span>`;
    if (r.paid) return { t: `ใบเบิก ${r.no}`, k: r.at, b: `${head1}<div style="margin-top:6px">${r.lines.map(([c, q]) => line(c, q, `<span style="text-align:right"><span class="cnt">${q} ${byCode[c].unit}</span><br><span class="xs mut2">${baht(q * byCode[c].price)}</span></span>`)).join('')}</div><div class="row" style="border-top:1px solid var(--line);padding-top:12px"><span class="sp b">รวม ${r.lines.length} รายการ</span><span class="num" style="font-size:22px">${baht(r.sum)}</span></div>`, f: `${tools}<button class="btn" data-close>ปิด</button>` };
    const pk = (S.pick[r.no] ||= {});
    return { t: `จัดของ · ${r.no}`, k: r.at, w: 'lg', b: `${head1}<div class="row" style="margin:14px 0 4px"><span class="b sp">หยิบตามรายการ แล้วติ๊กทีละบรรทัด</span><button class="btn sm ghost" data-act="pkAll" data-a="${r.no}">${ic('check')}หยิบครบทุกรายการ</button></div>
      <div class="pick">${r.lines.map(([c, q]) => { const i = byCode[c], can = Math.min(q, i.qty), give = pk[c]?.q ?? can; return `<label class="pkl${pk[c]?.ok ? ' got' : ''}${can < q ? ' short' : ''}"><input type="checkbox" data-act="pk" data-a="${r.no}|${c}" ${pk[c]?.ok ? 'checked' : ''} aria-label="หยิบ ${esc(i.name)} แล้ว"><span class="thumb"><img src="${IMG(i.img)}" alt=""></span><span class="m"><b>${esc(i.name)}</b><small>${i.loc} · คงเหลือ ${fmt(i.qty)} ${i.unit}${c === 'NSO-208' ? ' · จ่ายล็อต 2412 ก่อน' : ''}</small>${can < q ? `<small class="shortx">${can ? `มีไม่พอ ให้ได้ ${can} จาก ${q}` : 'ของหมด จ่ายไม่ได้'} ส่วนที่ขาดบันทึกเป็นค้างจ่าย</small>` : ''}</span><span class="give"><small class="mut2">ขอ ${q}</small><input class="in num pq" type="number" min="0" max="${can}" value="${give}" data-pq="${r.no}|${c}" aria-label="จำนวนที่จ่าย ${esc(i.name)}"><small class="mut2">${i.unit}</small></span></label>`; }).join('')}</div>
      <div class="row" style="border-top:1px solid var(--line);padding-top:12px;margin-top:6px"><span class="sp b" id="pkn"></span><span class="num" style="font-size:22px" id="pksum"></span></div><p class="xs mut2" style="margin-top:6px">จ่ายแล้วระบบตัดสต็อกและตัดงบ ${r.dept} ให้อัตโนมัติ · กดเลิกทำได้ภายใน 6 วินาที</p>`, f: `${tools}<button class="btn pri" id="pkpay" data-act="pay" data-a="${r.no}"></button>` }; },
  bulkPay: () => { S.bulk = (S.sel.length ? S.sel : ['2569/0151', '2569/0149']).filter((n) => !reqBy(n)?.paid); const rr = S.bulk.map(reqBy); return { t: `จ่ายของ ${rr.length} ใบพร้อมกัน`, w: 'sm', b: `<div class="list">${rr.map((r) => `<div class="li" style="cursor:default"><span class="dept d-${r.dept}">${r.dept}</span><span class="m"><b>${r.no}</b><small>${esc(r.who)} · ${r.lines.length} รายการ</small></span><span class="num">${baht(r.sum)}</span></div>`).join('')}</div><div class="note warn" style="margin-top:12px">${ic('alert')}<span>จ่ายตามจำนวนที่ขอทุกบรรทัด ถ้าบางรายการมีไม่พอ ระบบจ่ายเท่าที่มีและบันทึกค้างจ่ายให้</span></div>`, f: `<button class="btn" data-close>ยกเลิก</button><button class="btn pri" data-act="payMany">จ่ายของ ${rr.length} ใบ</button>` }; },
  reqEdit: (no) => { const r = reqBy(no) || reqs[1]; return { t: `แก้ไขใบเบิก ${r.no}`, b: `<div class="f2">${fld('ผู้เบิก', inp('re1', r.who))}${fld('หน่วยงาน', sel('re2', D.depts.map((d) => d[0]), r.dept))}</div><div style="margin-top:10px">${r.lines.map(([c, q], n) => line(c, q, `<div class="step"><button aria-label="ลด">−</button><b>${q}</b><button aria-label="เพิ่ม">+</button></div>`)).join('')}</div><button class="link">${ic('plus')} เพิ่มรายการ</button><div class="note warn" style="margin-top:10px">${ic('info')}<span class="sm">ถ้าจ่ายของไปแล้ว ส่วนต่างจะปรับสต็อกและงบให้อัตโนมัติ</span></div>`, f: foot('แก้ไขใบเบิกเรียบร้อย') }; },
  merge: () => { const ss = S.sel.length > 1 ? S.sel : ['2569/0151', '2569/0148']; const rr = ss.map(reqBy); return { t: `รวมใบเบิกเข้า ${rr[0].no}`, b: `<p class="mut sm">ใบอื่นจะถูกรวมรายการเข้าใบแรก และปิดเป็น "รวมแล้ว" ต้องเป็นหน่วยงานเดียวกัน</p><div class="list" style="margin-top:10px">${rr.map((r, i) => `<div class="li" style="cursor:default;padding:10px 0"><span class="dept d-${r.dept}">${r.dept}</span><span class="m"><b>${r.no} · ${r.who}</b><small>${r.lines.length} รายการ · ${baht(r.sum)}</small></span>${i ? '<span class="tag plain">รวมเข้า</span>' : '<span class="tag good">ใบหลัก</span>'}</div>`).join('')}</div>`, f: `<button class="btn" data-close>ยกเลิก</button><button class="btn pri" data-act="merged">รวมใบเบิก</button>` }; },
  cancelReq: (no) => ({ t: `ยกเลิกใบเบิก ${no || '2569/0149'}?`, w: 'sm', b: `<p>ใบเบิกจะถูกทำเครื่องหมายว่ายกเลิก ประวัติยังอยู่</p><label class="toggle"><span>คืนพัสดุเข้าสต็อก<br><small class="mut2">เลือกถ้าจ่ายของไปแล้วและได้ของคืน</small></span><input type="checkbox" class="sw" id="cr1" checked></label>${fld('เหตุผล', inp('cr2', '', 'text', 'เช่น เบิกซ้ำ'))}`, f: foot('ยกเลิกใบเบิกแล้ว คืนของเข้าสต็อก', 'ยกเลิกใบเบิก', 'dang fill') }),
  repSummary: () => ({ t: 'สรุปรายงาน (PDF)', b: `<div class="f"><div class="seg"><button class="on">รายเดือน</button><button>รายปีงบ</button><button>กำหนดเอง</button></div><div class="f2">${fld('เดือน', sel('rs1', ['ธันวาคม 2569', 'พฤศจิกายน 2569', 'ตุลาคม 2569'], 'ธันวาคม 2569'))}${fld('หน่วยงาน', sel('rs2', ['ทุกหน่วยงาน', ...D.depts.map((d) => d[0])], 'ทุกหน่วยงาน'))}</div><div class="paper"><b>ตัวอย่างหน้าแรก</b><p class="mut" style="margin-top:6px">สรุปการเบิกพัสดุ ธันวาคม 2569 · 38 ใบ · 9 หน่วยงาน · มูลค่า ฿48,210</p><div class="bar" style="margin-top:10px"><i style="width:62%"></i></div></div></div>`, f: foot('สร้าง สรุปการเบิก-ธ.ค.2569.pdf แล้ว (ตัวอย่าง)', 'สร้าง PDF') }),
  repAnnual: () => ({ t: 'รายงานบัญชีวัสดุประจำปี', k: `ปีงบ ${S.fy} · PDF แนวนอน`, w: 'lg', b: `<div class="f"><div class="f2">${fld('ปีงบประมาณ', sel('ra1', ['2570', '2569'], '2570'))}${fld('หมวดหมู่', sel('ra2', ['ทุกหมวด', ...D.cats], 'ทุกหมวด'))}</div><h3>คณะกรรมการ 7 ท่าน</h3><div class="sig">${['ประธานกรรมการ', 'กรรมการ', 'กรรมการ', 'กรรมการ', 'กรรมการ', 'กรรมการ', 'กรรมการและเลขานุการ'].map((p, n) => `<label class="fl">${p}<input class="in" id="sg${n}" placeholder="ชื่อ–สกุล"><input class="in" id="sp${n}" placeholder="พิมพ์ตำแหน่ง" style="margin-top:6px"></label>`).join('')}</div></div>`, f: foot('สร้าง รายงานบัญชีวัสดุ-2570.pdf แล้ว (ตัวอย่าง)', 'สร้าง PDF') }),
  repValue: () => ({ t: 'สรุปมูลค่ารับเข้า–จ่ายออก', b: `<div class="f"><div class="seg"><button>รับเข้า</button><button>จ่ายออก</button><button class="on">ทั้งสองอย่าง</button></div><div class="f2">${fld('ตั้งแต่', inp('rv1', '2026-10-01', 'date'))}${fld('ถึง', inp('rv2', '2026-12-17', 'date'))}</div><div class="grid g2 keep" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div class="paper"><p class="mut">รับเข้า</p><p class="num" style="font-size:26px;color:var(--goodf)">฿322,400</p></div><div class="paper"><p class="mut">จ่ายออก</p><p class="num" style="font-size:26px">฿466,500</p></div></div></div>`, f: foot('สร้างสรุปมูลค่าแล้ว (ตัวอย่าง)', 'สร้าง PDF') }),
  repStock: () => ({ t: 'รายงานพัสดุคงเหลือ', b: `<div class="f"><div class="f2">${fld('ณ วันที่', inp('rk1', '2026-12-17', 'date'))}${fld('แสดง', sel('rk2', ['ทุกรายการ', 'เฉพาะใกล้หมด/หมด', 'เฉพาะมีของ'], 'ทุกรายการ'))}</div><label class="toggle"><span>แสดงมูลค่าคงเหลือ</span><input type="checkbox" class="sw" id="rk3" checked></label><label class="toggle"><span>แยกตามสถานที่เก็บ</span><input type="checkbox" class="sw" id="rk4"></label></div>`, f: foot('สร้าง รายงานคงเหลือ.pdf แล้ว (ตัวอย่าง)', 'สร้าง PDF') }),
  lot: (c) => ({ t: 'แก้ไขล็อตที่รับเข้า', k: byCode[c]?.name || items[2].name, b: `<div class="f2">${fld('จำนวนที่รับ', inp('lt1', 120, 'number'))}${fld('ราคาต่อหน่วย', inp('lt2', 95, 'number'))}${fld('บริษัท', sel('lt3', supN, supN[0]))}${fld('เลขใบส่งของ', inp('lt4', 'IV-2569/0412'))}${fld('วันที่รับ', inp('lt5', '2026-12-17', 'date'))}${fld('วันหมดอายุ', inp('lt6', '2028-06-30', 'date'))}</div><div class="note" style="margin-top:12px">${ic('info')}<span class="sm">แก้จำนวนแล้วยอดคงเหลือปรับตาม ประวัติการแก้ไขบันทึกชื่อผู้แก้</span></div>`, f: foot('แก้ไขล็อตแล้ว') }),
  supDetail: (a) => { const [n, c, ph, em, k, y] = D.suppliers[Number(a) || 0]; return { t: n, k: 'บริษัทผู้จำหน่าย', b: `<div class="grid g2 keep" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div><p class="xs mut2">ผู้ติดต่อ</p><p class="b">${c}</p></div><div><p class="xs mut2">โทร</p><p class="b">${ph}</p></div><div><p class="xs mut2">อีเมล</p><p class="b">${em}</p></div><div><p class="xs mut2">ยอดซื้อปีนี้</p><p class="num" style="font-size:20px">${baht(y)} · ${k} ครั้ง</p></div></div><h3 style="margin-top:18px">ใบส่งของล่าสุด</h3><div class="list">${['IV-2569/0412 · 17/12/2569 · ฿22,440', 'IV-2569/0398 · 02/12/2569 · ฿18,200', 'IV-2569/0371 · 18/11/2569 · ฿31,000'].map((t) => `<div class="li" style="cursor:default;padding:10px 0"><span class="m"><b>${t}</b></span></div>`).join('')}</div>`, f: `<button class="btn" data-m="supEdit" data-a="${a}">${ic('edit')}แก้ไข</button><span class="sp"></span><button class="btn pri" data-m="batch" data-a="${a}">รับพัสดุเข้า</button>` }; },
  supEdit: (a) => { const s = a !== undefined && a !== '' ? D.suppliers[Number(a)] : null; return { t: s ? 'แก้ไขข้อมูลบริษัท' : 'เพิ่มบริษัท', b: `<div class="f">${fld('ชื่อบริษัท', inp('su1', s?.[0]))}<div class="f2">${fld('ผู้ติดต่อ', inp('su2', s?.[1]))}${fld('เบอร์โทร', inp('su3', s?.[2], 'tel', 'เช่น 02-555-0100'))}</div>${fld('อีเมล', inp('su4', s?.[3], 'email', 'เช่น sale@abc.example'))}${fld('หมายเหตุ', `<textarea class="in" id="su5"></textarea>`)}</div>`, f: foot(s ? 'บันทึกข้อมูลบริษัทแล้ว' : 'เพิ่มบริษัทแล้ว') }; },
  realNo: (no) => { const t = D.temps.find((x) => x[0] === no) || D.temps[0]; return { t: `ใส่เลขใบส่งของจริง · ${t[0]}`, w: 'sm', b: `<p class="mut sm">${t[1]} · รับ ${t[2]} · ${t[3]} รายการ</p><div class="f" style="margin-top:12px">${fld('เลขใบส่งของจริง', inp('rn1', t[5], 'text', 'เช่น IV-2569/0412'))}${fld('วันที่ในใบส่งของ', inp('rn2', '2026-12-17', 'date'))}</div><div class="note" style="margin-top:12px">${ic('info')}<span class="sm">ทุกล็อตในใบนี้เปลี่ยนเป็นเลขจริง รายงานจะใช้เลขจริง</span></div>`, f: foot('บันทึกเลขใบส่งของจริงแล้ว') }; },
  budDept: (d) => { const b = D.budgets.find((x) => x[0] === d) || D.budgets[2]; const p = Math.round((b[2] / b[1]) * 100); return { t: `งบประมาณ ${b[0]} · ปีงบ ${S.fy}`, k: deptName(b[0]), b: `<div class="row"><div class="sp"><p class="xs mut2">ตัดไปแล้ว</p><p class="num" style="font-size:30px">${baht(b[2])}</p></div><div><p class="xs mut2">งบ</p><p class="num" style="font-size:30px">${baht(b[1])}</p></div></div><div class="bar" style="height:12px;margin:10px 0"><i class="${p > 100 ? 'bad' : p >= 80 ? 'warn' : ''}" style="width:${Math.min(p, 100)}%"></i></div><p class="b" style="color:${p > 100 ? 'var(--badf)' : 'var(--goodf)'}">${p}% · ${p > 100 ? 'เกินงบ ' + baht(b[2] - b[1]) : 'คงเหลือ ' + baht(b[1] - b[2])}</p>${(() => { const pj = (b[2] / FY_MONTHS) * 12; return `<div class="note ${pj > b[1] ? 'warn' : ''}" style="margin-top:12px">${ic(pj > b[1] ? 'alert' : 'info')}<span>ใช้เดือนละประมาณ <b>${baht(b[2] / FY_MONTHS)}</b> ถ้าใช้อัตรานี้ทั้งปีจะใช้ <b>${baht(pj)}</b> ${pj > b[1] ? `เกินงบ ${baht(pj - b[1])} ควรคุยกับหัวหน้าหน่วยงานหรือขอเพิ่มงบ` : 'อยู่ในงบ'}</span></div>`; })()}<h3 style="margin-top:16px">ประวัติการตัดงบ</h3><div class="scroll"><table><thead><tr><th>วันที่</th><th>รายการ</th><th class="r">จำนวนเงิน</th></tr></thead><tbody><tr><td>17/12/2569</td><td>ใบเบิก 2569/0149</td><td class="r num">−฿1,402</td></tr><tr><td>10/12/2569</td><td>เพิ่มงบกลางปี</td><td class="r num" style="color:var(--goodf)">+฿20,000</td></tr><tr><td>05/12/2569</td><td>ใบเบิก 2569/0122</td><td class="r num">−฿3,880</td></tr></tbody></table></div>`, f: `<button class="btn" data-close>ปิด</button><button class="btn pri" data-m="budAdj" data-a="${b[0]}">เพิ่ม / ลดงบ</button>` }; },
  budSet: () => ({ t: `ตั้งงบประมาณ ปีงบ ${S.fy}`, w: 'lg', b: `<p class="mut sm">ใส่งบแต่ละหน่วยงานทั้งปี ระบบตัดงบเมื่อจ่ายของตามใบเบิก</p><div class="scroll" style="margin-top:10px"><table><thead><tr><th>หน่วยงาน</th><th class="r">งบทั้งปี (บาท)</th></tr></thead><tbody>${D.budgets.map(([d, b], n) => `<tr><td><span class="b">${d}</span> <span class="mut sm">${deptName(d)}</span></td><td class="r"><input class="in" id="bs${n}" type="number" value="${b}" style="width:150px;text-align:right" aria-label="งบ ${d}"></td></tr>`).join('')}</tbody></table></div>`, f: foot('ตั้งงบประมาณปีงบ 2570 แล้ว') }),
  budAdj: (d) => ({ t: `เพิ่ม / ลดงบ ${d || 'ICU'} · ปีงบ ${S.fy}`, w: 'sm', b: `<div class="f"><div class="seg"><button class="on">เพิ่มงบ</button><button>ลดงบ</button></div>${fld('จำนวนเงิน (บาท)', inp('ba1', 20000, 'number'))}${fld('เหตุผล', inp('ba2', '', 'text', 'เช่น งบกลางปี'))}</div>`, f: foot('ปรับงบแล้ว') }),
  deptStats: (d) => ({ t: `หน่วยงาน ${d || 'ICU'}`, k: deptName(d || 'ICU'), b: `<div class="grid g3 keep" style="grid-template-columns:repeat(3,minmax(0,1fr))">${[['ใบเบิกเดือนนี้', 14], ['ผู้เบิก', 6], ['มูลค่า', '฿12.4K']].map(([l, v]) => `<div class="paper"><p class="xs mut2">${l}</p><p class="num" style="font-size:24px">${v}</p></div>`).join('')}</div><h3 style="margin-top:16px">พัสดุที่เบิกบ่อย</h3>${[['NSO-240', 22], ['NSO-208', 60], ['NSO-078', 30]].map(([c, q]) => line(c, q)).join('')}`, f: `<button class="btn" data-close>ปิด</button><button class="btn pri" data-m="budDept" data-a="${d || 'ICU'}">ดูงบหน่วยงาน</button>` }),
  optEdit: (a) => { const [k, v] = (a || 'dept').split('|'); const T = { dept: 'หน่วยงาน', cat: 'หมวดหมู่', unit: 'หน่วยนับ', loc: 'สถานที่เก็บ' }; const dp = k === 'dept' && v ? D.depts.find((x) => x[0] === v) : null; return { t: `${v ? 'แก้ไข' : 'เพิ่ม'}${T[k]}`, w: 'sm', b: `<div class="f">${k === 'dept' ? `${fld('ชื่อย่อ', inp('oe1', dp?.[0]))}${fld('ชื่อเต็ม', inp('oe2', dp?.[1]))}${fld('ผู้อนุมัติ (หัวหน้าหน่วยงาน)', inp('oe3', dp?.[2]))}` : fld('ชื่อ', inp('oe1', v))}</div>`, f: (v ? `<button class="btn dang" data-save="ลบ${T[k]}แล้ว">ลบ</button><span class="sp"></span>` : '') + foot('บันทึกแล้ว') }; },
  staffEdit: (a) => { const s = a !== undefined && a !== '' ? D.staff[Number(a)] : null; return { t: s ? s[1] : 'เพิ่มบัญชีเจ้าหน้าที่', k: s ? 'บัญชีเจ้าหน้าที่' : '', w: 'sm', b: `<div class="f">${fld('ชื่อ–สกุล', inp('se1', s?.[1]))}${fld('ชื่อผู้ใช้', inp('se2', s?.[0], 'text', 'เช่น somchai'))}${fld(s ? 'ตั้ง PIN ใหม่' : 'PIN 4 หลัก', inp('se3', '', 'password', '••••'), s ? 'เว้นว่างถ้าไม่เปลี่ยน' : '')}${fld('บทบาท', sel('se4', ['เจ้าหน้าที่พัสดุ', 'ผู้ดูแลหลัก'], s?.[2] || 'เจ้าหน้าที่พัสดุ'))}</div>`, f: (s && Number(a) ? `<button class="btn dang" data-save="ลบบัญชีแล้ว">ลบบัญชี</button><span class="sp"></span>` : '') + foot('บันทึกบัญชีแล้ว') }; },
  clearDemo: () => ({ t: 'ล้างข้อมูลทดลองทั้งหมด?', w: 'sm', b: `<div class="note bad">${ic('alert')}<span>ใบเบิก 12 ใบ และความเคลื่อนไหว 40 รายการที่ลองทำในเบราว์เซอร์นี้จะหายไป ย้อนกลับไม่ได้ ข้อมูลใน Google Sheet จริงไม่ถูกแตะ</span></div>`, f: foot('ล้างข้อมูลทดลองแล้ว', 'ล้างข้อมูล', 'dang fill') }),
  logout: () => ({ t: 'ออกจากระบบ?', w: 'sm', b: `<p>คุณจันทร์เพ็ญ ใจดี · admin</p><p class="mut sm" style="margin-top:6px">เมนูเจ้าหน้าที่จะถูกซ่อน เครื่องนี้ยังใช้เบิกได้ตามปกติ</p>`, f: `<button class="btn" data-close>ยกเลิก</button><button class="btn ink" data-act="logout">${ic('out')}ออกจากระบบ</button>` })
};

let curM = null;
function openM(name, arg) {
  const def = M[name]?.(arg); if (!def) return;
  curM = [name, arg];
  const ov = $('#ov');
  ov.innerHTML = `<div class="ov" data-bg><div class="md ${def.w || ''}" role="dialog" aria-modal="true" aria-label="${esc(def.t || 'ป๊อปอัป')}"><header><h2>${def.k ? `<span class="k">${esc(def.k)}</span>` : ''}${esc(def.t)}</h2><button class="ib" data-close aria-label="ปิด">${ic('x')}</button></header><div class="bd">${def.b}</div>${def.f ? `<footer>${def.f}</footer>` : ''}</div></div>`;
  if (name === 'reqDetail') drawPick(arg);
  ov.querySelector('.md button:not([data-close]), .md input, .md a')?.focus({ preventScroll: true });
}
function drawPick(no) {
  const r = reqBy(no), btn = $('#pkpay'); if (!r || r.paid || !btn) return;
  const pk = S.pick[no] ||= {}, n = r.lines.length, ok = r.lines.filter(([c]) => pk[c]?.ok).length;
  const sum = r.lines.reduce((a, [c, q]) => a + (pk[c]?.q ?? Math.min(q, byCode[c].qty)) * byCode[c].price, 0);
  $('#pkn').textContent = `หยิบแล้ว ${ok} จาก ${n} รายการ`; $('#pksum').textContent = baht(sum);
  btn.disabled = ok < n; btn.textContent = ok < n ? `หยิบให้ครบก่อน (${ok}/${n})` : 'จ่ายของ · ตัดสต็อก';
  document.querySelectorAll('#ov .pkl').forEach((l) => l.classList.toggle('got', l.querySelector('[data-act="pk"]').checked));
}
const closeM = () => { $('#ov').innerHTML = ''; curM = null; };
let tt = 0;
let undoFn = null;
function toast(m, undo) { const t = $('#toast'); undoFn = undo || null; t.innerHTML = `${ic('check')}<span>${esc(m)}</span>${undo ? '<button class="undo" data-act="undo">เลิกทำ</button>' : ''}`; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; undoFn = null; }, undo ? 6000 : 2600); }

// ---------- actions ----------
const A = {
  rf: (v) => { S.rf = v; drawItems(); },
  if: (v) => { S.if = v; if (route() === 'items') drawIL(); },
  rc: (v) => { S.rc = v; drawItems(); },
  clearq: () => { S.rq = ''; $('#rq').value = ''; drawItems(); },
  hf: (v) => { S.hf = v; render(); }, hm: (v) => { S.hm = v; render(); }, mf: (v) => { S.mf = v; render(); }, tf: (v) => { S.tf = v; render(); },
  fy: (v) => { S.fy = Number(v); render(); },
  inc: (c, el) => { const i = byCode[c]; if ((S.cart[c] || 0) < i.qty && el?.closest('.it, .frow')) fly(el); if ((S.cart[c] || 0) >= i.qty) { toast(`เบิกได้สูงสุด ${fmt(i.qty)} ${i.unit} ตามสต็อก`); return; } S.cart[c] = (S.cart[c] || 0) + 1; drawReq(); },
  dec: (c) => { S.cart[c] = (S.cart[c] || 0) - 1; if (S.cart[c] <= 0) delete S.cart[c]; drawReq(); },
  rm: (c) => { delete S.cart[c]; drawReq(); toast(`เอา ${byCode[c].name} ออกแล้ว`); },
  clearCart: () => { S.cart = {}; drawReq(); },
  repeat: (no) => { const r = reqBy(no); const skip = []; S.cart = {}; r.lines.forEach(([c, q]) => { const m = byCode[c].qty; if (!m) skip.push(byCode[c].name); else S.cart[c] = Math.min(q, m); }); S.form.dept = r.dept; closeM(); location.hash = 'request'; toast(skip.length ? `ใส่ ${cartN()} รายการแล้ว · ${skip.join(', ')} หมด` : `ใส่ ${cartN()} รายการจาก ${no} แล้ว ปรับจำนวนได้`); },
  addc: (c) => { if (!S.cart[c] && byCode[c].qty) S.cart[c] = 1; if (route() === 'request') drawReq(); },
  toSlip: () => $('#slip')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
  review: () => { if (!cartN()) { toast('เลือกพัสดุก่อน แล้วค่อยตรวจใบเบิก'); return; } S.err = check(); if (Object.keys(S.err).length) { const inModal = curM?.[0] === 'slip', aside = $('#slip'); if (!inModal && (!aside || !aside.offsetParent)) openM('slip'); drawSlip(); const k = Object.keys(S.err)[0]; (curM?.[0] === 'slip' ? $('#m' + k) : $('#' + k))?.focus(); return; } openM('confirmReq'); },
  submit: () => { const f = S.form, who = (f.fn + ' ' + f.ln).trim() || 'สมหญิง ใจงาม'; const no = `2569/0${152 + reqs.length - 9}`; const ln = Object.entries(S.cart); reqs.unshift({ no, at: '17/12/2569 10:49', who, dept: f.dept, lines: ln.length ? ln : [['NSO-240', 2]], paid: false, note: f.note, mine: true, sum: ln.reduce((s, [c, q]) => s + byCode[c].price * q, 0) }); try { if (f.rem) localStorage.setItem('ui2-me', JSON.stringify({ fn: f.fn, ln: f.ln, dept: f.dept })); else localStorage.removeItem('ui2-me'); } catch (_) {} S.cart = {}; S.form.note = ''; openM('success', no); if (route() === 'request') drawReq(); },
  pay: (no) => { const r = reqBy(no); if (!r) return; const short = r.lines.filter(([c, q]) => (S.pick[no]?.[c]?.q ?? Math.min(q, byCode[c].qty)) < q).length; r.paid = true; S.sel = S.sel.filter((x) => x !== no); closeM(); render(); toast(`จ่ายของใบ ${no} แล้ว ตัดสต็อกและงบ ${r.dept}${short ? ` · ค้างจ่าย ${short} รายการ` : ''}`, () => { r.paid = false; render(); toast(`ยกเลิกการจ่ายใบ ${no} แล้ว คืนสต็อกและงบ`); }); },
  payMany: () => { const rr = (S.bulk || []).map(reqBy).filter((r) => r && !r.paid); rr.forEach((r) => (r.paid = true)); S.sel = []; closeM(); render(); toast(`จ่ายของ ${rr.length} ใบแล้ว ตัดสต็อกและงบให้แล้ว`, () => { rr.forEach((r) => (r.paid = false)); render(); toast('ยกเลิกการจ่ายแล้ว'); }); },
  undo: () => { const f = undoFn; undoFn = null; $('#toast').hidden = true; f?.(); },
  pk: (a, el) => { const [no, c] = a.split('|'); const pk = (S.pick[no] ||= {}); pk[c] = { ...(pk[c] || {}), ok: el.checked }; drawPick(no); },
  pkAll: (no) => { const r = reqBy(no), pk = (S.pick[no] ||= {}); r.lines.forEach(([c]) => (pk[c] = { ...(pk[c] || {}), ok: true })); document.querySelectorAll('#ov [data-act="pk"]').forEach((x) => (x.checked = true)); drawPick(no); },
  hd: (v) => { S.hd = v; render(); },
  resetH: () => { S.hq = ''; S.hd = 'all'; S.hf = 'all'; S.hm = 'all'; render(); },
  sel: (no, el) => { S.sel = el.checked ? [...S.sel, no] : S.sel.filter((x) => x !== no); render(); },
  clearSel: () => { S.sel = []; render(); },
  merged: () => { closeM(); S.sel = []; render(); toast('รวมใบเบิกเรียบร้อย'); },
  tour: (d) => { S.tour = Math.max(0, S.tour + Number(d)); openM('tour'); },
  key: (k) => { if (k === 'del') S.pin = S.pin.slice(0, -1); else if (S.pin.length < 4) S.pin += k; S.user = $('#puser')?.value || S.user; if (S.pin.length === 4) { if (S.user.trim() && S.pin === '1234') { S.pin = ''; S.staff = true; closeM(); location.hash = 'dashboard'; render(); toast('เข้าสู่ระบบแล้ว'); return; } S.pin = ''; openM('login'); $('#pdots').classList.add('err'); $('#pmsg').textContent = 'รหัสไม่ถูกต้อง ลองอีกครั้ง'; $('#pmsg').style.color = 'var(--badf)'; return; } openM('login'); },
  logout: () => { S.staff = false; closeM(); location.hash = 'home'; render(); toast('ออกจากระบบแล้ว'); },
  asStaff: () => { S.staff = true; render(); },
  role: (v) => { S.staff = v === '1'; render(); },
  fs: () => { document.documentElement.requestFullscreen?.().catch(() => toast('เบราว์เซอร์นี้เปิดเต็มจอไม่ได้')); }
};
const STAFF_R = new Set(Object.keys(R).filter((k) => R[k][2]));
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act],[data-m],[data-close],[data-save],[data-goto],[data-bg]');
  if (!t) return;
  if (t.hasAttribute('data-bg') && e.target !== t) return;
  if (t.dataset.act) { if (t.tagName === 'BUTTON') e.preventDefault(); A[t.dataset.act]?.(t.dataset.a, t); }
  if (t.dataset.m) { if (t.dataset.m === 'tour' && !t.closest('.md')) S.tour = 0; if (t.dataset.m === 'login') S.pin = ''; openM(t.dataset.m, t.dataset.a); return; }
  if (t.dataset.goto) { const g = t.dataset.goto, f = t.dataset.flt; if (f && g === 'requests') { S.hf = f; S.hm = 'all'; S.hd = 'all'; S.hq = ''; } if (f && g === 'items') { S.if = f; S.iq = ''; } closeM(); if (STAFF_R.has(g)) S.staff = true; if (location.hash === '#' + t.dataset.goto) render(); else location.hash = t.dataset.goto; window.scrollTo(0, 0); return; }
  if (t.dataset.save) { closeM(); toast(t.dataset.save); return; }
  if (t.hasAttribute('data-close') || t.hasAttribute('data-bg')) closeM();
});
document.addEventListener('input', (e) => { const t = e.target, f = t.dataset?.f; if (!f || f === 'dept') return; S.form[f] = t.type === 'checkbox' ? t.checked : t.value; if (S.err[f] && !check()[f]) { delete S.err[f]; t.classList.remove('bad'); t.removeAttribute('aria-describedby'); t.setAttribute('aria-invalid', 'false'); t.parentNode.querySelector('.err')?.remove(); } drawSteps(); });
document.addEventListener('change', (e) => { const t = e.target; if (t.dataset?.f === 'dept') { S.form.dept = t.value; drawSlip(); if ($('#ritems')) drawItems(); } if (t.dataset?.pq) { const [no, c] = t.dataset.pq.split('|'), r = reqBy(no), q = r.lines.find((l) => l[0] === c)[1], max = Math.min(q, byCode[c].qty); let v = Math.max(0, Math.min(Math.floor(Number(t.value) || 0), max)); if (Number(t.value) > max) toast(`จ่ายได้สูงสุด ${max} ${byCode[c].unit}`); t.value = v; const pk = (S.pick[no] ||= {}); pk[c] = { ...(pk[c] || {}), q: v }; drawPick(no); } if (t.dataset?.q) { const c = t.dataset.q, max = byCode[c].qty; let v = Math.floor(Number(t.value) || 0); if (v > max) toast(`เบิกได้สูงสุด ${fmt(max)} ${byCode[c].unit} ตามสต็อก`); v = Math.max(0, Math.min(v, max)); if (v) S.cart[c] = v; else delete S.cart[c]; drawReq(); } });
document.addEventListener('submit', (e) => { if (e.target.dataset?.act === 'hsearch') { e.preventDefault(); S.rq = $('#hq').value.trim(); S.rf = 'all'; S.rc = 'ทั้งหมด'; location.hash = 'request'; } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && curM) closeM(); });
addEventListener('hashchange', () => { closeM(); render(); window.scrollTo(0, 0); });

const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ staff: S.staff, cart: S.cart, form: S.form }));
const start = (d) => { try { const me = JSON.parse(localStorage.getItem('ui2-me') || 'null'); if (me) S.form = { ...S.form, ...me, rem: true }; } catch (_) {} if (d && typeof d === 'object') { if ('staff' in d) S.staff = !!d.staff; if (d.cart) S.cart = d.cart; if (d.form) S.form = { ...S.form, ...d.form }; } render(); let seen = false; try { seen = localStorage.getItem('ui2-tour') === '1'; localStorage.setItem('ui2-tour', '1'); } catch (_) { seen = true; } if (!seen && route() === 'home') openM('tour'); };
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});
}
