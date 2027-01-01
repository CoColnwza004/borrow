'use strict';

// ===================== Config & state =====================
const CONFIG = window.APP_CONFIG || {};
// เว็บทดสอบ = ลิงก์ preview ของ Cloudflare ที่ build จาก branch อื่น (ไม่ใช่ branch หลัก) ดู scripts/cf-headers.js
// ไม่แตะ Google Sheet จริง: ใช้ชีตสำเนา TEST_API_URL ถ้าตั้งไว้ ไม่งั้นใช้โหมดทดลอง (ข้อมูลอยู่ในเบราว์เซอร์)
const BUILD = window.BUILD_INFO || {};
const TEST_SITE = BUILD.test === true;
const API_URL = ((TEST_SITE ? CONFIG.TEST_API_URL : CONFIG.API_URL) || '').trim();
const DEMO = !API_URL;
const DEMO_KEY = 'supply-demo-db-v3';
const DEMO_PIN = '1234';
// สต็อก/แผนกล่าสุด (ข้อมูลสาธารณะเท่านั้น) เก็บไว้ในเครื่อง เพื่อเปิดหน้าได้ทันทีโดยไม่ต้องรอ Google Sheets
const CACHE_KEY = 'supply-public-cache-v1';
// ข้อมูลของเจ้าหน้าที่พัสดุ (มีชื่อผู้เบิก) เก็บเฉพาะในแท็บนี้ (sessionStorage) ปิดแท็บ/ออกจากระบบแล้วหายไป
const ADMIN_CACHE_KEY = 'supply-admin-cache-v1';
const ssGet = (k) => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } };
const ssSet = (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* เต็ม/ปิดไว้: ไม่ใช้แคช */ } };
const ssDel = (k) => { try { sessionStorage.removeItem(k); } catch { /* ignore */ } };
// จำข้อมูลล่าสุดไว้ เปิดหน้า/รีเฟรชครั้งถัดไปแสดงได้ทันทีโดยไม่ต้องรอ Google Sheets
function rememberDb() {
  if (DEMO) return;
  if (state.pin) ssSet(ADMIN_CACHE_KEY, JSON.stringify(state.db));
  else lsSet(CACHE_KEY, JSON.stringify(state.db));
}
const { STATUS, MOVE } = BorrowCore;

const state = {
  db: null,
  pin: sessionStorage.getItem('pin') || '',
  // ชื่อผู้ใช้ของเจ้าหน้าที่ (บัญชีแยกรายคน) · me = { username, name, master } ที่ Apps Script ตรวจแล้ว
  user: ssGet('user'),
  me: (() => { try { return JSON.parse(ssGet('me') || 'null'); } catch { return null; } })(),
  // ฟอร์มเบิก: จำนวนที่เลือกต่อพัสดุ { [item_id]: qty }
  picks: {},
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isAdmin = () => !!state.pin;
let saving = 0; // คำสั่งบันทึกที่ยังรอ Google Sheet ตอบ
const today = () => BorrowCore.ymd(new Date());
// ตัวจัดรูปแบบสร้างครั้งเดียว (toLocaleString สร้างใหม่ทุกครั้ง ช้ามากเมื่อแสดงหลายพันแถว)
const NUM_FMT = new Intl.NumberFormat('th-TH');
const MONEY_FMT = new Intl.NumberFormat('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DATE_FMT = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
const DT_FMT = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const DTS_FMT = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const fmtNum = (n) => NUM_FMT.format(Number(n || 0));
// เงินบาท ทศนิยม 2 ตำแหน่ง เช่น 1,250.50
const fmtMoney = (n) => MONEY_FMT.format(Number(n || 0));
const round2 = (n) => Math.round(n * 100) / 100;
const lsGet = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
const motionOK = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
// เด้งเบา ๆ เมื่อค่าเปลี่ยน (เช่น จำนวนในแถบยืนยัน)
// เล่นอนิเมชันเด้งซ้ำ: ทำในเฟรมถัดไป ตอนนั้นหน้าจัดเสร็จแล้ว (ถ้าอ่าน offsetWidth ทันทีหลังวาดรายการใหม่ ต้องจัดหน้าทั้งหน้าก่อน มือถือช้าลงมาก)
const bump = (el) => {
  if (!el || !motionOK()) return;
  requestAnimationFrame(() => { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); });
};
// ตัวเลขไหลจากค่าเดิมไปค่าใหม่ (เช่น ราคารวม) · wrap ใส่ข้อความรอบตัวเลข
function rollNum(el, from, to, fmt, wrap = (s) => s, dur = 520) {
  if (!el) return;
  cancelAnimationFrame(el._roll || 0);
  if (!motionOK() || from === to) { el.textContent = wrap(fmt(to)); return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    el.textContent = wrap(fmt(from + (to - from) * (1 - Math.pow(1 - k, 3))));
    if (k < 1) el._roll = requestAnimationFrame(step);
  };
  el._roll = requestAnimationFrame(step);
}
const FX_COLORS = ['#1d66dd', '#4d8ff0', '#8fb8f7', '#2bb39a', '#7ad3bd', '#f6b65c', '#ff8a7a', '#b9a7f5'];
// ประกายเล็ก ๆ กระจายออกจากจุดที่กด
function sparkBurst(rect, n = 10) {
  if (!rect || !motionOK()) return;
  const box = document.createElement('i');
  box.className = 'spark';
  box.style.left = rect.left + rect.width / 2 + 'px';
  box.style.top = rect.top + rect.height / 2 + 'px';
  document.body.append(box);
  for (let k = 0; k < n; k++) {
    const d = document.createElement('i');
    const a = (k / n) * Math.PI * 2 + Math.random() * 0.5;
    const r = 26 + Math.random() * 22;
    d.style.background = FX_COLORS[k % FX_COLORS.length];
    box.append(d);
    d.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * r}px,${Math.sin(a) * r}px) scale(.2)`, opacity: 0 }],
      { duration: 520 + Math.random() * 160, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
  }
  setTimeout(() => box.remove(), 760);
}
// พลุกระดาษฉลอง: วาดบน canvas ชั้นบนสุด (popover อยู่เหนือป๊อปอัป) · bursts = [{x, y, n, angle, spread, v, delay}]
function confetti(bursts) {
  if (!motionOK()) return;
  const cv = document.createElement('canvas');
  cv.className = 'confetti';
  cv.setAttribute('aria-hidden', 'true');
  const top = typeof cv.showPopover === 'function';
  if (top) cv.setAttribute('popover', 'manual');
  document.body.append(cv);
  try { if (top) cv.showPopover(); } catch { /* วาดใต้ป๊อปอัปก็ยังเห็นรอบ ๆ */ }
  const W = innerWidth, H = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = W * dpr;
  cv.height = H * dpr;
  const g = cv.getContext('2d');
  if (!g) { cv.remove(); return; }
  g.scale(dpr, dpr);
  const ps = [];
  const dense = Math.min(1, Math.max(0.55, W / 1000)); // จอเล็กใช้กระดาษน้อยลง ไม่บังข้อความ
  for (const b of bursts) {
    for (let k = 0; k < Math.round(b.n * dense); k++) {
      const a = (b.angle + (Math.random() - 0.5) * b.spread) * Math.PI / 180;
      const v = b.v * (0.5 + Math.random() * 0.65);
      ps.push({ x: b.x, y: b.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 6 + Math.random() * 6, h: 9 + Math.random() * 8,
        r: Math.random() * 6.3, vr: (Math.random() - 0.5) * 0.32, t: Math.random() * 6.3, vt: 0.08 + Math.random() * 0.1,
        c: FX_COLORS[(k * 7 + b.n) % FX_COLORS.length], round: Math.random() < 0.22, delay: b.delay || 0 });
    }
  }
  const END = 3600;
  const t0 = performance.now();
  let last = t0, age = 0;
  const frame = (now) => {
    const dt = Math.min(34, now - last) / 16.67; // เครื่องช้า: ฟิสิกส์ไม่กระโดด แต่เวลารวมยังจบตามกำหนด
    last = now;
    age = now - t0;
    g.clearRect(0, 0, W, H);
    const fade = Math.max(0, Math.min(1, (END - age) / 700));
    let alive = 0;
    for (const p of ps) {
      if (age < p.delay) { alive++; continue; }
      const drag = Math.pow(0.982, dt);
      p.vx *= drag;
      p.vy = p.vy * drag + 0.3 * dt;
      p.x += p.vx * dt + Math.sin(p.t) * 0.6;
      p.y += p.vy * dt;
      p.r += p.vr * dt;
      p.t += p.vt * dt;
      if (p.y > H + 40) continue;
      alive++;
      g.save();
      g.globalAlpha = fade;
      g.translate(p.x, p.y);
      g.rotate(p.r);
      g.scale(1, Math.cos(p.t));
      g.fillStyle = p.c;
      if (p.round) { g.beginPath(); g.arc(0, 0, p.w / 2, 0, 6.29); g.fill(); } else g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      g.restore();
    }
    if (alive && age < END) requestAnimationFrame(frame); else cv.remove();
  };
  requestAnimationFrame(frame);
}

// th-TH แสดงปี พ.ศ. อัตโนมัติ
function fmtDate(s) {
  if (!s) return '-';
  const d = new Date(s.slice(0, 10) + 'T00:00:00');
  return isNaN(d) ? s : DATE_FMT.format(d);
}
function fmtDateTime(s) {
  if (!s) return '-';
  const d = new Date(s.replace(' ', 'T'));
  // วันเวลาที่เบิกแสดงถึงวินาที (ข้อมูลเก่าที่ไม่มีวินาทีแสดงแค่นาที)
  const sec = /\d{2}:\d{2}:\d{2}/.test(s);
  return isNaN(d) ? s : (sec ? DTS_FMT : DT_FMT).format(d);
}

// ไอคอนปุ่มจำนวน (คมชัด อยู่กึ่งกลางพอดี)
const IC = {
  minus: '<svg viewBox="0 0 24 24"><path d="M5 11h14v2H5z"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M9 3h6l1 2h4v2H4V5h4l1-2ZM6 9h12l-1 11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 9Z"/></svg>',
};
const TOAST_IC = {
  ok: '<svg viewBox="0 0 24 24"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2Z"/></svg>',
  err: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 15h-2v-2h2v2Zm0-4h-2V7h2v6Z"/></svg>',
};
const ICON = {
  user: '<svg viewBox="0 0 24 24"><path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5Z"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7V7Z"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M1 21h22L12 2 1 21Zm12-3h-2v-2h2v2Zm0-4h-2v-4h2v4Z"/></svg>',
  truck: '<svg viewBox="0 0 24 24"><path d="M20 8h-3V4H3a2 2 0 0 0-2 2v11h2a3 3 0 0 0 6 0h6a3 3 0 0 0 6 0h2v-5l-3-4ZM6 18.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm13.5-9 1.96 2.5H17V9.5h2.5ZM18 18.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z"/></svg>',
  tv: '<svg viewBox="0 0 24 24"><path d="M21 3H3a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5v2h8v-2h5a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Zm0 14H3V5h18v12Z"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><path d="M6.62 10.79a15.2 15.2 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24c1.12.37 2.33.57 3.57.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2Z"/></svg>',
  full: '<svg viewBox="0 0 24 24"><path d="M7 14H5v5h5v-2H7v-3Zm-2-4h2V7h3V5H5v5Zm12 7h-3v2h5v-5h-2v3ZM14 5v2h3v3h2V5h-5Z"/></svg>',
  box: '<svg viewBox="0 0 24 24"><path d="M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 2.3L18.7 8 12 11.7 5.3 8 12 4.3ZM5 9.7l6 3.3v6.6l-6-3.3V9.7Zm8 9.9V13l6-3.3v6.6l-6 3.3Z"/></svg>',
  withdraw: '<svg viewBox="0 0 24 24"><path d="M5 20h14v-2H5v2Zm7-3 6-6-1.4-1.4-3.6 3.6V3h-2v10.2L7.4 9.6 6 11l6 6Z"/></svg>',
  search: '<svg viewBox="0 0 24 24"><path d="M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5Zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9Z"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M9.3 6.7 10.7 5.3 17.4 12l-6.7 6.7-1.4-1.4 5.3-5.3-5.3-5.3Z"/></svg>',
  doc: '<svg viewBox="0 0 24 24"><path d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm7 1.5V9h5.5L13 3.5ZM8 13v2h8v-2H8Zm0 4v2h5v-2H8Z"/></svg>',
  sheet: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm-1 1.8L18.2 9H13V3.8ZM7 11h10v8H7v-8Zm1.5 1.5v1.5h3v-1.5h-3Zm4.5 0v1.5h2.5v-1.5H13Zm-4.5 3V17h3v-1.5h-3Zm4.5 0V17h2.5v-1.5H13Z"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M5 3h11a3 3 0 0 1 3 3v15H7a2 2 0 0 1-2-2V3Zm2 14v2h10v-2H7Zm0-12v10h10V6a1 1 0 0 0-1-1H7Zm2 2h6v2H9V7Zm0 3h6v2H9v-2Z"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 2.6 7.3 7.3l1.4 1.4L11 6.4V15h2V6.4l2.3 2.3 1.4-1.4L12 2.6ZM5 10v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V10h-3v2h1v8H7v-8h1v-2H5Z"/></svg>',
  dots: '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 3h7v7h-2V6.4l-9.3 9.3-1.4-1.4L17.6 5H14V3ZM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><path d="M7 2h2v2h6V2h2v2h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2V2ZM5 9v10h14V9H5Zm2 2h4v4H7v-4Z"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M12 3C6.5 3 2 6.6 2 11c0 3.9 3.5 7.2 8.3 7.9.3.1.8.2.9.5.1.3.1.7 0 1l-.1.9c0 .3-.2 1 .9.5s6-3.5 8.2-6.1C21.6 14.1 22 12.6 22 11c0-4.4-4.5-8-10-8Z"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z"/></svg>',
};

// ===================== Data layer =====================
// โหมดทดลอง: เก็บใน localStorage / โหมดจริง: เรียก Google Apps Script
// ข้อความบอกสาเหตุที่พบบ่อยเมื่อเชื่อม Apps Script ไม่ได้ ให้เจ้าหน้าที่แก้ได้เอง
const DEPLOY_HINT = 'ตรวจใน Apps Script: Deploy → Manage deployments → "ดำเนินการในฐานะ" = ฉัน (Me) และ "ผู้ที่มีสิทธิ์เข้าถึง" = ทุกคน (Anyone)';
// เวลาที่ใช้ล่าสุดต่อประเภทคำขอ (โหลด / บันทึก) แสดงในหน้า Google Sheet ของเจ้าหน้าที่
const timings = {};
async function remote(action, payload) {
  let res;
  const t0 = performance.now();
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // text/plain เพื่อไม่ให้ติด CORS preflight
      body: JSON.stringify({ action, payload, pin: state.pin, user: state.user }),
    });
  } catch {
    // Google ส่งหน้าเข้าสู่ระบบแทนข้อมูล (สิทธิ์ไม่ใช่ Anyone) หรืออินเทอร์เน็ตหลุด
    throw new Error(navigator.onLine === false ? 'ไม่มีการเชื่อมต่ออินเทอร์เน็ต' : 'เชื่อมต่อ Google Sheets ไม่ได้ — ' + DEPLOY_HINT);
  }
  if (!res.ok) throw new Error('เชื่อมต่อ Google Sheets ไม่สำเร็จ (' + res.status + ') — ' + DEPLOY_HINT);
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(/doPost|function not found|ไม่พบฟังก์ชัน/i.test(text)
      ? 'Apps Script ไม่มีฟังก์ชัน doPost — วางโค้ด AllInOne.gs ให้ครบทั้งไฟล์ บันทึก แล้ว Deploy ใหม่'
      : 'Apps Script ตอบกลับไม่ใช่ข้อมูลของระบบ — ' + DEPLOY_HINT);
  }
  if (!data.ok) {
    const msg = data.error || 'เกิดข้อผิดพลาด';
    throw new Error(/ไม่รู้จักคำสั่ง/.test(msg) ? msg + ' — Apps Script ยังเป็นเวอร์ชันเก่า: วาง AllInOne.gs ล่าสุด แล้ว Deploy → Manage deployments → New version' : msg);
  }
  if (data.ms) timings[action === 'load' || action === 'checkPin' ? 'load' : 'save'] = { ...data.ms, all: Math.round(performance.now() - t0), action, at: new Date() };
  if (data.sheet) state.sheet = data.sheet; // ลิงก์ Google Sheet ส่งมาเฉพาะคำขอที่มี PIN เจ้าหน้าที่
  if (data.me) setMe(data.me);
  if (data.line) state.line = data.line; // สถานะแจ้งเตือน LINE OA (เจ้าหน้าที่)
  // Apps Script เวอร์ชันเก่า (ก่อนมีแท็บหน่วยนับ / สถานที่เก็บ / ราคา) ส่งข้อมูลเจ้าหน้าที่มาโดยไม่มี units
  if (state.pin && data.state) { state.oldServer = !('units' in data.state); state.noBudget = !('budgets' in data.state); }
  if (data.state?.items?.length) state.noPack = !('pack_qty' in data.state.items[0]);
  if (state.pin && data.state?.requests?.length) state.noRcv = !('received_at' in data.state.requests[0]);
  if (state.pin && data.state?.requests?.length) state.noStage = !('prep' in data.state.requests[0]);
  return data;
}

// ข้อมูลพัสดุตั้งต้น (52 KB) ใช้เฉพาะโหมดทดลอง จึงโหลดเมื่อจำเป็นเท่านั้น
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('โหลดไฟล์ ' + src + ' ไม่สำเร็จ'));
    document.head.appendChild(s);
  });
}

function demoLoad() {
  try {
    const saved = localStorage.getItem(DEMO_KEY);
    if (saved) return BorrowCore.normalize(JSON.parse(saved));
  } catch { /* ใช้ข้อมูลตัวอย่าง */ }
  const db = BorrowCore.seed(new Date());
  demoSave(db);
  return db;
}
function demoSave(db) {
  lsSet(DEMO_KEY, JSON.stringify(db));
}

// โหมดทดลอง: demoDb = ข้อมูลเต็ม ส่วน state.db = สิ่งที่ผู้ใช้คนนี้เห็น (เหมือนที่ Apps Script ส่งมา)
let demoDb = null;
// บัญชีเจ้าหน้าที่ของโหมดทดลอง (เก็บในเบราว์เซอร์นี้) · admin ใช้รหัส 1234
const DEMO_STAFF_KEY = 'supply-demo-staff-v1';
const demoStaff = () => { try { return JSON.parse(lsGet(DEMO_STAFF_KEY) || '[]'); } catch { return []; } };
const demoWho = () => BorrowCore.staffLogin(demoStaff(), state.user || BorrowCore.MASTER_USER, state.pin, DEMO_PIN);
const demoView = (keep) => structuredClone(demoWho() ? demoDb : BorrowCore.publicView(demoDb, keep));
function setMe(me) {
  state.me = me;
  ssSet('me', JSON.stringify(me));
}
// ออกจากโหมดเจ้าหน้าที่ (กดออก / รหัสถูกเปลี่ยน)
function clearLogin() {
  state.pin = '';
  state.user = '';
  state.me = null;
  sessionStorage.removeItem('pin');
  ssDel('user');
  ssDel('me');
}

const store = {
  async load() {
    if (DEMO) {
      if (typeof SEED_DATA === 'undefined') await loadScript('seed-data.js');
      demoDb = demoLoad();
      state.db = demoView(0);
    } else {
      state.db = BorrowCore.normalize((await remote('load')).state);
      state.syncedAt = new Date();
      rememberDb();
    }
  },
  // ทุกคำสั่งที่บันทึกข้อมูล: ป๊อปอัปกลางจอ "กำลังดำเนินการ" → "สำเร็จ"
  // done = false: หน้าถัดไปแสดงผลสำเร็จเอง · done = (result) => [หัวข้อ, รายละเอียด] ข้อความสำเร็จเฉพาะงาน
  async act(action, payload, { quiet = false, done = true, busy } = {}) {
    const text = ACT_TEXT[action] || ACT_TEXT.default;
    const hud = quiet ? null : progressHud(...(busy || text.slice(0, 2)));
    try {
      const result = await this.run(action, payload);
      if (hud) done ? hud.success(...(typeof done === 'function' ? done(result) : text.slice(2))) : hud.close();
      return result;
    } catch (e) {
      // Apps Script เวอร์ชันเก่ายังไม่มีคำสั่งใหม่
      if (/^ไม่รู้จักคำสั่ง/.test(e.message)) e.message = 'Apps Script ยังเป็นเวอร์ชันเก่า: วาง AllInOne.gs ล่าสุด แล้ว Deploy → Manage deployments → New version ก่อน';
      if (hud) { hud.fail(e.message); e.shown = true; }
      throw e;
    }
  },
  // ถามข้อมูลแบบอ่านอย่างเดียว ไม่เปลี่ยน state.db (หน้าเช็คตั๋ว: สถานะใบเบิกจากเครื่องนี้ myRequests)
  async query(action, payload) {
    if (DEMO) {
      if (!demoDb) await this.load();
      return structuredClone(BorrowCore[action](demoDb, payload, new Date()));
    }
    return (await remote(action, payload)).result;
  },
  async run(action, payload) {
    // บัญชีเจ้าหน้าที่: ไม่ได้อยู่ในชีต ข้อมูลพัสดุไม่เปลี่ยน
    const staff = BorrowCore.STAFF_ACTIONS.includes(action);
    if (DEMO) {
      const who = demoWho();
      if (who) setMe(who);
      if (staff) {
        const acc = demoStaff();
        const out = BorrowCore.staffRun(acc, action, payload, who, { now: new Date(), salt: crypto.randomUUID?.() || String(Math.random()).slice(2) });
        lsSet(DEMO_STAFF_KEY, JSON.stringify(acc));
        return out;
      }
      // เจ้าหน้าที่รีเฟรชหน้า: ตรวจรหัสก่อนโหลดข้อมูล → โหลดข้อมูลทดลองก่อน
      if (!demoDb) { if (typeof SEED_DATA === 'undefined') await loadScript('seed-data.js'); demoDb = demoLoad(); }
      const db = structuredClone(demoDb); // ถ้า error กลางทาง ข้อมูลเดิมไม่เสีย
      const result = BorrowCore.run(db, action, payload, { isAdmin: !!who, user: who?.name || '' });
      demoDb = db;
      demoSave(db);
      state.db = demoView(action === 'createRequest' ? result : 0);
      return result;
    }
    saving++;
    let data;
    try { data = await remote(action, payload); } finally { saving--; }
    if (staff) return data.result;
    state.db = BorrowCore.normalize(data.state);
    state.syncedAt = new Date();
    if (state.pin) rememberDb(); // ผู้ใช้ทั่วไป: ไม่เก็บใบเบิกที่มีชื่อผู้เบิกไว้ในเครื่อง
    return data.result;
  },
  // เช็คตั๋ว: ชื่อจริง + แผนก → เฉพาะใบที่ตรง (ไม่บันทึก ไม่เปลี่ยนข้อมูลในหน้า)
  async tickets(payload) {
    if (DEMO) return BorrowCore.run(demoDb, 'findTickets', payload, {});
    return (await remote('findTickets', payload)).result;
  },
};
// ข้อความป๊อปอัป: [กำลังทำ, รายละเอียด, สำเร็จ, รายละเอียด]
const ACT_TEXT = {
  createRequest: ['กำลังบันทึกใบเบิก', 'กำลังตัดสต็อกและบันทึกลง Google Sheet…', 'บันทึกใบเบิกเรียบร้อย', ''],
  addBudget: ['กำลังบันทึกงบประมาณ', 'กำลังบันทึกลง Google Sheet…', 'บันทึกงบประมาณเรียบร้อย', ''],
  setBudgets: ['กำลังบันทึกงบประมาณ', 'กำลังบันทึกลง Google Sheet…', 'บันทึกงบประมาณเรียบร้อย', ''],
  removeBudget: ['กำลังลบรายการงบ', 'กำลังบันทึกลง Google Sheet…', 'ลบรายการงบเรียบร้อย', ''],
  saveItem: ['กำลังบันทึกข้อมูลพัสดุ', 'กำลังบันทึกลง Google Sheet…', 'บันทึกข้อมูลพัสดุเรียบร้อย', ''],
  stock: ['กำลังบันทึกสต็อก', 'กำลังปรับยอดและบันทึกลง Google Sheet…', 'บันทึกสต็อกเรียบร้อย', 'ยอดคงเหลืออัปเดตแล้ว'],
  addMaster: ['กำลังเพิ่มรายการ', 'กำลังบันทึกลง Google Sheet…', 'เพิ่มเรียบร้อย', ''],
  removeMaster: ['กำลังลบรายการ', 'กำลังบันทึกลง Google Sheet…', 'ลบเรียบร้อย', ''],
  deleteRequest: ['กำลังลบใบเบิก', 'กำลังบันทึกลง Google Sheet…', 'ลบใบเบิกเรียบร้อย', ''],
  mergeRequests: ['กำลังรวมใบเบิก', 'กำลังบันทึกลง Google Sheet…', 'รวมใบเบิกเรียบร้อย', ''],
  default: ['กำลังดำเนินการ', 'กรุณารอสักครู่…', 'ดำเนินการสำเร็จ', ''],
};

// ===================== Derived views =====================
function itemsView() {
  return state.db.items.slice().sort((a, b) => a.code.localeCompare(b.code));
}
// ค้นหาผ่านดัชนีของ BorrowCore (เร็วแม้มีใบเบิกหลายพันใบ)
function itemById(id) {
  return BorrowCore.byId(state.db.items, id);
}
// ls = รายการพัสดุของใบนี้ (ผลเช็คตั๋วส่งมาเอง ไม่ได้อยู่ใน state.db) · ไม่ใช่ array (เช่น index จาก .map) = อ่านจาก state.db
function requestView(r, ls) {
  const lines = (Array.isArray(ls) ? ls : BorrowCore.lines(state.db, r.id)).map((l) => {
    const item = itemById(l.item_id) || { name: '(ลบแล้ว)', code: '', unit: '', available_qty: 0, price: 0 };
    // ราคา ณ วันที่เบิก · ใบที่เบิกก่อนใส่ราคาใช้ราคาปัจจุบันของพัสดุ (เหมือน BorrowCore.linePrice)
    const price = l.price > 0 ? l.price : item.price || 0;
    // short = ส่วนที่เบิกเกินยอดคงเหลือ (ทำให้ยอดติดลบ) แสดงเป็นข้อมูล · มูลค่าคิดเต็มจำนวนที่เบิก (เหมือน BorrowCore.lineValue)
    const short = Math.min(l.qty, Number(l.short_qty) || 0);
    return { ...l, name: item.name, code: item.code, unit: item.unit, available_qty: item.available_qty, price, short, value: round2(l.qty * price), pcs: pcsText(item, l.qty) };
  });
  return {
    ...r,
    items: lines,
    total: round2(lines.reduce((s, l) => s + l.value, 0)),
    item_summary: lines.map((l) => `${l.name} ×${l.qty}${l.pcs ? ` (${l.pcs})` : ''}`).join(', '),
    department_full: deptFull(r.department),
    // ผู้เบิกในใบเบิก = หัวหน้าแผนก → ตำแหน่ง "หัวหน้า..." ของแผนกนั้นเสมอ (ใบเก่าที่ไม่มีหัวหน้าไม่มีตำแหน่ง)
    head_title: r.head_name ? r.head_position || headTitle(r.department) : '',
  };
}
// จำผลไว้จนกว่าข้อมูลจะเปลี่ยน (หน้า ประวัติเบิก / ภาพรวม เรียกซ้ำทุกครั้งที่พิมพ์ค้นหา)
let rvCache = { db: null, list: [] };
function requestsView() {
  if (rvCache.db !== state.db) rvCache = { db: state.db, list: state.db.requests.map(requestView).sort((a, b) => b.id - a.id) };
  return rvCache.list;
}
const isLow = (i) => i.available_qty <= i.min_qty;
// ===================== ขนาดบรรจุ: 1 กล่อง = 100 ชิ้น (สต็อกและราคายังนับเป็นหน่วยนับเดิม) =====================
const BIG_UNITS = ['กล่อง', 'โหล', 'แพ็ค', 'แพค', 'ห่อ', 'ลัง', 'ถุง'];
const PACK_UNITS = ['ชิ้น', 'อัน', 'ซอง', 'ก้อน', 'แผ่น', 'ม้วน', 'เส้น', 'หลอด', 'คู่', 'ขวด', 'ตัว', 'ชุด'];
const hasPack = (i) => !!i && i.pack_qty > 0;
const packUnit = (i) => i.pack_unit || 'ชิ้น';
const packText = (i) => (hasPack(i) ? `1 ${i.unit} = ${fmtNum(i.pack_qty)} ${packUnit(i)}` : '');
// ส่วนที่เบิกเกินยอดคงเหลือ (ยอดติดลบ) ยังคิดมูลค่าเต็ม · แสดงให้รู้ว่าจ่ายไปก่อนของเข้า
const shortNote = (n, unit) => (n > 0 ? `<em class="neg">เกินยอดคงเหลือ ${fmtNum(n)} ${esc(unit)} (ยอดติดลบ)</em>` : '');
const pcsText = (i, q) => (hasPack(i) ? `${fmtNum(q * i.pack_qty)} ${packUnit(i)}` : '');
const packChip = (i) => (hasPack(i) ? `<span class="pack-chip">${ICON.box}${esc(packText(i))}</span>` : '');
// นับเป็นหน่วยใหญ่แต่ยังไม่ได้บอกว่ามีกี่ชิ้น (0 = เจ้าหน้าที่ตั้งว่าไม่มี)
const needsPack = (i) => i.active && BIG_UNITS.includes(i.unit) && i.pack_qty === '';
const PACK_OLD_MSG = 'Apps Script ยังเป็นเวอร์ชันเก่า: วาง AllInOne.gs ล่าสุด แล้ว Deploy → Manage deployments → New version ก่อน จึงจะบันทึกขนาดบรรจุได้';

// ===================== UI helpers =====================
let toastTimer;
function toast(msg, isError = false) {
  const el = $('#toast');
  el.innerHTML = `${isError ? TOAST_IC.err : TOAST_IC.ok}<span>${esc(msg)}</span>`;
  el.className = 'toast' + (isError ? ' error' : '');
  el.hidden = true;
  void el.offsetWidth; // เล่นอนิเมชันเข้าใหม่ทุกครั้ง
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.add('out');
    toastTimer = setTimeout(() => { el.hidden = true; }, 200);
  }, isError ? 5000 : 2600);
}
const modal = $('#modal');
let closeTimer;
const modalOpen = () => modal.open && !modal.classList.contains('closing');
function openModal(title, html, { wide = false } = {}) {
  modal.classList.remove('closing');
  clearTimeout(closeTimer);
  $('#modal-title').textContent = title;
  $('#modal').classList.toggle('wide', wide);
  const body = $('#modal-body');
  body.innerHTML = html;
  if (!$('#modal').open) $('#modal').showModal();
  body.scrollTop = 0;
  return body;
}
// ปิดแบบมีจังหวะออก (ย่อ+จาง / เลื่อนลงบนมือถือ) แล้วค่อยปิดจริง
function closeModal() {
  if (!modal.open) return;
  if (!motionOK()) { modal.close(); return; }
  modal.classList.add('closing');
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => { if (modal.classList.contains('closing')) { modal.classList.remove('closing'); modal.close(); } }, 230);
}
modal.addEventListener('cancel', (e) => { e.preventDefault(); closeModal(); });
$('.sheet-head').addEventListener('submit', (e) => { e.preventDefault(); closeModal(); });
const safe = (fn) => async (...args) => {
  try { await fn(...args); } catch (e) { if (!e.shown) toast(e.message, true); }
};
// ช่องกรอกที่ผิด: ขอบแดง + สั่นเบา ๆ จนกว่าจะแก้
// ===================== ช่องวันที่แบบพิมพ์เอง วว/ดด/ปปปป (ไม่มีปฏิทิน) =====================
// พิมพ์แค่ตัวเลข ระบบใส่ / ให้เอง · ปี พ.ศ. (เช่น 2570) หรือ ค.ศ. (2027) ก็ได้ · แสดงเป็น พ.ศ.
const thDate = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${Number(iso.slice(0, 4)) + 543}` : '');
function dateInput(name, iso = '', { id = '', cls = '', attrs = '', text } = {}) {
  return `<input ${name ? `name="${name}"` : ''} ${id ? `id="${id}"` : ''} class="date-text ${cls}" data-date ${attrs} inputmode="numeric" maxlength="10" autocomplete="off" placeholder="วว/ดด/ปปปป" value="${esc(text ?? thDate(iso))}">`;
}
// '31/12/2570' → '2027-12-31' · ว่าง → '' · ไม่ถูกต้อง → null
function parseThDate(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s) || /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  let [d, mo, y] = s.includes('-') ? [+m[3], +m[2], +m[1]] : [+m[1], +m[2], +m[3]];
  if (y > 2400) y -= 543;
  const dt = new Date(y, mo - 1, d);
  if (y < 1900 || dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return BorrowCore.ymd(dt);
}
function dateValue(inp, label) {
  const v = parseThDate(inp.value);
  if (v === null) { flag(inp); throw new Error(`${label}ไม่ถูกต้อง — พิมพ์เป็น วว/ดด/ปปปป เช่น 31/12/${new Date().getFullYear() + 543}`); }
  return v;
}
// ใส่ / ให้อัตโนมัติขณะพิมพ์ · พิมพ์ / เองหลังวันหรือเดือนหลักเดียว = เติม 0 ข้างหน้า (1/ → 01/)
document.addEventListener('input', (e) => {
  const inp = e.target;
  if (!inp.matches?.('[data-date]')) return;
  const del = /^delete/.test(e.inputType || '');
  const parts = inp.value.split('/');
  const d = parts.map((p, i) => { p = p.replace(/\D/g, ''); return i < parts.length - 1 && i < 2 && p.length === 1 ? '0' + p : p; }).join('').slice(0, 8);
  let out = d.slice(0, 2);
  if (d.length > 2 || (d.length === 2 && !del)) out += '/' + d.slice(2, 4);
  if (d.length > 4 || (d.length === 4 && !del)) out += '/' + d.slice(4, 8);
  if (out !== inp.value) inp.value = out;
  inp.classList.toggle('bad', inp.value.length === 10 && parseThDate(inp.value) === null);
});
document.addEventListener('focusout', (e) => {
  const inp = e.target;
  if (!inp.matches?.('[data-date]')) return;
  const v = parseThDate(inp.value);
  if (v) inp.value = thDate(v); // ปี ค.ศ. → แสดงเป็น พ.ศ.
  inp.classList.toggle('bad', v === null);
});

function flag(inp) {
  inp.focus();
  const f = inp.closest('.field');
  if (!f) return;
  f.classList.remove('invalid');
  void f.offsetWidth;
  f.classList.add('invalid');
  const clear = () => f.classList.remove('invalid');
  inp.addEventListener('input', clear, { once: true });
  inp.addEventListener('change', clear, { once: true });
}
const formData = (form) => Object.fromEntries(new FormData(form).entries());
// ชื่อ-นามสกุลภาษาไทย (ตรงกับ BorrowCore: เว้นวรรค จุด ขีด วงเล็บได้)
const isThaiName = (v) => /[\u0E01-\u0E2E]/.test(v) && /^[\u0E00-\u0E7F .\-()]+$/.test(v);
function checkThai(form, name, label) {
  const inp = form[name];
  const v = inp.value.trim().replace(/\s+/g, ' ');
  if (!v) { flag(inp); throw new Error(`กรุณากรอก${label}`); }
  if (!isThaiName(v)) {
    flag(inp);
    showThaiState(inp);
    const en = /[A-Za-z]/.test(v);
    confirmBox({
      title: en ? 'ส่งไม่ได้ — มีภาษาอังกฤษในช่องชื่อ' : 'ส่งไม่ได้ — ชื่อต้องเป็นภาษาไทย',
      tone: 'warn', icon: TOAST_IC.err, ok: 'กลับไปแก้ไข',
      html: `<p><b>${esc(label)}</b>: <span class="thai-bad-val">${esc(v)}</span></p>
        <p class="muted">${en ? 'พบตัวอักษรภาษาอังกฤษ ' : ''}กรุณาเปลี่ยนแป้นพิมพ์เป็น<b>ภาษาไทย</b> แล้วกรอกชื่อจริง-นามสกุลจริงเป็นภาษาไทย ระบบจึงจะส่งได้</p>`,
    });
    setTimeout(() => inp.focus(), 250);
    const e = new Error(`${label}ต้องเป็นภาษาไทย`);
    e.shown = true;
    throw e;
  }
  return v;
}
// ตรวจทันทีที่พิมพ์ ([data-thai] = ช่องชื่อภาษาไทย): มีภาษาอังกฤษ/ตัวเลข → ขอบแดง + ข้อความเตือนใต้ช่อง และปุ่มส่งขึ้นว่าส่งไม่ได้
function thaiProblem(v) {
  v = String(v || '').trim();
  if (!v) return '';
  if (/[A-Za-z]/.test(v)) return 'มีตัวอักษรภาษาอังกฤษ — พิมพ์ได้เฉพาะภาษาไทย ไม่สามารถส่งได้';
  if (!/^[\u0E00-\u0E7F .\-()]+$/.test(v)) return 'มีตัวเลขหรือสัญลักษณ์ — พิมพ์ได้เฉพาะตัวอักษรภาษาไทย ไม่สามารถส่งได้';
  return '';
}
function showThaiState(inp) {
  const msg = thaiProblem(inp.value);
  const box = inp.closest('.field');
  inp.classList.toggle('thai-bad', !!msg);
  if (box) {
    box.classList.toggle('thai-bad', !!msg);
    let err = box.querySelector('.field-err');
    if (msg && !err) { err = document.createElement('span'); err.className = 'field-err'; err.setAttribute('role', 'alert'); box.append(err); }
    if (err) { if (msg) err.textContent = `⚠️ ${msg}`; else err.remove(); }
  }
  const form = inp.form;
  if (!form) return;
  const bad = [...form.querySelectorAll('[data-thai]')].some((x) => thaiProblem(x.value));
  form.classList.toggle('thai-blocked', bad);
  const note = form.querySelector('.thai-block-note');
  if (note) note.hidden = !bad;
}
document.addEventListener('input', (e) => { if (e.target.matches?.('[data-thai]')) showThaiState(e.target); });
// แยกชื่อเต็มเป็น ชื่อ / นามสกุล (ใบเบิกเก่าเก็บชื่อช่องเดียว)
function splitName(full) {
  const s = String(full || '').trim().replace(/\s+/g, ' ');
  const i = s.indexOf(' ');
  return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 1)];
}
// ตำแหน่งของผู้เบิก (หัวหน้าแผนก) จากชื่อเต็มของแผนก เช่น งานการพยาบาลผู้ป่วยหนัก → หัวหน้างานการพยาบาลผู้ป่วยหนัก
// ชื่อเต็มไม่ได้ขึ้นต้นด้วย งาน/กลุ่มงาน/ฝ่าย ฯลฯ หรือไม่มีชื่อเต็ม → หัวหน้าแผนก + ชื่อ เช่น หัวหน้าแผนก X-ray
function headTitle(dept) {
  const full = (state.db.departments.find((d) => d.name === dept)?.full_name || '').trim();
  if (/^(กลุ่มงาน|งาน|ฝ่าย|หน่วย|แผนก|ศูนย์|ห้อง|หอผู้ป่วย|ตึก|กลุ่ม)/.test(full)) return 'หัวหน้า' + full;
  return `หัวหน้าแผนก ${full || dept}`;
}
// ตำแหน่งที่พบบ่อย (ตัวเลือกในช่องตำแหน่ง พิมพ์เองได้)
const POSITIONS = ['พยาบาลวิชาชีพปฏิบัติการ', 'พยาบาลวิชาชีพชำนาญการ', 'พยาบาลวิชาชีพชำนาญการพิเศษ', 'พยาบาลวิชาชีพเชี่ยวชาญ',
  'นายแพทย์ชำนาญการ', 'นายแพทย์ชำนาญการพิเศษ', 'ทันตแพทย์ชำนาญการ', 'เภสัชกรชำนาญการ', 'นักเทคนิคการแพทย์ชำนาญการ',
  'นักรังสีการแพทย์ชำนาญการ', 'นักกายภาพบำบัดชำนาญการ', 'นักวิชาการสาธารณสุขชำนาญการ', 'เจ้าพนักงานธุรการชำนาญงาน'];
const positionList = () => `<datalist id="pos-list">${[...new Set([...POSITIONS, ...state.db.departments.map((d) => d.head_position).filter(Boolean)])]
  .map((p) => `<option value="${esc(p)}">`).join('')}</datalist>`;
// ตำแหน่งของหัวหน้าแผนกที่ตั้งไว้ (ไม่ได้ตั้ง = หัวหน้า + ชื่อแผนก)
const deptPosition = (name) => state.db.departments.find((d) => d.name === name)?.head_position || headTitle(name);
// ชื่อหัวหน้าแผนกที่เจ้าหน้าที่ตั้งไว้ (หน้าตั้งค่า → แผนก)
const deptHead = (name) => state.db.departments.find((d) => d.name === name)?.head_name || '';
// แถบแสดงชื่อหัวหน้าแผนกในหน้าเบิก (ระบบใส่ให้อัตโนมัติ ผู้เบิกไม่ต้องกรอก)
function headNote(dept) {
  const h = deptHead(dept);
  if (!dept) return '<span class="muted">เลือกแผนกแล้ว ระบบจะใส่ชื่อหัวหน้าแผนกให้อัตโนมัติ</span>';
  return h ? `<span>หัวหน้าแผนก: <b>${esc(h)}</b> <span class="muted small">(${esc(deptPosition(dept))})</span></span><span class="muted small">ใบเบิกที่พิมพ์ใส่ชื่อนี้เป็น "ผู้เบิก" และชื่อคุณเป็น "ผู้รับพัสดุ"</span>`
    : '<span class="muted">แผนกนี้ยังไม่ได้ตั้งชื่อหัวหน้าแผนก (ใบเบิกจะใช้ชื่อคุณเป็นผู้เบิก)</span>';
}
// ช่องชื่อผู้เบิก (ชื่อ / นามสกุล แยกกัน) + แผนก · head = null: หน้าเบิก (หัวหน้าแผนกระบบใส่ให้) · ข้อความ: หน้าแก้ไขใบเบิก (เจ้าหน้าที่แก้ได้)
function nameFields(first, last, head, dept, position = '') {
  if (head === null) {
    return nameFieldsBase(first, last, dept) + `<p class="head-auto full" id="rf-head">${headNote(dept)}</p>`;
  }
  return nameFieldsBase(first, last, dept) + `<label class="field">ชื่อ-นามสกุลหัวหน้าแผนก <span class="hint">(ผู้เบิกในใบเบิก)</span>
      <input name="head_name" lang="th" data-thai placeholder="เช่น นางสาวสมหญิง รักดี" value="${esc(head)}"></label>
    <label class="field">ตำแหน่งหัวหน้าแผนก <span class="hint">(ในวงเล็บใต้ชื่อ)</span>
      <input name="head_position" list="pos-list" placeholder="เช่น พยาบาลวิชาชีพชำนาญการ" value="${esc(position)}"></label>${positionList()}`;
}
function nameFieldsBase(first, last, dept) {
  return `<label class="field">ชื่อจริง <span class="req">*</span>
      <input name="first_name" required autocomplete="given-name" lang="th" data-thai placeholder="เช่น สมชาย" value="${esc(first)}"></label>
    <label class="field">นามสกุล <span class="req">*</span>
      <input name="last_name" required autocomplete="family-name" lang="th" data-thai placeholder="เช่น ใจดี" value="${esc(last)}"></label>
    <p class="name-warn full">⚠️ กรอก<b>ชื่อจริง-นามสกุลจริง เป็นภาษาไทย</b>เท่านั้น (ไม่ใช้ชื่อเล่น / ภาษาอังกฤษ)</p>
    <label class="field">แผนก <span class="req">*</span>
      <select name="department" required>${deptOptions(dept)}</select></label>`;
}

// ชื่อเต็มของแผนก เช่น "งานการพยาบาลผู้ป่วยหนัก (ICU)" ใช้ในเอกสาร PDF
function deptFull(name) {
  const d = state.db.departments.find((x) => x.name === name);
  return d && d.full_name && d.full_name !== name ? `${d.full_name} (${name})` : name;
}
function deptOptions(selected) {
  return '<option value="">เลือกแผนก</option>' + state.db.departments.map((d) =>
    `<option value="${esc(d.name)}" ${d.name === selected ? 'selected' : ''}>${esc(d.name)}${d.full_name && d.full_name !== d.name ? ' — ' + esc(d.full_name) : ''}</option>`).join('');
}
function options(list, selected, blank) {
  return (blank ? `<option value="">${blank}</option>` : '') +
    list.map((x) => `<option ${x.name === selected ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
}
const statusPill = (r) => `<span class="pill ${r.status}">${STATUS[r.status] || esc(r.status)}</span>`;
function movePill(m) {
  const cls = m.qty > 0 ? 'in' : m.type === 'withdraw' ? 'withdraw' : 'out';
  return `<span class="pill ${cls}">${MOVE[m.type] || esc(m.type)}</span>`;
}
// แถบระดับสต็อก: เต็มเมื่อมีของตั้งแต่ 2 เท่าของจุดสั่งซื้อขึ้นไป
function stockBar(i) {
  const max = Math.max(i.min_qty * 2, i.available_qty, 1);
  const pct = Math.max(0, Math.round((i.available_qty / max) * 100));
  return `<div class="bar ${i.available_qty <= 0 ? 'empty-stock' : isLow(i) ? 'low' : ''}"><span style="width:${pct}%"></span></div>`;
}
function bindRowClicks(root) {
  // ปุ่มในแถว (เช่น ติ๊กรับของแล้ว) ไม่เปิดรายละเอียด
  const go = (fn) => (e) => { if (!e.target.closest('[data-stop]')) fn(); };
  $$('[data-item]', root).forEach((el) => el.addEventListener('click', go(() => showItem(Number(el.dataset.item)))));
  $$('[data-request]', root).forEach((el) => el.addEventListener('click', go(() => showRequest(Number(el.dataset.request)))));
}

function downloadCsv(name, header, rows) {
  const cell = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = '﻿' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })),
    download: `${name}-${today()}.csv`,
  });
  a.click();
  URL.revokeObjectURL(a.href);
}

// ===================== Admin mode (PIN) =====================
// แถบบอกว่าเป็นเว็บทดสอบ รุ่นไหน (branch / commit / เวลา build) และข้อมูลไปเก็บที่ไหน
function testBanner() {
  const built = BUILD.builtAt ? new Date(BUILD.builtAt).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const ver = [BUILD.commit && 'รุ่น ' + BUILD.commit, built && 'อัปเดต ' + built].filter(Boolean).join(' · ');
  return `<div class="banner test-banner"><b>เว็บทดสอบ</b> ${ver ? `<span class="test-ver">${esc(ver)}</span>` : ''}
    <span>${DEMO ? 'ลองเบิก/ดาวน์โหลด PDF ได้เต็มที่ ข้อมูลเก็บในเบราว์เซอร์นี้เท่านั้น <b>ไม่เข้า Google Sheet จริง</b> · หน้าเจ้าหน้าที่พัสดุใช้ชื่อผู้ใช้ admin รหัส 1234'
      : 'ข้อมูลบันทึกลง <b>Google Sheet สำหรับทดสอบ</b> ไม่ใช่ชีตจริง'}</span></div>`;
}

function renderMode() {
  if (TEST_SITE && !$('.test-badge')) $('.brand').insertAdjacentHTML('beforeend', '<span class="test-badge">ทดสอบ</span>');
  const btn = $('#btn-admin');
  // จอแคบมาก (≤ 360px) ปุ่มเหลือแค่ "ออก"
  btn.innerHTML = isAdmin() ? `<span class="adm-long">${state.me?.name ? `${ICON.user}${esc(state.me.name)}` : 'เจ้าหน้าที่พัสดุ'} · </span>ออก` : 'เจ้าหน้าที่พัสดุ';
  btn.classList.toggle('on', isAdmin());
  btn.title = isAdmin() ? `ออกจากระบบ${state.me ? ` (${state.me.name} · ${state.me.username})` : ''}` : 'เข้าสู่โหมดเจ้าหน้าที่พัสดุ';
  if (!isAdmin()) $('#btn-bell').hidden = true;
}

$('#btn-admin').addEventListener('click', safe(async () => {
  if (isAdmin()) {
    stationForget();
    clearLogin();
    state.sheet = null;
    ssDel(ADMIN_CACHE_KEY);
    renderMode();
    await store.load();
    refresh();
    toast('ออกจากโหมดเจ้าหน้าที่พัสดุแล้ว');
    return;
  }
  pinForm();
}));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ใส่รหัสแบบหน้าจอล็อก iPhone: จุดบอกจำนวนหลัก ปุ่มตัวเลขวงกลม ใส่ครบจำนวนหลัก (PIN_LENGTH) แล้วตรวจเอง
// ถูก → หน้าใส่รหัสหายไป → ป๊อปอัป "กำลังเข้าสู่ระบบ" → "เข้าสู่ระบบสำเร็จ" · ผิด → เปิดหน้าใส่รหัสใหม่ จุดสั่น + แจ้งว่ารหัสไม่ถูกต้อง
const PIN_LENGTH = Math.max(1, Math.min(12, Number(CONFIG.PIN_LENGTH) || 4));
const PIN_KEYS = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ']];
function pinForm(error = '', user = '') {
  $('dialog.passcode')?.remove();
  const d = document.createElement('dialog');
  d.className = 'passcode';
  d.tabIndex = -1;
  d.setAttribute('aria-label', 'ใส่รหัสเจ้าหน้าที่พัสดุ');
  d.innerHTML = `
    <div class="pc-top">
      <span class="pc-lock" aria-hidden="true">${ICON.lock}</span>
      <h2>เข้าสู่ระบบเจ้าหน้าที่พัสดุ</h2>
      <p class="pc-msg${error ? ' err' : ''}" role="alert">${error ? esc(error) : DEMO ? 'โหมดทดลอง: ชื่อผู้ใช้ admin รหัส 1234' : 'ใส่ชื่อผู้ใช้ แล้วกดรหัส PIN'}</p>
      <label class="pc-user">${ICON.user}<input id="pc-user" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next"
        placeholder="ชื่อผู้ใช้ (username)" aria-label="ชื่อผู้ใช้" value="${esc(user || lsGet('last-user'))}"></label>
      ${station.info ? '<label class="pc-keep"><input type="checkbox" id="pc-keep" checked> จำไว้ในคอมเครื่องนี้ เปิดคอมแล้วพร้อมสแกนเลย</label>' : ''}
      <div class="pc-dots${error ? ' shake' : ''}" aria-hidden="true">${'<i></i>'.repeat(PIN_LENGTH)}</div>
      <span class="vh" aria-live="polite" id="pc-count"></span>
    </div>
    <div class="pc-pad">
      ${PIN_KEYS.map(([n, l]) => `<button type="button" class="pc-key" data-k="${n}" aria-label="${n}"><b>${n}</b><small>${l}</small></button>`).join('')}
      <span></span>
      <button type="button" class="pc-key" data-k="0" aria-label="0"><b>0</b><small></small></button>
      <button type="button" class="pc-txt" data-right>ยกเลิก</button>
    </div>`;
  document.body.append(d);
  let pin = '';
  let busy = false;
  const dots = $$('.pc-dots i', d);
  const right = $('[data-right]', d);
  const userIn = $('#pc-user', d);
  const draw = () => {
    dots.forEach((x, i) => x.classList.toggle('on', i < pin.length));
    right.textContent = pin ? 'ลบ' : 'ยกเลิก';
    $('#pc-count', d).textContent = pin ? `ใส่แล้ว ${pin.length} จาก ${PIN_LENGTH} หลัก` : '';
  };
  const close = (then) => {
    if (!d.open) return;
    const done = () => { d.close(); d.remove(); then?.(); };
    if (!motionOK()) return done();
    d.classList.add('closing');
    setTimeout(done, 220);
  };
  const flash = (k) => {
    const b = $(`[data-k="${k}"]`, d);
    if (!b) return;
    b.classList.add('press');
    setTimeout(() => b.classList.remove('press'), 140);
  };
  const press = (k) => {
    if (busy || pin.length >= PIN_LENGTH) return;
    pin += k;
    draw();
    if (pin.length === PIN_LENGTH) {
      const u = userIn.value.trim().toLowerCase();
      if (!u) {
        // ยังไม่ได้ใส่ชื่อผู้ใช้: ล้างรหัส ให้ใส่ชื่อก่อน
        pin = '';
        draw();
        const msg = $('.pc-msg', d);
        msg.textContent = 'กรุณาใส่ชื่อผู้ใช้ก่อน แล้วกดรหัสอีกครั้ง';
        msg.classList.add('err');
        userIn.focus();
        return;
      }
      busy = true;
      const keep = !!$('#pc-keep', d)?.checked;
      // ให้เห็นจุดสุดท้ายเต็มก่อนหน้าใส่รหัสหายไป
      setTimeout(() => close(() => login(pin, u, keep)), motionOK() ? 160 : 0);
    }
  };
  const back = () => { if (busy) return; if (pin) { pin = pin.slice(0, -1); draw(); } else close(); };
  $$('.pc-key', d).forEach((b) => b.addEventListener('click', () => press(b.dataset.k)));
  right.addEventListener('click', back);
  d.addEventListener('keydown', (e) => {
    // พิมพ์ในช่องชื่อผู้ใช้: Enter = ไปกดรหัส
    if (e.target === userIn) { if (e.key === 'Enter') { e.preventDefault(); d.focus(); } return; }
    if (/^\d$/.test(e.key)) { e.preventDefault(); flash(e.key); press(e.key); } else if (e.key === 'Backspace') { e.preventDefault(); back(); }
  });
  d.addEventListener('cancel', (e) => { e.preventDefault(); if (!busy) close(); });
  draw();
  d.showModal();
  if (userIn.value) d.focus(); else userIn.focus();
  if (error && motionOK()) navigator.vibrate?.([70, 50, 70]);
}

async function login(pin, user, keep = false) {
  const hud = loginHud();
  state.pin = pin;
  state.user = user;
  try {
    // แสดง "กำลังเข้าสู่ระบบ" อย่างน้อยครู่หนึ่ง ไม่ให้กะพริบหายเร็วเกินไป
    await Promise.all([store.act('checkPin', undefined, { quiet: true }), sleep(700)]);
  } catch (err) {
    clearLogin();
    const msg = /PIN/.test(err.message) ? 'ชื่อผู้ใช้หรือรหัสไม่ถูกต้อง ลองอีกครั้ง' : err.message;
    await hud.fail(msg);
    pinForm(msg, user);
    return;
  }
  sessionStorage.setItem('pin', state.pin);
  ssSet('user', user);
  lsSet('last-user', user);
  if (keep) stationCall('/login', { post: true, body: `${user}\n${pin}` }).catch((e) => toast('จำการเข้าสู่ระบบไม่สำเร็จ: ' + e.message, true));
  renderMode();
  // เข้าสู่ระบบแล้วไปหน้างานวันนี้ทันที (ยกเว้นเปิดมาจากลิงก์/QR ของใบเบิกใบใดใบหนึ่ง หรือเครื่องที่เคาน์เตอร์เปิดหน้าสแกน/เครื่องพิมพ์ใบเบิกไว้ ให้อยู่หน้าเดิม)
  const target = /[?&]doc=/.test(location.hash) || currentRoute() === 'scan' ? null : '#/today';
  if (target && location.hash !== target) location.hash = target;
  else route();
  hud.success();
}

// ป๊อปอัปกลางจอ: "กำลังเข้าสู่ระบบ" → "เข้าสู่ระบบสำเร็จ" แสดง 5 วินาที (แตะหรือกด Esc เพื่อปิดก่อนได้)
// ป๊อปอัปกลางจอเป็น <dialog> แบบ modal: อยู่ชั้นบนสุด เหนือหน้าต่างฟอร์มที่เปิดอยู่ และกันกดซ้ำระหว่างทำงาน
function mountHud(cls = '') {
  $$('.hud').forEach((h) => { try { h.close(); } catch { /* ignore */ } h.remove(); });
  const el = document.createElement('dialog');
  el.className = ('hud ' + cls).trim();
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  document.body.append(el);
  try { el.showModal(); } catch { el.setAttribute('open', ''); }
  return el;
}
// ปิดป๊อปอัปพร้อมอนิเมชัน
function dismissHud(el) {
  if (!el.isConnected || el.classList.contains('out')) return;
  el.classList.add('out');
  setTimeout(() => { try { el.close(); } catch { /* ignore */ } el.remove(); }, motionOK() ? 240 : 0);
}
// ถ้ามีหน้าต่างอื่นเปิดทับหลังจากนี้ ยกป๊อปอัปขึ้นมาไว้บนสุดอีกครั้ง
function raiseHud(el) {
  setTimeout(() => {
    if (!el.isConnected || !el.open || el.classList.contains('out')) return;
    if (![...document.querySelectorAll('dialog[open]')].some((d) => d !== el && !d.classList.contains('hud'))) return;
    try { el.close(); el.showModal(); } catch { /* ignore */ }
  }, 0);
}
const HUD_OK = '<span class="hud-ic" aria-hidden="true"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="30"/><path d="M20 33.5 28.5 42 45 24"/></svg></span>';
const HUD_ERR = '<span class="hud-ic" aria-hidden="true"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="30"/><path d="M23 23 41 41M41 23 23 41"/></svg></span>';

// "กำลังดำเนินการ…" → success() / fail() / close()
function progressHud(title, sub = '') {
  const el = mountHud('busy');
  el.innerHTML = `<div class="hud-card" data-state="loading" tabindex="-1">
      <span class="hud-spin" aria-hidden="true"></span>
      <h3>${esc(title)}</h3>
      ${sub ? `<p>${esc(sub)}</p>` : ''}
    </div>`;
  const card = $('.hud-card', el);
  let timer;
  const close = () => { clearTimeout(timer); dismissHud(el); };
  // ระหว่างทำงานกด Esc ไม่ได้ · เสร็จแล้วแตะที่ใดก็ได้ / Esc เพื่อปิด
  el.addEventListener('cancel', (e) => { e.preventDefault(); if (card.dataset.state !== 'loading') close(); });
  el.addEventListener('click', () => { if (card.dataset.state !== 'loading') close(); });
  const swap = (state, html) => {
    el.classList.remove('busy');
    card.dataset.state = state;
    card.innerHTML = html;
    if (motionOK()) card.animate([{ transform: 'scale(.96)' }, { transform: 'scale(1.02)' }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.34,1.56,.64,1)' });
  };
  return {
    el,
    close,
    // ms = เวลาแสดงก่อนปิดเอง · html = เนื้อหาเพิ่มเติม (escape แล้ว)
    success(t = 'ดำเนินการสำเร็จ', p = '', { ms = 1500, html = '' } = {}) {
      swap('ok', `${HUD_OK}<h3>${esc(t)}</h3>${p ? `<p>${esc(p)}</p>` : ''}${html}<span class="hud-bar" aria-hidden="true"><i style="animation-duration:${ms}ms"></i></span>`);
      if (motionOK()) navigator.vibrate?.(12);
      timer = setTimeout(close, ms);
      raiseHud(el);
    },
    async fail(msg, t = 'ดำเนินการไม่สำเร็จ') {
      swap('error', `${HUD_ERR}<h3>${esc(t)}</h3><p>${esc(msg)}</p><span class="hud-bar" aria-hidden="true"><i style="animation-duration:2600ms"></i></span>`);
      raiseHud(el);
      timer = setTimeout(close, 2600);
      await sleep(1400);
    },
  };
}

function loginHud() {
  const hud = progressHud('กำลังเข้าสู่ระบบ', 'กำลังตรวจสอบรหัส PIN…');
  return {
    success() {
      hud.success('เข้าสู่ระบบสำเร็จ', `ยินดีต้อนรับ ${state.me?.name || 'เจ้าหน้าที่พัสดุ'}`, {
        ms: 5000,
        html: `<div class="hud-tags"><span>งานวันนี้</span><span>ประวัติ</span><span>รายงาน</span><span>ตั้งค่า</span></div>
          <p class="hud-hint">${$('#nav-bar').classList.contains('compact') ? 'เปิดเมนูเจ้าหน้าที่พัสดุได้ที่ปุ่ม ☰ มุมขวาบน' : 'เมนูเจ้าหน้าที่พัสดุอยู่ที่แถบด้านบน'}</p>`,
      });
    },
    async fail(msg) {
      await hud.fail(msg, 'เข้าสู่ระบบไม่สำเร็จ');
      hud.close();
      await sleep(motionOK() ? 260 : 0);
    },
  };
}

// ปุ่มกระจก (Liquid Glass): แสงวงกลมตามตำแหน่งเมาส์ (เฉพาะอุปกรณ์ที่มีเมาส์)
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  addEventListener('pointermove', (e) => {
    const b = e.target.closest?.('.btn');
    if (!b) return;
    const r = b.getBoundingClientRect();
    b.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`);
    b.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`);
  }, { passive: true });
}

// เลื่อนไปที่ el (ให้ขอบบนอยู่ต่ำกว่าขอบจอ offset px) แบบนุ่มนวล และเล็งเป้าใหม่ทุกเฟรมจนถึง
// การ์ดพัสดุที่อยู่นอกจอยังไม่ถูกวาด (content-visibility) ความสูงเป็นค่าประมาณ พอเลื่อนผ่านแล้ววาดจริง ตำแหน่งปลายทางจะขยับ
function scrollToSettled(el, offset) {
  const dest = () => Math.round(el.getBoundingClientRect().top + scrollY - offset);
  if (!motionOK()) {
    scrollTo(0, dest());
    requestAnimationFrame(() => scrollTo(0, dest())); // วาดการ์ดรอบปลายทางแล้ว เล็งซ้ำอีกครั้ง
    return;
  }
  const from = scrollY;
  const dur = Math.min(900, 380 + Math.abs(dest() - from) / 12);
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  let stop = false;
  const quit = () => { stop = true; };
  const opts = { once: true, passive: true };
  addEventListener('touchstart', quit, opts);
  addEventListener('wheel', quit, opts);
  const t0 = performance.now();
  let settle = 2;
  const tick = (now) => {
    if (stop || !el.isConnected) return;
    const t = Math.min(1, (now - t0) / dur);
    scrollTo(0, from + (dest() - from) * ease(t));
    if (t < 1 || (settle-- > 0)) { requestAnimationFrame(tick); return; }
    removeEventListener('touchstart', quit, opts);
    removeEventListener('wheel', quit, opts);
  };
  requestAnimationFrame(tick);
}

// ===================== Liquid motion =====================
// แสงบนผิวกระจกวิ่งตามเมาส์ (การ์ด/ไทล์) · แถบเมนูทึบขึ้นเมื่อเลื่อนหน้า · ป๊อปอัปโตจากจุดที่กด
if (motionOK() && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  let glassEl = null;
  addEventListener('pointermove', (e) => {
    const g = e.target.closest?.('.card, .item-card, .choice, .stat-strip a, .hx-steps li, .hx-tile, .hx-help');
    if (g !== glassEl) { glassEl?.classList.remove('lit'); glassEl = g; g?.classList.add('lit'); }
    if (!g) return;
    const r = g.getBoundingClientRect();
    g.style.setProperty('--gx', `${Math.round(e.clientX - r.left)}px`);
    g.style.setProperty('--gy', `${Math.round(e.clientY - r.top)}px`);
  }, { passive: true });
}
{
  let sraf = 0;
  const onScroll = () => {
    if (sraf) return;
    sraf = requestAnimationFrame(() => { sraf = 0; document.documentElement.classList.toggle('scrolled', scrollY > 8); });
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}
{
  let lastPt = null;
  addEventListener('pointerdown', (e) => { lastPt = [e.clientX, e.clientY, Date.now()]; }, { capture: true, passive: true });
  new MutationObserver((ms) => {
    for (const m of ms) {
      const d = m.target;
      if (!d.matches('dialog.sheet') || !d.open) continue;
      // จอใหญ่: โตจากจุดที่เพิ่งกด (ภายใน 1 วินาที) · มือถือเป็นแผ่นเลื่อนขึ้นตามเดิม
      if (lastPt && Date.now() - lastPt[2] < 1000 && innerWidth > 600 && motionOK()) {
        const r = d.getBoundingClientRect();
        d.style.transformOrigin = `${Math.round(lastPt[0] - r.left)}px ${Math.round(lastPt[1] - r.top)}px`;
        d.classList.add('grow');
      } else { d.style.transformOrigin = ''; d.classList.remove('grow'); }
    }
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
}

// ===================== Routing =====================
// ผู้ใช้ทั่วไปเห็นหน้าแรก หน้าเบิกพัสดุ และพัสดุคงเหลือ (ดูอย่างเดียว) หน้าอื่นเปิดได้หลังเข้าสู่ระบบเจ้าหน้าที่
const ROUTES = {
  home: { title: 'หน้าแรก', render: renderHome },
  today: { title: 'งานวันนี้', render: renderToday, admin: true, group: 'today' },
  request: { title: 'เบิกพัสดุ', render: renderRequestForm },
  mine: { title: 'ใบเบิกของฉัน', render: renderMine },
  items: { title: 'พัสดุคงเหลือ', render: renderItems },
  tickets: { title: 'เช็คตั๋ว', render: renderTickets },
  requests: { title: 'ประวัติเบิก', render: renderRequests, admin: true, group: 'history' },
  dashboard: { title: 'ภาพรวม', render: renderDashboard, admin: true, group: 'reports' },
  users: { title: 'สถิติผู้ใช้งาน', render: renderUsers, admin: true, group: 'reports' },
  movements: { title: 'ประวัติสต็อก', render: renderMovements, admin: true, group: 'history' },
  reports: { title: 'รายงาน', render: renderReports, admin: true, group: 'reports' },
  budget: { title: 'งบประมาณแผนก', render: renderBudget, admin: true, group: 'reports' },
  settings: { title: 'ตั้งค่า', render: renderSettings, admin: true, group: 'settings' },
  sheet: { title: 'Google Sheet', render: renderSheet, admin: true, group: 'settings' },
  suppliers: { title: 'บริษัทผู้จำหน่าย', render: renderSuppliers, admin: true, group: 'suppliers' },
  tempdn: { title: 'ใบส่งของชั่วคราว', render: renderTempNotes, admin: true, group: 'suppliers' },
  board: { title: 'Live board', render: renderBoard, admin: true, group: 'reports' },
  // สแกนตั๋ว + เครื่องพิมพ์ใบเบิก (เดิมแยกเป็น #/print ลิงก์เดิมพามาที่นี่)
  scan: { title: 'สแกนตั๋ว · พิมพ์ใบเบิก', render: renderScan, admin: true, group: 'today' },
  help: { title: 'วิธีใช้งาน', render: renderHelp },
};

function currentRoute() {
  // เจ้าหน้าที่ที่เปิดหน้าแรก = หน้างานวันนี้
  const at = location.hash.replace(/^#\/?/, '').split('?')[0];
  const key = at === 'print' ? 'scan' : at || (isAdmin() ? 'today' : 'home');
  return ROUTES[key] && (!ROUTES[key].admin || isAdmin()) ? key : 'home';
}
const hashParams = () => new URLSearchParams(location.hash.split('?')[1] || '');

function renderNav() {
  // เมนูเจ้าหน้าที่แบ่งตามงาน (6 ข้อ): งานวันนี้ (+ สแกนตั๋ว · พิมพ์ใบเบิก) · เบิกพัสดุ · พัสดุคงเหลือ · ประวัติ (ใบเบิก + สต็อก)
  // · รายงาน (รายงาน + ภาพรวม + สถิติ + งบ + Live board) · ตั้งค่า (รายการตัวเลือก + บริษัท + ใบส่งของชั่วคราว + Google Sheet) มีแท็บย่อยในหน้า
  const pub = [['home', 'หน้าแรก'], ['request', 'เบิกพัสดุ'], ['items', 'พัสดุคงเหลือ'], ['tickets', 'เช็คตั๋ว'], ['help', 'วิธีใช้งาน']];
  const staff = [['today', 'งานวันนี้', 'today'], ['request', 'เบิกพัสดุ'], ['items', 'พัสดุคงเหลือ'], ['requests', 'ประวัติ', 'history'], ['reports', 'รายงาน', 'reports'], ['suppliers', 'บริษัท', 'suppliers'], ['settings', 'ตั้งค่า', 'settings']];
  const cur = currentRoute();
  const group = ROUTES[cur].group;
  const a = ([k, label, g]) => `<a href="#/${k === 'home' ? '' : k}" class="${k === cur || (g && g === group) ? 'active' : ''}">${label}</a>`;
  $('#nav-links').innerHTML = (isAdmin() ? staff : pub).map(a).join('');
  updateBell();
  fitNav();
}

// ===================== กระดิ่งแจ้งเตือน (เจ้าหน้าที่): ใกล้หมดสต็อก / ใกล้หมดอายุ =====================
const EXPIRY_MONTHS = Math.max(1, Number(CONFIG.EXPIRY_ALERT_MONTHS) || 8);
// ใบส่งของชั่วคราวที่ยังไม่ได้ใส่เลขจริง (เตือนในกระดิ่ง ภาพรวม และหน้าบริษัท)
let tempCache = { db: null };
function tempDeliveriesView() {
  if (tempCache.db !== state.db) tempCache = { db: state.db, list: BorrowCore.tempDeliveries(state.db) };
  return tempCache.list;
}
let alertCache = { db: null };
function alertsView() {
  if (alertCache.db !== state.db) {
    alertCache = {
      db: state.db,
      low: itemsView().filter((i) => i.active && isLow(i)).sort((a, b) => a.available_qty - a.min_qty - (b.available_qty - b.min_qty) || a.code.localeCompare(b.code)),
      exp: BorrowCore.expiryAlerts(state.db, today(), EXPIRY_MONTHS),
      temp: tempDeliveriesView(),
    };
  }
  return alertCache;
}
function updateBell() {
  const b = $('#btn-bell');
  b.hidden = !isAdmin() || !state.db;
  if (b.hidden) return;
  const { low, exp, temp } = alertsView();
  // ตัวเลขบนกระดิ่งนับเฉพาะเรื่องด่วน (หมดอายุ/เหลือ ≤ 30 วัน และใบส่งของชั่วคราว) ของใกล้หมดดูในหน้างานวันนี้/พัสดุคงเหลือ
  const urgent = exp.filter((x) => x.expired || x.days <= 30);
  const n = urgent.length + temp.length;
  const badge = $('.bell-badge', b);
  badge.hidden = !n;
  badge.textContent = n > 99 ? '99+' : n;
  b.classList.toggle('urgent', urgent.length > 0);
  b.setAttribute('aria-label', `เรื่องด่วน ${n} เรื่อง: หมดอายุภายใน 30 วัน ${urgent.length} ล็อต · ใกล้หมดอายุทั้งหมด ${exp.length} ล็อต · ใกล้หมดสต็อก ${low.length} รายการ · ใบส่งของชั่วคราว ${temp.length} ใบ`);
  // ครั้งแรกที่เข้าโหมดเจ้าหน้าที่ในแท็บนี้ กระดิ่งสั่นให้เห็นว่ามีของใกล้หมดอายุ
  if (urgent.length && !ssGet('bell-rang')) {
    ssSet('bell-rang', '1');
    if (motionOK()) { b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring'); }
  }
}
$('#btn-bell').addEventListener('click', () => showAlerts());
// ลิงก์ไปหน้าอื่นจากในหน้าต่าง (เช่น "ดูทะเบียนใบชั่วคราว" ในกระดิ่ง): ปิดหน้าต่างก่อน
document.addEventListener('click', (e) => { if (e.target.closest('#modal a[href^="#/"]') && modalOpen()) closeModal(); });

function showAlerts(tab) {
  const { low, exp, temp } = alertsView();
  tab ||= temp.length ? 'temp' : exp.length || !low.length ? 'exp' : 'low';
  const expRow = (x) => {
    const tone = x.expired || x.days <= 30 ? 'out' : x.days <= 90 ? 'low' : 'soon';
    const when = x.expired ? `หมดอายุแล้ว ${fmtNum(-x.days)} วัน` : x.days === 0 ? 'หมดอายุวันนี้' : `อีก ${fmtNum(x.days)} วัน`;
    return `<li><div class="row" data-item="${x.item_id}">
      <span class="pick-icon ${tone}">${ICON.cal}</span>
      <div class="row-body">
        <div class="row-title">${esc(x.name)}</div>
        <div class="row-sub">${esc(x.code)} · หมดอายุ ${fmtDate(x.expiry_date)} · คงเหลือล็อตนี้ ~${fmtNum(x.qty)} ${esc(x.unit)}${x.supplier ? ` · ${esc(x.supplier)}` : ''}${x.delivery_no ? ` · ใบส่งของ ${esc(x.delivery_no)}` : ''}</div>
      </div>
      <div class="row-end"><span class="pill ${tone}">${when}</span></div>
      <span class="chev">${ICON.chev}</span></div></li>`;
  };
  const lowRow = (i) => `<li><div class="row" data-item="${i.id}">
      <span class="pick-icon ${i.available_qty <= 0 ? 'out' : 'low'}">${ICON.box}</span>
      <div class="row-body">
        <div class="row-title">${esc(i.name)}</div>
        <div class="row-sub">${esc(i.code)} · จุดสั่งซื้อ ${fmtNum(i.min_qty)} ${esc(i.unit)}${i.location ? ` · ${esc(i.location)}` : ''}</div>
      </div>
      <div class="row-end"><span class="pill ${i.available_qty <= 0 ? 'out' : 'low'}">${i.available_qty < 0 ? 'ติดลบ ' + fmtNum(-i.available_qty) : i.available_qty === 0 ? 'หมด' : 'เหลือ ' + fmtNum(i.available_qty)} ${esc(i.unit)}</span></div>
      <span class="chev">${ICON.chev}</span></div></li>`;
  const body = openModal('การแจ้งเตือน', `
    <div class="segmented alert-tabs" id="al-tabs" role="tablist">
      <button type="button" data-t="exp">ใกล้หมดอายุ <span class="seg-count">${fmtNum(exp.length)}</span></button>
      <button type="button" data-t="low">ใกล้หมดสต็อก <span class="seg-count">${fmtNum(low.length)}</span></button>
      ${temp.length ? `<button type="button" data-t="temp">ใบชั่วคราว <span class="seg-count">${fmtNum(temp.length)}</span></button>` : ''}
    </div>
    <div id="al-body"></div>`, { wide: true });
  const draw = () => {
    $$('#al-tabs button', body).forEach((b) => b.classList.toggle('active', b.dataset.t === tab));
    if (tab === 'temp') {
      $('#al-body', body).innerHTML = tempDeliveryBanner() || '<p class="muted">ไม่มีใบส่งของชั่วคราวค้าง</p>';
      $('.temp-dn-banner', body)?.addEventListener('click', (e) => { const b = e.target.closest('[data-finalize]'); if (b) finalizeDeliveryForm(b.dataset.finalize, () => showAlerts('temp')); });
      return;
    }
    $('#al-body', body).innerHTML = tab === 'exp'
      ? `<p class="muted small alert-note">ล็อตที่จะหมดอายุภายใน ${EXPIRY_MONTHS} เดือน (ถึง ${fmtDate(BorrowCore.ymd(new Date(new Date().getFullYear(), new Date().getMonth() + EXPIRY_MONTHS, new Date().getDate())))}) และล็อตที่หมดอายุแล้ว
          · จำนวนคงเหลือของแต่ละล็อตประมาณแบบเข้าก่อนออกก่อน · ใส่วันหมดอายุได้ตอนรับเข้าสต็อก</p>
        <section class="card"><ul class="rows">${exp.map(expRow).join('') || '<li class="empty">ไม่มีพัสดุที่ใกล้หมดอายุ</li>'}</ul></section>`
      : `<p class="muted small alert-note">พัสดุที่คงเหลือถึงจุดสั่งซื้อขั้นต่ำแล้ว (ตั้งจุดสั่งซื้อได้ที่ แก้ไขข้อมูลพัสดุ) เรียงจากขาดมากที่สุด</p>
        <section class="card"><ul class="rows">${low.map(lowRow).join('') || '<li class="empty">สต็อกทุกรายการอยู่ในระดับปกติ</li>'}</ul></section>`;
    bindRowClicks($('#al-body', body));
  };
  $$('#al-tabs button', body).forEach((b) => b.addEventListener('click', () => { tab = b.dataset.t; draw(); }));
  draw();
}

// ย่อเมนูเป็นปุ่ม ☰ เฉพาะเมื่อลิงก์ไม่พอดีกับความกว้างจอ (มือถือ, iPad แนวตั้งในโหมดเจ้าหน้าที่)
function fitNav() {
  const nav = $('#nav-bar');
  const links = $('#nav-links');
  nav.classList.remove('compact');
  const compact = links.scrollWidth > links.clientWidth + 1;
  nav.classList.toggle('compact', compact);
  if (!compact) setMenu(false);
  slidePill();
}
// แถบเทาใต้เมนูหน้าปัจจุบัน เลื่อนจากตำแหน่งเดิมไปหน้าใหม่
function slidePill() {
  const nl = $('#nav-links');
  const act = $('a.active', nl);
  if ($('#nav-bar').classList.contains('compact') || !act) { nl.classList.remove('has-thumb', 'thumb-live'); return; }
  const x = act.offsetLeft, w = act.offsetWidth;
  const px = parseFloat(nl.style.getPropertyValue('--tx')), pw = parseFloat(nl.style.getPropertyValue('--tw'));
  // FLIP: ความกว้างเปลี่ยนทันที แล้วเลื่อน/ยืดด้วย transform อย่างเดียว (ลื่นเต็มรีเฟรชเรตจอ)
  if (nl.classList.contains('thumb-live') && pw && (px !== x || pw !== w)) {
    nl.classList.remove('thumb-live');
    nl.style.setProperty('--tw', w + 'px');
    nl.style.setProperty('--tx', px + 'px');
    nl.style.setProperty('--sx', pw / w);
    void getComputedStyle(nl, '::before').transform;
    nl.classList.add('thumb-live');
  }
  nl.style.setProperty('--tx', x + 'px');
  nl.style.setProperty('--tw', w + 'px');
  nl.style.setProperty('--sx', 1);
  if (!nl.classList.contains('has-thumb')) {
    nl.classList.add('has-thumb');
    requestAnimationFrame(() => requestAnimationFrame(() => nl.classList.add('thumb-live')));
  }
}
window.addEventListener('resize', fitNav);
document.fonts?.ready.then(fitNav);

function setMenu(open) {
  $('#nav-bar').classList.toggle('open', open);
  $('#menu-toggle').setAttribute('aria-expanded', String(open));
}
$('#menu-toggle').addEventListener('click', () => setMenu(!$('#nav-bar').classList.contains('open')));
$('#nav-links').addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });

// ปุ่ม "สรุปรายเดือน" ในหน้าภาพรวม / ประวัติ
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-monthly]');
  if (b && isAdmin()) showMonthlyReport(b.dataset.month);
  if (e.target.closest('[data-stockreport]') && isAdmin()) showStockReport();
  if (e.target.closest('[data-flowreport]') && isAdmin()) showFlowReport();
  if (e.target.closest('[data-ledger]') && isAdmin()) showLedgerReport();
});

// องค์ประกอบที่ค่อย ๆ ลอยขึ้นตามลำดับการอ่าน เมื่อเปลี่ยนหน้า (ไม่เล่นซ้ำตอนซิงก์ข้อมูล/พิมพ์ค้นหา)
const ENTER = '.page > .banner, .page > .hp-hero, .page > .hp-toc, .hp-end > .card, .rp-grid > .rp-card, .sup-grid > .sup-card2, .bg-grid > .bg-card2, .set-col > .card, .dash-hero, .task-row > .task, .dash-grid > .card, .stat3-row > .stat3, .page > .v2-bar, .hero > *, .choice, .stat-strip, .page > .page-head, #rf > .page-head, .page > .page-head-row, .page > .toolbar, #rf > .group, .item-card, .rows > li, .stats > .stat, .grid-2 > .card, .page > section.card';
let enterTimer;
function choreograph(page) {
  if (!motionOK()) return;
  $$(ENTER, page).filter((el) => !(el.matches('section.card') && el.querySelector('.rows'))).slice(0, 10)
    .forEach((el, i) => { el.classList.add('in'); el.style.setProperty('--i', i); });
  page.classList.add('enter');
  clearTimeout(enterTimer);
  enterTimer = setTimeout(() => page.classList.remove('enter'), 1400);
}
// ตัวเลขบนหน้าแรกนับขึ้นสั้น ๆ (ค่าจริงอยู่ใน HTML เสมอ)
function countUp(root) {
  if (!motionOK() || navigator.webdriver || document.hidden) return;
  const strip = $('.stat-strip', root);
  if (!strip) return;
  const delay = (Number(strip.style.getPropertyValue('--i')) || 0) * 40 + 120;
  const els = $$('.v', strip).map((el) => ({ el, txt: el.textContent, n: Number(el.textContent.replace(/\D/g, '')) })).filter((x) => x.n > 1);
  if (!els.length) return;
  let t0;
  const tick = (t) => {
    t0 ??= t + delay;
    const p = Math.min(1, Math.max(0, (t - t0) / 700));
    const e = 1 - (1 - p) ** 3;
    for (const x of els) if (x.el.isConnected) x.el.textContent = p < 1 ? fmtNum(Math.round(x.n * e)) : x.txt;
    if (p < 1 && els[0].el.isConnected) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// แท็บย่อยของหน้าที่รวมกัน
const SUBTABS = {
  today: [['today', 'งานวันนี้'], ['scan', 'สแกนตั๋ว · พิมพ์ใบเบิก']],
  history: [['requests', 'ใบเบิก'], ['movements', 'ความเคลื่อนไหวสต็อก']],
  // ตัวเลขบนแท็บใบส่งของชั่วคราว = ใบที่ยังไม่ได้กรอกเลขจริง
  suppliers: [['suppliers', 'บริษัท'], ['tempdn', () => `ใบส่งของชั่วคราว${tempDeliveriesView().length ? ` <span class="seg-count warn">${fmtNum(tempDeliveriesView().length)}</span>` : ''}`]],
  settings: [['settings', 'รายการตัวเลือก'], ['sheet', 'Google Sheet']],
  reports: [['reports', 'รายงาน'], ['dashboard', 'ภาพรวม'], ['users', 'สถิติผู้ใช้งาน'], ['budget', 'งบประมาณแผนก'], ['board', 'Live board']],
};
// ตัวจับเวลาของหน้าที่เปิดอยู่ (เช่น หน้าเช็คตั๋วดึงสถานะใหม่ทุก 1 นาที) ล้างทุกครั้งที่เปลี่ยนหน้า
let pageTimer = null;
function render(enter = false) {
  const key = currentRoute();
  if (key !== 'board') leaveBoard();
  clearInterval(pageTimer);
  pageTimer = null;
  leaveScan();
  document.title = `${TEST_SITE ? '[ทดสอบ] ' : ''}${ROUTES[key].title} · ระบบเบิกพัสดุ`;
  renderNav();
  const page = $('#page');
  page.classList.remove('enter');
  page.innerHTML = '';
  $('.scroll-hint')?.remove();
  $('.hx-sky')?.remove();
  $('.hx-cue')?.remove();
  page.classList.remove('home2');
  if (TEST_SITE) {
    page.insertAdjacentHTML('beforeend', testBanner());
  } else if (DEMO) {
    page.insertAdjacentHTML('beforeend', '<div class="banner">โหมดทดลอง — ข้อมูลเก็บเฉพาะในเบราว์เซอร์เครื่องนี้ เชื่อม Google Sheets ตามคู่มือใน README เพื่อใช้ร่วมกันทุกเครื่อง</div>');
  }
  document.body.classList.toggle('home-bg', key === 'home');
  page.classList.toggle('wide', key === 'request' || key === 'scan'); // หน้าเบิกกว้างกว่าปกติ (2 คอลัมน์บนคอม/iPad แนวนอน)
  // แท็บย่อยเป็นเมนูของเจ้าหน้าที่ 
  const tabs = isAdmin() ? SUBTABS[ROUTES[key].group] : null;
  if (tabs) page.insertAdjacentHTML('beforeend', `<nav class="subtabs" aria-label="เมนูย่อย">${tabs.map(([k, label]) => `<a href="#/${k}" class="${k === key ? 'active' : ''}"${k === key ? ' aria-current="page"' : ''}>${typeof label === 'function' ? label() : label}</a>`).join('')}</nav>`);
  ROUTES[key].render(page);
  if (enter) choreograph(page);
  drawUpdates(key);
}

// ---------- ประกาศอัปเดตมุมขวาล่าง เฉพาะเจ้าหน้าที่ที่เข้าระบบแล้ว (ข้อความอยู่ใน updates.js) ----------
// ขึ้น 3 วันนับจากครั้งแรกที่เครื่องนี้เห็น (หยุดยาวกลับมาก็ยังทันเห็น) · เกิน 14 วันจากวันที่ขึ้นเว็บไม่แสดงแล้ว · กดปิดแล้วไม่ขึ้นอีก
const UPDATE_DAYS = 3;
const UPDATE_MAX_AGE = 14;
const daysSince = (d) => Math.round((new Date(today() + 'T00:00:00') - new Date(d + 'T00:00:00')) / 864e5);
function currentUpdate() {
  const u = UPDATES[0];
  if (!u || daysSince(u.date) < 0 || daysSince(u.date) >= UPDATE_MAX_AGE || lsGet('update-closed') === u.date) return null;
  const [id, first] = lsGet('update-seen').split('|');
  if (id !== u.date) { lsSet('update-seen', `${u.date}|${today()}`); return u; }
  return daysSince(first) < UPDATE_DAYS ? u : null;
}
// หน้าเบิก / หน้าสแกน / Live board ไม่ขึ้น: มุมขวาล่างมีปุ่มหรือข้อมูลที่ต้องใช้
function drawUpdates(key) {
  const old = $('#whats-new');
  const u = !isAdmin() || ['request', 'scan', 'board'].includes(key) ? null : currentUpdate();
  if (!u) { old?.remove(); return; }
  if (old) return;
  document.body.insertAdjacentHTML('beforeend', `
    <aside class="whats-new" id="whats-new" aria-label="ประกาศอัปเดต">
      <div class="wn-head"><span class="wn-kick">อัปเดตใหม่ · ${fmtDate(u.date)}</span>
        <button type="button" class="wn-x" data-wn-close aria-label="ปิดประกาศ"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6 6.4 5Z"/></svg></button></div>
      <b class="wn-title">${esc(u.title)}</b>
      <ul>${u.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <button type="button" class="link wn-all" data-updates>ดูประวัติการอัปเดต</button>
    </aside>`);
}
function showUpdates() {
  openModal('ประวัติการอัปเดต', `<ol class="wn-list">${UPDATES.map((u) => `<li>
    <span class="muted small">${fmtDate(u.date)}</span>
    <b>${esc(u.title)}</b><ul>${u.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></li>`).join('')}</ol>`);
}
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-updates]')) showUpdates();
  if (e.target.closest('[data-wn-close]')) { lsSet('update-closed', UPDATES[0].date); $('#whats-new')?.remove(); }
});

let lastSnapshot = '';
let lastRoute = '';
// View Transitions (Chrome/Edge 111+, Safari 18+): หน้าเฟดสลับ, แถบนำทางนิ่ง, หัวการ์ดลอยไปเป็นหัวเรื่องฟอร์ม
// เบราว์เซอร์ที่ไม่รองรับ / ลดการเคลื่อนไหว / มีหน้าต่างเปิดอยู่ → วาดหน้าตามปกติ
async function route() {
  setMenu(false);
  const key = currentRoute(), from = lastRoute, changed = key !== from;
  lastRoute = key;
  // สลับแท็บย่อยในหน้าเดียวกัน (ประวัติ / ตั้งค่า) เปลี่ยนทันที ไม่ต้องมีอนิเมชันเปลี่ยนหน้า
  const sameGroup = from && ROUTES[from]?.group && ROUTES[from].group === ROUTES[key].group;
  const useVT = changed && !sameGroup && !!document.startViewTransition && motionOK() && !modalOpen();
  // หัวการ์ด "เบิกพัสดุ" ในหน้าแรกลอยไปเป็นหัวเรื่องของฟอร์ม (และลอยกลับ)
  let morph = null;
  const mark = (el) => { if (el) { el.style.viewTransitionName = 'page-title'; morph = el; } };
  const update = () => {
    if (changed) window.scrollTo(0, 0);
    render(changed && !sameGroup);
    if (useVT && from === 'request' && key === 'home') {
      mark($('#home-title'));
    }
    if (morph && key === 'request') $('#rf-title')?.closest('.page-head')?.classList.remove('in');
  };
  if (useVT) {
    if (from === 'home' && key === 'request') mark($('#home-title'));
    document.documentElement.classList.add('vt');
    let vt;
    try { vt = document.startViewTransition(update); } catch { document.documentElement.classList.remove('vt'); update(); }
    if (vt) {
      vt.finished.finally(() => {
        document.documentElement.classList.remove('vt');
        if (morph?.isConnected) morph.style.viewTransitionName = '';
      });
      await vt.updateCallbackDone.catch(() => {});
    }
  } else update();
  // เปลี่ยนเมนูไม่ต้องรอ/ดึงข้อมูลทุกครั้ง: ดึงใหม่เมื่อข้อมูลเก่ากว่า 30 วินาที (ระบบดึงอัตโนมัติอยู่แล้ว)
  if (!state.syncedAt || Date.now() - state.syncedAt > 30e3) idle(() => syncFromSheet());
  if (isAdmin()) idle(() => PdfDoc.preload()); // เตรียมตัวสร้าง PDF ไว้ ใบเบิก/รายงานจะออกเร็วขึ้น
}
// ทำงานตอนเบราว์เซอร์ว่าง (ไม่แย่งเวลาวาดหน้า)
const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 200));

// โหมด Google Sheets: ดึงข้อมูลล่าสุดเบื้องหลัง แล้ววาดใหม่ถ้ามีการแก้ไข (จากเครื่องอื่นหรือแก้ในชีตโดยตรง)
// หน้าฟอร์มเบิก วาดเฉพาะรายการพัสดุใหม่ ข้อมูลที่กรอกไว้ไม่หาย
// หน้าพัสดุคงเหลือ: วาดเฉพาะตารางใหม่ (ช่องค้นหา/ตัวกรองที่กำลังใช้ไม่หาย)
let redrawItems = null;
let syncing = false;
const liveText = () => state.syncedAt
  ? 'อัปเดตอัตโนมัติ · ล่าสุด ' + state.syncedAt.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' น.'
  : 'กำลังดึงยอดล่าสุด…';
function showLive(busy) {
  const live = $('#live');
  if (!live) return;
  live.classList.toggle('busy', !!busy);
  $('#live-text').textContent = busy ? 'กำลังดึงยอดล่าสุด…' : liveText();
}
async function syncFromSheet({ manual = false } = {}) {
  if (DEMO || modalOpen() || syncing) return;
  const key = currentRoute();
  syncing = true;
  showLive(true);
  const hud = manual ? progressHud('กำลังดึงข้อมูลล่าสุด', 'จาก Google Sheet…') : null;
  try {
    await store.load();
    applyPendingReceived();
    const snap = JSON.stringify(state.db);
    hud?.success(snap === lastSnapshot ? 'ข้อมูลเป็นปัจจุบันแล้ว' : 'อัปเดตข้อมูลแล้ว', liveText());
    if ($('#bd-sync')) $('#bd-sync').textContent = 'อัปเดต ' + state.syncedAt.toLocaleTimeString('th-TH');
    if (snap === lastSnapshot) return;
    lastSnapshot = snap;
    if (modalOpen() || currentRoute() !== key) return;
    if (key === 'request') redrawPickList?.();
    else if (key === 'items' && redrawItems) redrawItems();
    else if (key === 'requests' && redrawRequests) redrawRequests();
    else if (key === 'today' && redrawToday) redrawToday();
    else if (key === 'scan') drawRecent(); // หน้าสแกน: ไม่วาดใหม่ทั้งหน้า (กล้องจะดับ)
    else render();
  } catch (e) { if (hud) hud.fail(e.message); else toast(e.message, true); } finally {
    syncing = false;
    showLive(false);
  }
}
// ดึงยอดจาก Google Sheet ทุก 45 วินาทีขณะมีคนใช้งานหน้าเว็บอยู่ (แท็บเปิดอยู่และมีการแตะ/เลื่อนภายใน 5 นาที)
// หยุดเองเมื่อไม่มีใครใช้ เพื่อไม่ให้ใช้โควตา Apps Script เกินจำเป็น
let lastActive = Date.now();
['pointerdown', 'keydown', 'scroll', 'touchstart', 'mousemove'].forEach((ev) =>
  addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true, capture: true }));
setInterval(() => {
  const idle = Date.now() - lastActive;
  if (document.visibilityState !== 'visible' || idle > 5 * 60e3 || idle < 2000) return; // ไม่ดึงระหว่างกำลังกดปุ่ม
  // เฉพาะหน้าที่วาดใหม่ได้โดยไม่ทำให้สิ่งที่กำลังพิมพ์หาย
  if (['home', 'request', 'items', 'dashboard', 'scan'].includes(currentRoute())) syncFromSheet();
}, 45e3);
// กลับมาที่แท็บ / แอปบนมือถือ → ดึงยอดล่าสุด
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncFromSheet(); });

// ---------- เว็บอัปเดตตัวเอง: ไม่ต้องกดรีเฟรช ----------
// เช็ครุ่นของเว็บ (build-info.js ที่ Cloudflare เขียนตอนขึ้นเว็บ) ทุก 5 นาที และเมื่อกลับมาที่แท็บ / แอป
// มีรุ่นใหม่ → โหลดหน้าใหม่เองเมื่อไม่มีใครใช้งานอยู่ (ไม่มีของที่เลือกไว้ / ข้อความที่พิมพ์ค้าง / หน้าต่างเปิด / กำลังบันทึกหรือพิมพ์)
// ล็อกอินเจ้าหน้าที่และหน้าที่เปิดอยู่ยังเหมือนเดิม
const UPDATED_KEY = 'auto-updated';
const RELOAD_KEY = 'reload-for';
const justUpdated = ssGet(UPDATED_KEY) === BUILD.commit && !!BUILD.commit;
ssDel(UPDATED_KEY);
const typed = new Set(); // ช่องที่ผู้ใช้กรอก (ไม่นับช่องค้นหา)
['input', 'change'].forEach((ev) => document.addEventListener(ev, (e) => { if (e.target.matches('input:not([type=search]), textarea, select')) typed.add(e.target); }, true));
let lastPress = Date.now();
['pointerdown', 'keydown'].forEach((ev) => addEventListener(ev, () => { lastPress = Date.now(); }, { passive: true, capture: true }));
function canReload() {
  typed.forEach((el) => { if (!el.isConnected) typed.delete(el); });
  return !Object.keys(state.picks).length && ![...typed].some((el) => el.value.trim()) && !saving && !printJobs && !rcv.pending.size && !syncing
    && !document.querySelector('dialog[open], .hud') && !scan.stream && !document.fullscreenElement;
}
async function newerVersion() {
  if (!BUILD.commit || navigator.onLine === false) return '';
  try {
    const res = await fetch('build-info.js', { cache: 'no-store' });
    const commit = res.ok ? (await res.text()).match(/"commit":"([0-9a-f]{7,})"/)?.[1] : '';
    return commit && commit !== BUILD.commit ? commit : '';
  } catch { return ''; }
}
let newer = '';
let checkedAt = Date.now();
let checking = false;
// idleFor = เวลาที่ต้องไม่มีใครแตะก่อนโหลดใหม่ · เพิ่งกลับมาที่แท็บ: ดูแค่การกด (ขยับเมาส์ไม่นับ)
async function autoUpdate(back = false) {
  if (checking || (!back && !newer && Date.now() - checkedAt < 5 * 60e3)) return;
  const idleFor = currentRoute() === 'scan' ? 120e3 : 30e3;
  const quiet = () => Date.now() - (back ? lastPress : Math.max(lastPress, lastActive)) >= idleFor && canReload();
  if (newer && !quiet()) return;
  checking = true;
  try {
    newer = await newerVersion(); // เช็คซ้ำก่อนโหลดใหม่เสมอ: เน็ตหลุดอยู่จะได้ไม่เจอหน้าว่าง
    checkedAt = Date.now();
    if (!newer || !quiet()) return;
    // โหลดแล้วยังได้รุ่นเดิม (ไฟล์ยังกระจายไม่ทั่ว): รอ 10 นาทีค่อยลองอีก ไม่วนโหลดซ้ำ
    const [tried, at] = ssGet(RELOAD_KEY).split('|');
    if (tried === newer && Date.now() - Number(at) < 10 * 60e3) return;
    ssSet(RELOAD_KEY, `${newer}|${Date.now()}`);
    ssSet(UPDATED_KEY, newer);
    location.reload();
  } finally { checking = false; }
}
setInterval(() => autoUpdate(), 20e3);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoUpdate(true); });
if (justUpdated) setTimeout(() => toast('อัปเดตเว็บเป็นรุ่นล่าสุดแล้ว'), 900);

window.addEventListener('hashchange', route);

// วาดหน้าปัจจุบันใหม่หลังบันทึกข้อมูล
function refresh() {
  lastSnapshot = JSON.stringify(state.db);
  render();
}

// ===================== ภาพพัสดุ 3 มิติ (docs/img) =====================
// เดาภาพจากชื่อ/หมวดพัสดุ ไม่ต้องตั้งในชีต (ไม่ตรงคำไหนใช้ภาพกล่อง)
const ART = [
  ['glove', /ถุงมือ|glove/],
  ['mask', /หน้ากาก|mask|n95/],
  ['blade', /ใบมีด|blade|เข็ม|needle|syringe|ไซริ|กรรไกร|lancet|scalpel|มีด/],
  ['tape', /เทป|tape|พลาสเตอร์|plaster|transpore|micropore|tegaderm|opsite|ปิดแผล|dressing|film/],
  ['gauze', /ก๊อซ|ก็อซ|ก๊อส|gauze|สำลี|cotton|sponge|swab|ผ้า|pad/],
  ['tube', /สาย|ท่อ|tube|foley|cath|line|airway|suction|cannula|canula|ett|way|connector|set/],
  ['bottle', /ขวด|น้ำเกลือ|alcohol|แอลกอฮอล์|nss|solution|เจล|gel|สบู่|น้ำยา|ml|humidifier|spray/],
  ['capsule', /ยา(?!ง)|capsule|tablet|เม็ด/],
  ['clipboard', /กระดาษ|ปากกา|แฟ้ม|แบบฟอร์ม|ซอง|สมุด|paper|pen|สำนักงาน|เครื่องเขียน/],
];
const artCache = new Map();
function itemArt(i) {
  const key = `${i.name}|${i.category || ''}`;
  if (!artCache.has(key)) {
    const t = key.toLowerCase().replace(/(มิ|ไม่)ใช่ยา/g, ''); // หมวด "เวชภัณฑ์มิใช่ยา" ไม่ใช่ยา
    artCache.set(key, (ART.find(([, re]) => re.test(t)) || ['box'])[0]);
  }
  return `img/${artCache.get(key)}.webp`;
}
const artImg = (i, cls = 'art-thumb') => `<span class="${cls}" aria-hidden="true"><img src="${itemArt(i)}" alt="" loading="lazy" decoding="async" width="88" height="88"></span>`;

// ===================== ส่วนประกอบ UI v2 (ตามต้นแบบ) =====================
// ป้ายแผนกสีเจล: สีตามชื่อแผนก (แผนกที่ไม่รู้จักได้สีจากชุดสีเดิมเสมอ)
const DEPT_COLORS = { ICU: '#1d66dd', ER: '#c24a20', OR: '#17785f', LR: '#a3407a', IPD5: '#5b4fc4', IPD6: '#356d9e', OPD: '#7a5a17', CSSD: '#3d5577' };
const DEPT_PALETTE = ['#1d66dd', '#c24a20', '#17785f', '#a3407a', '#5b4fc4', '#356d9e', '#7a5a17', '#3d5577', '#0e7c86', '#9a4d14'];
function deptColor(d) {
  const k = String(d || '').trim().toUpperCase();
  if (DEPT_COLORS[k]) return DEPT_COLORS[k];
  let h = 0;
  for (const c of k) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return DEPT_PALETTE[h % DEPT_PALETTE.length];
}
const deptBadge = (d) => {
  const t = String(d || '?').trim();
  const short = t.length > 5 ? t.slice(0, 4) : t;
  return `<span class="dept${short.length > 3 ? ' long' : ''}" style="--dc:${deptColor(t)}" aria-hidden="true">${esc(short)}</span>`;
};
// ป้ายสถานะมีจุด (good / warn / bad / info)
const tag = (tone, text) => `<span class="tag ${tone}">${text}</span>`;
// วันเวลาในข้อมูลเป็น "YYYY-MM-DD HH:MM:SS" (Safari อ่านแบบมีช่องว่างไม่ได้)
const parseStamp = (s) => new Date(String(s || '').replace(' ', 'T'));
const TIME_FMT = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit' });
const fmtTime = (s) => { const d = parseStamp(s); return isNaN(d) ? '' : TIME_FMT.format(d); };
const IC_DL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 3h2v9.2l3.3-3.3 1.4 1.4L12 16 6.3 10.3l1.4-1.4L11 12.2V3ZM5 18h14v2H5v-2Z"/></svg>';
// เวลาที่รอ (นาที/ชม.) จากเวลาที่เบิก
function waitText(iso) {
  const m = Math.max(0, Math.round((Date.now() - parseStamp(iso).getTime()) / 60000));
  if (m < 60) return `${fmtNum(m)} นาที`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} ชม.${m % 60 ? ` ${m % 60} นาที` : ''}`;
  return `${fmtNum(Math.floor(m / 1440))} วัน`;
}
// หัววันในรายการ: วันนี้ / เมื่อวาน / วันที่
function dayLabel(ymd) {
  const d = new Date(ymd + 'T00:00:00');
  const wd = d.toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' });
  const t = today();
  const y = new Date(Date.now() - 864e5);
  const yd = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
  return ymd === t ? `วันนี้ · ${wd}` : ymd === yd ? `เมื่อวาน · ${wd}` : wd;
}

// ===================== Home =====================
// หน้าแรกแบบหน้าโชว์สินค้า: หัวเรื่องใหญ่กลางจอ ภาพ 3 มิติ ตัวเลขสด ขั้นตอน 3 ขั้น หมวดพัสดุ ช่วยเหลือ
const ART_LABEL = { glove: 'ถุงมือ', mask: 'หน้ากาก', gauze: 'ผ้าก๊อซ / สำลี', tube: 'สาย / ท่อ', tape: 'เทป / ปิดแผล', bottle: 'น้ำยา / ขวด', blade: 'เข็ม / ใบมีด', capsule: 'ยา', clipboard: 'สำนักงาน', box: 'อื่น ๆ' };
const artKind = (i) => itemArt(i).slice(4, -5);
function renderHome(page) {
  const items = state.db.items.filter((i) => i.active);
  const ready = items.filter((i) => i.available_qty > 0);
  const low = items.filter(isLow);
  const todayTh = new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' });
  // หมวดพัสดุ (เดาจากชื่อ) เรียงตามจำนวนรายการ ไม่รวม "อื่น ๆ"
  const kinds = new Map();
  for (const i of items) { const k = artKind(i); if (k !== 'box') kinds.set(k, (kinds.get(k) || 0) + 1); }
  const topKinds = [...kinds].sort((x, y) => y[1] - x[1]).slice(0, 5); // ใบใหญ่ 1 + ใบเล็ก 4 เต็มตารางพอดี
  const tel = CONTACT_PHONE.replace(/[^\d+]/g, '');
  page.classList.add('home2');
  page.insertAdjacentHTML('beforeend', `
    <section class="hx hx2">
      <p class="hx-pill"><i aria-hidden="true"></i>${esc(CONFIG.HOSPITAL_NAME || 'ระบบพัสดุ')}<span>· ${esc(todayTh)}</span></p>
      <h1 class="hx-title"><span id="home-title">เบิกพัสดุ</span><span class="hx-grad">ง่าย ๆ <span class="nw">ในคลิกเดียว</span></span></h1>
      <p class="hx-lead">เห็นยอดคงเหลือจริงก่อนเบิก กรอกชื่อและแผนก<br class="desk-br"> แล้วรับตั๋ว QR และใบเบิก PDF ได้ทันที</p>
      <div class="hx-cta">
        <a class="btn primary lg hx-go" href="#/request">เริ่มเบิกพัสดุ<span class="hx-go-shine" aria-hidden="true"></span></a>
      </div>
      <div class="hx-stage" aria-hidden="true">
        <span class="hx-ring"></span>
        <span class="hx-glow"></span>
        <img class="hx-main" src="img/hero.webp" alt="" width="1099" height="878" decoding="async" fetchpriority="high">
      </div>
    </section>

    <section class="hx-stats stat-strip" data-rv id="hx-next" aria-label="ภาพรวมพัสดุตอนนี้">
      <a href="#/items"><span class="v">${fmtNum(items.length)}</span><span class="l">รายการพัสดุ</span></a>
      <a href="#/items" class="ok"><span class="v">${fmtNum(ready.length)}</span><span class="l">มีของพร้อมเบิก</span></a>
      <a href="#/items?low=1" class="${low.length ? 'warn' : ''}"><span class="v">${fmtNum(low.length)}</span><span class="l">หมด / ใกล้หมด</span></a>
    </section>
    <form class="hx-search" id="home-q" role="search" data-rv>
      <label class="search">${ICON.search}<input type="search" name="q" autocomplete="off" placeholder="ค้นหาพัสดุ เช่น ถุงมือ, airway" aria-label="ค้นหาพัสดุ"></label>
      <button class="hx-search-go" type="submit" aria-label="ค้นหาแล้วเริ่มเบิก">›</button>
    </form>
    <a class="hx-stock-link" data-rv href="#/items">ดูพัสดุคงเหลือทั้งหมด <span aria-hidden="true">›</span></a>

    <section class="hx-sec" aria-labelledby="hx-steps-t">
      <p class="hx-kicker" data-rv>ใช้งานง่าย</p>
      <h2 class="hx-h2" id="hx-steps-t" data-rv>3 ขั้นตอน ได้ตั๋วทันที</h2>
      <ol class="hx-steps" id="hx-steps">
        <li data-rv><img src="img/box.webp" alt="" width="120" height="120" loading="lazy"><b><i>1</i>เลือกพัสดุ</b><span>ค้นหาหรือไล่ตาม A–Z / ก–ฮ เลือกได้หลายรายการในใบเดียว</span></li>
        <li data-rv><img src="img/clipboard.webp" alt="" width="120" height="120" loading="lazy"><b><i>2</i>กรอกชื่อและแผนก</b><span>ชื่อหัวหน้าแผนก ระบบใส่ให้อัตโนมัติ ไม่ต้องกรอกกระดาษ</span></li>
        <li data-rv><img src="img/chart.webp" alt="" width="120" height="120" loading="lazy"><b><i>3</i>รับตั๋ว QR และใบเบิก</b><span>แสดง QR ตอนรับของ บันทึกตั๋วลงแกลเลอรี่ หรือบันทึก PDF ไว้พิมพ์</span></li>
      </ol>
    </section>

    <a class="hx-tq" data-rv href="#/tickets">
      <span class="hx-tq-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 3h8v8H3V3Zm2 2v4h4V5H5Zm8-2h8v8h-8V3Zm2 2v4h4V5h-4ZM3 13h8v8H3v-8Zm2 2v4h4v-4H5Zm8-2h2v2h-2v-2Zm2 2h2v2h-2v-2Zm2-2h2v2h-2v-2Zm2 2h2v2h-2v-2Zm-6 2h2v2h-2v-2Zm2 2h2v2h-2v-2Zm2-2h2v2h-2v-2Zm2 2h2v2h-2v-2Z"/></svg></span>
      <span class="hx-tq-tx"><b>เบิกแล้ว? เช็คตั๋วของคุณ</b><span>กรอกชื่อจริงและแผนก ดู QR และบันทึกตั๋วได้อีกครั้ง</span></span>
      <span class="hx-tq-go" aria-hidden="true">›</span>
    </a>

    ${topKinds.length ? `<section class="hx-sec" aria-labelledby="hx-kinds-t">
      <p class="hx-kicker" data-rv>เลือกตามหมวด</p>
      <h2 class="hx-h2" id="hx-kinds-t" data-rv>หาของที่ต้องการได้เร็วขึ้น</h2>
      <div class="hx-bento">
        ${topKinds.map(([k, n]) => `<a class="hx-tile" data-rv href="#/request?kind=${k}">
          <img src="img/${k}.webp" alt="" width="120" height="120" loading="lazy">
          <b>${esc(ART_LABEL[k])}</b><span>${fmtNum(n)} รายการ</span><i aria-hidden="true">›</i></a>`).join('')}
      </div>
    </section>` : ''}

    <section class="hx-help" data-rv aria-label="ต้องการความช่วยเหลือ">
      <img src="img/bell.webp" alt="" width="120" height="120" loading="lazy">
      <div class="hx-help-tx"><h2>ของหมด หรือไม่แน่ใจ?</h2><p>ของที่หมดหรือคงเหลือ 0 ต้องติดต่อเจ้าหน้าที่พัสดุก่อนเบิกทุกครั้ง</p></div>
      <div class="hx-help-act">
        ${tel ? `<a class="btn contact-call" href="tel:${esc(tel)}">${ICON.phone}<span>โทร ${esc(CONTACT_PHONE)}</span></a>` : ''}
        ${CONTACT_LINE ? `<a class="btn contact-line" href="${esc(CONTACT_LINE)}" target="_blank" rel="noopener">${ICON.chat}<span>LINE</span></a>` : ''}
        <a class="btn" href="#/help">${ICON.book}<span>วิธีใช้งาน</span></a>
      </div>
    </section>

    <section class="hx-end" data-rv>
      <span class="hx-end-glow" aria-hidden="true"></span>
      <img src="img/cross.webp" alt="" width="120" height="120" loading="lazy" aria-hidden="true">
      <h2>พร้อมเบิกแล้วใช่ไหม</h2>
      <p>ใช้เวลาไม่ถึง 1 นาที</p>
      <a class="btn primary lg" href="#/request">เริ่มเบิกพัสดุ</a>
    </section>`);
  homeSky();
  $('#home-q').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = e.target.q.value.trim();
    location.hash = q ? `#/request?q=${encodeURIComponent(q)}` : '#/request';
  });
  heroParallax($('.hx'));
  reveal(page);
}
// ของ 3D ขยับตามเมาส์เล็กน้อย (เฉพาะคอมที่มีเมาส์ และไม่ได้ตั้งค่าลดการเคลื่อนไหว)
function heroParallax(hero) {
  if (!hero || !motionOK() || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let raf = 0;
  hero.addEventListener('pointermove', (e) => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const r = hero.getBoundingClientRect();
      hero.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      hero.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    });
  });
  hero.addEventListener('pointerleave', () => { hero.style.setProperty('--px', 0); hero.style.setProperty('--py', 0); });
}
// พื้นหลังหน้าแรก: แสงออโรร่าเคลื่อนช้า ๆ + ของ 3D และฟองอากาศไม่กี่ชิ้นลอยขึ้นตามการเลื่อนหน้า (อยู่นอก #page ลบทิ้งใน render())
// ปุ่ม "เลื่อนลงดูต่อ" จางหายเมื่อเริ่มเลื่อน · เส้นขั้นตอนเติมสีตามการเลื่อน
function homeSky() {
  const sky = document.createElement('div');
  sky.className = 'hx-sky';
  sky.setAttribute('aria-hidden', 'true');
  const things = [['capsule', 8, 18, 1.25, 58], ['glove', 84, 34, 0.8, 64], ['mask', 6, 78, 1.05, 52], ['tape', 88, 112, 0.7, 46], ['bottle', 12, 150, 0.95, 56]];
  // ฉากหลัง: สีไล่เฉดหลอมรวม (mesh) + แสงนวลหลังหัวข้อ + ของ 3D ลอย + เม็ดละเอียด
  sky.innerHTML = `<i class="sky-base"></i>
    <div class="sky-mesh"><i class="m1"></i><i class="m2"></i><i class="m3"></i><i class="m4"></i><i class="m5"></i></div><i class="sky-halo"></i>
    <div class="sk-float">${things.map(([img, x, y, k, w], n) => `<img src="img/${img}.webp" alt="" width="${w}" height="${w}" decoding="async" style="--x:${x}%;--y:${y}vh;--k:${k};--n:${n}">`).join('')}</div>
    <i class="sky-grain"></i>`;
  // ปุ่ม "เลื่อนลงดูต่อ" ลอยติดขอบล่างจอ (เห็นเสมอในจอแรก ไม่ว่าจอสูงเท่าไร)
  const cue = document.createElement('button');
  cue.type = 'button';
  cue.className = 'hx-cue';
  cue.setAttribute('aria-label', 'เลื่อนลงดูต่อ');
  cue.innerHTML = '<span class="hx-cue-mouse" aria-hidden="true"><i></i></span><span class="hx-cue-tx">เลื่อนลงดูต่อ</span><span class="hx-cue-chev" aria-hidden="true"><i></i><i></i></span>';
  document.body.append(sky, cue);
  const steps = $('#hx-steps');
  cue?.addEventListener('click', () => {
    const t = $('#hx-next');
    if (t) window.scrollTo({ top: t.getBoundingClientRect().top + scrollY - $('#nav-bar').offsetHeight - 16, behavior: motionOK() ? 'smooth' : 'auto' });
  });
  let raf = 0;
  const update = () => {
    raf = 0;
    if (!sky.isConnected) { cue.remove(); removeEventListener('scroll', onScroll); return; }
    const y = scrollY;
    sky.style.setProperty('--sy', y.toFixed(0));
    // สีพื้นหลังค่อย ๆ เปลี่ยนจากฟ้า → ชมพูพีชตามการเลื่อน (0 → 1 ตลอดหน้า)
    cue?.classList.toggle('gone', y > 60);
    if (steps) {
      const r = steps.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (innerHeight * 0.7 - r.top) / r.height));
      steps.style.setProperty('--p', p.toFixed(3));
      [...steps.children].forEach((li, k) => li.classList.toggle('on', p >= (k + 0.2) / steps.children.length));
    }
  };
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
  addEventListener('scroll', onScroll, { passive: true });
  // คอม: ฉากหลังขยับตามเมาส์เล็กน้อย (มีมิติ) · มือถือ / ลดการเคลื่อนไหว = ไม่ขยับ
  if (motionOK() && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let praf = 0, mx = 0, my = 0;
    const onMove = (e) => {
      if (!sky.isConnected) { removeEventListener('pointermove', onMove); return; }
      mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1;
      if (!praf) praf = requestAnimationFrame(() => { praf = 0; sky.style.setProperty('--mx', mx.toFixed(3)); sky.style.setProperty('--my', my.toFixed(3)); });
    };
    addEventListener('pointermove', onMove, { passive: true });
  }
  update();
}
// เนื้อหาค่อย ๆ ปรากฏเมื่อเลื่อนมาถึง (เบลอ → ชัด) · ลดการเคลื่อนไหว / ไม่รองรับ = แสดงทันที
let revealIO = null;
function reveal(root) {
  revealIO?.disconnect();
  const els = $$('[data-rv]', root);
  if (!motionOK() || !('IntersectionObserver' in window)) return;
  const groups = new Map();
  els.forEach((el) => {
    const p = el.parentElement;
    const n = groups.get(p) || 0;
    groups.set(p, n + 1);
    el.style.setProperty('--rv-i', n);
    el.classList.add('rv');
  });
  revealIO = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add('rv-in');
    if (e.target.matches('.stat-strip')) countUp(e.target.parentElement);
    revealIO.unobserve(e.target);
  }), { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  els.forEach((el) => revealIO.observe(el));
}

// ===================== Request form (เบิก) =====================
let redrawPickList = null;
const MAX_QTY = 9999;
let rfObservers = [];

// ===================== ติดต่อเจ้าหน้าที่พัสดุ (ของหมด / เหลือ 0 ต้องสอบถามก่อนเบิก) =====================
const CONTACT_PHONE = CONFIG.CONTACT_PHONE || '';
const CONTACT_LINE = CONFIG.CONTACT_LINE || '';
function contactButtons() {
  const tel = CONTACT_PHONE.replace(/[^\d+]/g, '');
  return `<div class="contact-btns">
    ${tel ? `<a class="btn contact-call" href="tel:${esc(tel)}">${ICON.phone}<span>โทร ${esc(CONTACT_PHONE)}</span></a>` : ''}
    ${CONTACT_LINE ? `<a class="btn contact-line" href="${esc(CONTACT_LINE)}" target="_blank" rel="noopener">${ICON.chat}<span>สอบถามทาง LINE</span></a>` : ''}
  </div>`;
}
// แตะ "+ เลือก" ที่พัสดุที่หมด: ป๊อปอัปให้ติดต่อสอบถามก่อน (ถามครั้งเดียวต่อรายการ)
const outAsked = new Set();
function askOutOfStock(item, onContinue) {
  if (outAsked.has(item.id) || (!CONTACT_PHONE && !CONTACT_LINE)) { onContinue(); return; }
  confirmBox({
    title: 'พัสดุนี้หมดแล้ว',
    tone: 'warn',
    icon: ICON.phone,
    cls: 'out-ask',
    cancel: 'ยกเลิก',
    ok: 'สอบถามแล้ว เลือกเบิก',
    html: `<p class="out-ask-item"><b>${esc(item.name)}</b><br><span class="muted">${esc(item.code)} · คงเหลือ ${fmtNum(item.available_qty)} ${esc(item.unit)}</span></p>
      <p>หากต้องการเบิกของที่หมดหรือคงเหลือ 0 <b>ต้องติดต่อสอบถามเจ้าหน้าที่พัสดุก่อน</b></p>
      ${contactButtons()}`,
    onOk: () => { outAsked.add(item.id); onContinue(); },
  });
}

function renderRequestForm(page) {
  rfObservers.forEach((o) => o.disconnect());
  rfObservers = [];
  const params = hashParams();
  // มาจากปุ่ม "เบิก" ในหน้าพัสดุคงเหลือ: เลือกรายการนั้นไว้ให้
  const pre = itemById(params.get('item'));
  if (pre && pre.active && !state.picks[pre.id]) state.picks[pre.id] = 1;
  // มาจาก "เพิ่มประวัติย้อนหลัง → เบิกย้อนหลัง" ของหน้าพัสดุ: เปิดช่องวันที่ไว้ให้
  const backDate = isAdmin() && /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') || '') ? params.get('date') : '';
  // มาจากช่องค้นหาในหน้าแรก: ใส่คำค้นไว้ให้
  const q0 = (params.get('q') || '').slice(0, 80);
  let kind = ART_LABEL[params.get('kind')] ? params.get('kind') : '';
  if (params.toString()) history.replaceState(null, '', '#/request');
  const todayTh = new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  page.insertAdjacentHTML('beforeend', `
    <form id="rf" class="wd" novalidate>
      <div class="page-head wd-head">
        <span class="wd-aura" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="wd-art" aria-hidden="true">
          <img class="wd-art-main" src="img/box.webp" alt="" width="120" height="120">
          <img class="wd-art-f f1" src="img/capsule.webp" alt="" width="120" height="120">
          <img class="wd-art-f f2" src="img/glove.webp" alt="" width="120" height="120">
        </span>
        <div class="wd-head-row">
          <div class="wd-head-text">
            <p class="eyebrow">${esc(CONFIG.HOSPITAL_NAME || 'ระบบพัสดุ')} <span class="eyebrow-date">· ${esc(todayTh)}</span></p>
            <h1 id="rf-title">เบิกพัสดุ</h1>
            <p class="lead" id="rf-lead">กด + หรือพิมพ์จำนวน กรอกชื่อและแผนก แล้วรับใบเบิกเป็นไฟล์ PDF ได้ทันที</p>
            <p class="wd-live" id="rf-live"></p>
          </div>
          <ol class="steps" id="rf-steps" aria-label="ขั้นตอนการเบิก">
            <span class="steps-thumb" aria-hidden="true"></span>
            <li data-step="1"><b>1</b><span>เลือกพัสดุ</span></li>
            <li data-step="2"><b>2</b><span>กรอกชื่อ</span></li>
            <li data-step="3"><b>3</b><span>ส่งใบเบิก</span></li>
          </ol>
        </div>
      </div>
      <aside class="group slip">
        <div class="slip-head">
          <span class="slip-ic" aria-hidden="true">${ICON.withdraw}</span>
          <div><h2>ใบเบิกพัสดุ</h2><p class="slip-sub">ฉบับร่าง · ${esc(new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }))}</p></div>
          <span class="slip-n" id="rf-slip-n" hidden></span>
          <button type="button" class="slip-close" data-slip-close aria-label="ปิดใบเบิก">×</button>
        </div>
        <div class="slip-items" id="rf-slip" aria-live="polite"></div>
        <div class="slip-tear" aria-hidden="true"><i></i></div>
        <div class="who">
          <div class="who-card" id="rf-who" aria-hidden="true">
            <span class="who-av" id="rf-av">${ICON.user}</span>
            <span class="who-tx"><small>ผู้รับพัสดุ</small><b id="rf-who-n"></b><span id="rf-who-d"></span></span>
            <span class="who-ok">${TOAST_IC.ok}</span>
          </div>
          <div class="fields who-fields">
            <label class="field">ชื่อจริง <span class="req">*</span>
              <input name="first_name" required autocomplete="given-name" lang="th" data-thai placeholder="เช่น สมชาย" value="${esc(lsGet('last-first') || splitName(lsGet('last-name'))[0])}"></label>
            <label class="field">นามสกุล <span class="req">*</span>
              <input name="last_name" required autocomplete="family-name" lang="th" data-thai placeholder="เช่น ใจดี" value="${esc(lsGet('last-first') ? lsGet('last-last') : splitName(lsGet('last-name'))[1])}"></label>
            <p class="who-hint full"><span aria-hidden="true">ก</span>ชื่อจริง-นามสกุลจริง <b>ภาษาไทยเท่านั้น</b> · ไม่ใช้ชื่อเล่น</p>
            <label class="field full">แผนก <span class="req">*</span>
              <select name="department" required>${deptOptions(lsGet('last-dept'))}</select></label>
            <p class="head-auto full" id="rf-head">${headNote(lsGet('last-dept'))}</p>
            <button type="button" class="note-add full" id="rf-note-add">${IC.plus}เพิ่มหมายเหตุ <span>(ไม่บังคับ)</span></button>
            <label class="field full" id="rf-note" hidden>หมายเหตุ <span class="hint">(ไม่บังคับ)</span>
              <input name="note" placeholder="เช่น ใช้ทดแทนชั่วคราวระหว่างรอของ"></label>
            ${isAdmin() ? `<label class="field full rf-date">วันที่เบิก <span class="hint">(เจ้าหน้าที่ · ลงใบเบิกย้อนหลังได้)</span>${dateInput('date', backDate || today())}
              <span class="hint warn-t" id="rf-back" hidden>ลงย้อนหลัง: ใบนี้นับในรายงาน/งบของวันที่นี้ · เลขที่ใบเบิกตามปีของวันที่นี้ · ไม่แจ้งเตือน LINE</span></label>` : ''}
          </div>
        </div>
        <div class="checkout">
          <span class="sum-thumbs" id="rf-thumbs" aria-hidden="true"></span>
          <div class="sum"><strong id="rf-count"></strong><b class="sum-money" id="rf-money" hidden></b><span id="rf-detail"></span></div>
          <p class="thai-block-note" hidden>⚠️ ชื่อ-นามสกุลมีภาษาอังกฤษ — แก้เป็นภาษาไทยก่อนจึงจะส่งได้</p>
          <button type="button" class="btn primary lg" id="rf-open">ดูใบเบิก</button>
          <button class="btn primary lg" id="rf-submit"></button>
        </div>
      </aside>
      <div class="slip-scrim" data-slip-close hidden></div>
      <section class="pick-col" aria-labelledby="rf-pick-h">
        <h2 class="sr-only" id="rf-pick-h">เลือกพัสดุ</h2>
        <div class="pick-tools">
          <div class="v2-bar pick-bar">
            <div class="search">${ICON.search}<input type="search" id="rf-q" autocomplete="off" placeholder="ค้นหาชื่อหรือรหัส เช่น Foley, ถุงมือ, NSO-010"></div>
            <div class="segmented" id="rf-show">
              <button type="button" data-show="all">ทั้งหมด</button>
              <button type="button" data-show="ready">มีของ</button>
              <button type="button" data-show="picked">เลือกแล้ว<span class="seg-count" id="rf-picked-n"></span></button>
            </div>
          </div>
          <div class="az" id="rf-az"></div>
        </div>
        <div class="v2-bar chips-bar"><div class="chips scroll" id="rf-kinds" role="group" aria-label="หมวดพัสดุ"></div><span class="muted small" id="rf-shown"></span></div>
        <div class="v2-bar freq" id="rf-freq" hidden></div>
        <div id="rf-list"></div>
      </section>
    </form>`);

  const form = $('#rf');
  // มือถือ/แท็บเล็ต (ตามต้นแบบ): เลือกพัสดุก่อน แล้วกด "ดูใบเบิก" เปิดใบเบิกขึ้นจากด้านล่างเพื่อกรอกชื่อและยืนยัน
  const html = document.documentElement;
  html.classList.remove('sheet-lock');
  const sheetMq = matchMedia('(max-width: 999px)');
  const setSheet = (open) => {
    form.classList.toggle('slip-open', open);
    html.classList.toggle('sheet-lock', open && sheetMq.matches);
    $('.slip-scrim', form).hidden = !open;
    if (open) { $('.slip', form).scrollTop = 0; addEventListener('hashchange', () => html.classList.remove('sheet-lock'), { once: true }); }
  };
  $('#rf-open').addEventListener('click', () => setSheet(true));
  form.addEventListener('click', (e) => { if (e.target.closest('[data-slip-close]')) setSheet(false); });
  form.addEventListener('keydown', (e) => { if (e.key === 'Escape' && form.classList.contains('slip-open')) setSheet(false); });
  sheetMq.addEventListener?.('change', () => setSheet(false));
  // วันที่เบิกย้อนหลัง: บอกว่าเป็นใบย้อนหลัง
  const drawBack = () => { const d = form.date && parseThDate(form.date.value); $('#rf-back').hidden = !(d && d < today()); };
  form.date?.addEventListener('input', drawBack);
  if (form.date) drawBack();
  if (backDate) setTimeout(() => form.date?.focus(), 300);
  // เปลี่ยนแผนก → แสดงชื่อหัวหน้าแผนกนั้น (ระบบใส่ให้ตอนบันทึก)
  form.department.addEventListener('change', () => { $('#rf-head').innerHTML = headNote(form.department.value); });
  // บัตรผู้รับพัสดุ: อักษรแรกของชื่อบนวงกลมสีของแผนก อัปเดตตามที่พิมพ์
  function drawWho() {
    const f = form.first_name.value.trim(), l = form.last_name.value.trim(), d = form.department.value;
    const card = $('#rf-who');
    const ch = f.replace(/^[เแโใไ]/, '').charAt(0);
    const av = $('#rf-av');
    if (av.dataset.ch !== ch) { av.dataset.ch = ch; av.innerHTML = ch ? esc(ch) : ICON.user; bump(av); }
    av.style.setProperty('--dc', d ? deptColor(d) : '');
    $('#rf-who-n').textContent = f || l ? `${f} ${l}`.trim() : 'ยังไม่ได้กรอกชื่อ';
    $('#rf-who-d').textContent = d ? deptFull(d) : 'เลือกแผนกด้านล่าง';
    const done = !!(f && l && d && !thaiProblem(f) && !thaiProblem(l));
    if (done && !card.classList.contains('done')) bump($('.who-ok', card));
    card.classList.toggle('done', done);
    card.classList.toggle('blank', !f && !l);
  }
  form.addEventListener('input', drawWho);
  form.addEventListener('change', drawWho);
  drawWho();
  const noteBox = $('#rf-note'), noteAdd = $('#rf-note-add');
  const showNote = (on) => { noteBox.hidden = !on; noteAdd.hidden = on; };
  noteAdd.addEventListener('click', () => { showNote(true); form.note.focus(); });
  form.note.addEventListener('blur', () => { if (!form.note.value.trim()) showNote(false); });
  const navH = () => $('#nav-bar').offsetHeight;
  const tools = $('.pick-tools');
  let spy = null, spyToken = 0;
  // เส้นใต้แถบค้นหาขึ้นเฉพาะตอนแถบติดอยู่ใต้เมนู
  if ('IntersectionObserver' in window) {
    const st = new IntersectionObserver(([e]) => tools.classList.toggle('stuck', !e.isIntersecting && e.boundingClientRect.top < navH()),
      { rootMargin: `-${navH()}px 0px 0px 0px` });
    st.observe(tools.previousElementSibling);
    rfObservers.push(st);
  }
  // ไฮไลต์ตัวอักษรของกลุ่มที่กำลังดูอยู่ในแถบ A–Z
  function markLetter(idx) {
    const az = $('#rf-az');
    let on;
    $$('button', az).forEach((b) => { const m = b.dataset.jump === idx; b.classList.toggle('on', m); if (m) on = b; });
    if (on) az.scrollTo({ left: on.offsetLeft - (az.clientWidth - on.offsetWidth) / 2, behavior: motionOK() ? 'smooth' : 'auto' });
  }
  const allowed = () => itemsView().filter((i) => i.active);
  // ขั้นตอน 1 เลือกพัสดุ → 2 กรอกชื่อ → 3 ส่งใบเบิก
  function drawSteps() {
    const picked = Object.keys(state.picks).length > 0;
    const named = !!(form.first_name?.value.trim() && form.last_name?.value.trim() && form.department?.value);
    const st = [picked ? 'done' : 'on', named ? 'done' : picked ? 'on' : '', picked && named ? 'on' : ''];
    $$('#rf-steps li').forEach((li, k) => {
      const was = li.className;
      li.className = st[k];
      li.querySelector('b').innerHTML = st[k] === 'done' ? TOAST_IC.ok : String(k + 1);
      if (st[k] === 'on') li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      if (st[k] === 'done' && was && was !== 'done' && motionOK()) li.classList.add('just-done');
    });
    moveThumb();
    // ครบทุกขั้น: ปุ่มยืนยันมีแสงวิ่งชวนกด
    const ready = picked && named;
    $('#rf-submit').classList.toggle('go', ready);
    $('#rf-open').classList.toggle('go', picked);
  }
  // แถบสีของขั้นตอนปัจจุบันเลื่อนไปมาแบบของเหลว (แทนการสลับสีทันที)
  // วัดขนาดใหม่เฉพาะเมื่อขั้นตอนเปลี่ยน หรือกรอบเปลี่ยนขนาด (force) · ถ้าวัดทุกครั้งที่วาดรายการใหม่
  // (พิมพ์ค้นหา/กด +) เบราว์เซอร์ต้องจัดหน้าการ์ดพัสดุทั้งหมดทันที มือถือช้าลง ~100 ms ต่อครั้ง
  let thumbOn = null;
  function moveThumb(force = false) {
    const box = $('#rf-steps');
    if (!box) return;
    const on = $('li.on', box);
    const th = $('.steps-thumb', box);
    if (!th) return;
    box.classList.toggle('has-thumb', !!on);
    if (on === thumbOn && !force) return;
    thumbOn = on;
    if (!on) return;
    th.style.width = on.offsetWidth + 'px';
    th.style.transform = `translateX(${on.offsetLeft}px)`;
    if (!box.classList.contains('thumb-ready')) requestAnimationFrame(() => box.classList.add('thumb-ready'));
  }
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => moveThumb(true));
    ro.observe($('#rf-steps'));
    rfObservers.push(ro);
  }
  form.addEventListener('input', drawSteps);
  form.addEventListener('change', drawSteps);
  // เบิกบ่อยของแผนกนี้ (จำในเครื่องนี้หลังส่งใบเบิกสำเร็จ) · กดเพื่อเพิ่มทีละ 1
  const freqOf = (d) => { try { return JSON.parse(lsGet('freq') || '{}')[d] || {}; } catch { return {}; } };
  function drawFreq() {
    const box = $('#rf-freq');
    const d = form.department?.value || lsGet('last-dept') || '';
    const f = freqOf(d);
    const top = Object.keys(f).sort((a, b) => f[b] - f[a]).map(itemById).filter((i) => i && i.active).slice(0, 4);
    box.hidden = top.length < 2;
    if (box.hidden) return;
    box.innerHTML = `<p class="freq-h"><b>${esc(d)} เบิกบ่อย</b> · กดเพื่อเพิ่มทีละ 1</p><div class="freq-list">${top.map((i) => {
      const n = state.picks[i.id] || 0;
      return `<button type="button" class="freq-it${n ? ' on' : ''}" data-inc="${i.id}" aria-label="เพิ่ม ${esc(i.name)}">${artImg(i, 'freq-art')}<span class="freq-n">${esc(i.name)}</span>${n ? `<b class="freq-q">${fmtNum(n)}</b>` : `<i class="freq-add">${IC.plus}</i>`}</button>`;
    }).join('')}</div>`;
  }

  function drawSummary() {
    const chosen = Object.entries(state.picks).map(([id, q]) => ({ item: itemById(id), q })).filter((x) => x.item);
    // หน่วยเดียวกันทั้งหมด = บอกหน่วยนั้น (เช่น 2 กล่อง) · ปนกัน = "หน่วย" (ไม่ให้เข้าใจว่า 2 กล่องคือ 2 ชิ้น)
    const units = [...new Set(chosen.map((x) => x.item.unit))];
    $('#rf-count').textContent = chosen.length ? `${chosen.length} รายการ · ${fmtNum(chosen.reduce((s, x) => s + x.q, 0))} ${units.length === 1 ? units[0] : 'หน่วย'}` : 'ยังไม่ได้เลือกพัสดุ';
    const money = round2(chosen.reduce((s, x) => s + x.q * (x.item.price || 0), 0));
    $('#rf-money').hidden = !money;
    rollNum($('#rf-money'), lastMoney, money, fmtMoney, (v) => `ราคารวม ${v} บาท`);
    $('#rf-detail').textContent = chosen.length ? chosen.map((x) => `${x.item.name} ${fmtNum(x.q)} ${x.item.unit}${hasPack(x.item) ? ` (${pcsText(x.item, x.q)})` : ''}`).join(', ') : 'เลือกพัสดุที่ต้องการเบิกจากรายการด้านบน';
    $('#rf-submit').textContent = matchMedia('(max-width: 600px)').matches ? 'ยืนยันใบเบิก' : 'ตรวจและยืนยันใบเบิก';
    const sn = $('#rf-slip-n');
    const snt = chosen.length ? `${fmtNum(chosen.length)} รายการ` : '';
    if (sn.textContent !== snt) { sn.textContent = snt; sn.hidden = !snt; bump(sn); }
    $('#rf-thumbs').innerHTML = chosen.slice(0, 3).map((x) => `<img src="${itemArt(x.item)}" alt="" width="34" height="34">`).join('');
    form.classList.toggle('has-picks', chosen.length > 0);
    drawSteps();
    // ใบเบิกด้านขวา (จอกว้าง): รายการที่เลือกพร้อมปุ่มปรับจำนวน
    $('#rf-slip').innerHTML = chosen.length
      ? `<ul class="slip-list">${chosen.map(({ item: i, q }) => `<li>
          <span class="slip-art" aria-hidden="true"><img src="${itemArt(i)}" alt="" width="36" height="36"></span>
          <div class="slip-name"><span>${esc(i.name)}</span><small>${esc(i.code)} · ${esc(i.unit)}${hasPack(i) ? ` · <b class="pcs">${fmtNum(q)} ${esc(i.unit)} = ${esc(pcsText(i, q))}</b>` : ''}${i.price > 0 ? ` · ${fmtMoney(i.price)} × ${fmtNum(q)} = <b>${fmtMoney(i.price * q)}</b> บาท` : ''}${q > i.available_qty ? ` · ${shortNote(BorrowCore.shortOf(i.available_qty, q), i.unit)}` : ''}</small></div>
          <div class="mini-step">
            <button type="button" data-dec="${i.id}" aria-label="${q === 1 ? 'นำออก' : 'ลด'} ${esc(i.name)}">${q === 1 ? IC.trash : IC.minus}</button>
            <b>${fmtNum(q)}</b>
            <button type="button" data-inc="${i.id}" aria-label="เพิ่ม ${esc(i.name)}" ${q >= MAX_QTY ? 'disabled' : ''}>${IC.plus}</button>
          </div></li>`).join('')}</ul>`
      : `<div class="slip-empty"><img src="img/box.webp" alt="" width="64" height="64"><span><b>ใบเบิกยังว่างอยู่</b><small>แตะ "+ เพิ่มลงใบเบิก" ที่การ์ดพัสดุ</small></span></div>`;
    if (chosen.length && money) {
      $('#rf-slip').insertAdjacentHTML('beforeend', `<div class="slip-total"><span>ราคารวมทั้งหมด</span><b>${fmtMoney(money)} บาท</b></div>`);
      rollNum($('#rf-slip .slip-total b'), lastMoney, money, fmtMoney, (v) => `${v} บาท`);
    }
    lastMoney = money;
  }
  let lastMoney = 0;

  // ค้นหาแบบไม่สนตัวพิมพ์เล็ก/ใหญ่ ช่องว่าง และวงเล็บ: "airway100" เจอ "Airway 100mm"
  const norm = (v) => String(v).toLowerCase().replace(/[\s\-_.,()/*"]/g, '');
  // หัวข้อกลุ่มตามตัวอักษรแรก (ภาษาไทยข้ามสระหน้า เ แ โ ใ ไ)
  const groupKey = (name) => {
    const c = name.trim().replace(/^[เแโใไ]/, '').charAt(0);
    if (/[a-z]/i.test(c)) return c.toUpperCase();
    if (/[\u0E01-\u0E2E]/.test(c)) return c;
    return '#';
  };
  let show = 'all';
  let wasEmpty = false;
  let tick = null; // การเปลี่ยนจำนวนล่าสุด ใช้เล่นอนิเมชันหลังวาดรายการใหม่
  // เบิกของที่หมดได้ ยอดจะติดลบ (ค้างจ่าย) แล้วหักล้างเมื่อรับเข้าครั้งถัดไป
  const stockBadge = (i) => i.available_qty < 0 ? `<span class="stock out">ติดลบ ${fmtNum(-i.available_qty)} ${esc(i.unit)}</span>`
    : `<span class="stock ${i.available_qty === 0 ? 'out' : isLow(i) ? 'low' : 'ok'}">คงเหลือ <b>${fmtNum(i.available_qty)}</b> ${esc(i.unit)}${isLow(i) && i.available_qty > 0 ? ' · เหลือน้อย' : ''}</span>`;
  const stockTag = (i) => i.available_qty <= 0 ? tag('bad', 'หมด') : isLow(i) ? tag('warn', 'ใกล้หมด') : tag('good', 'พร้อมเบิก');

  function drawList() {
    const q = norm($('#rf-q').value.trim());
    const all = allowed();
    let items = all;
    if (show === 'ready') items = items.filter((i) => i.available_qty > 0 || state.picks[i.id]);
    if (show === 'picked') items = items.filter((i) => state.picks[i.id]);
    if (q) items = items.filter((i) => norm(i.name + ' ' + i.code).includes(q));
    const kn = {};
    items.forEach((i) => { const k = artKind(i); kn[k] = (kn[k] || 0) + 1; });
    if (kind) items = items.filter((i) => artKind(i) === kind);
    $('#rf-kinds').innerHTML = `<button type="button" data-kind="" class="${kind ? '' : 'on'}">ทั้งหมด</button>` +
      Object.keys(ART_LABEL).filter((k) => kn[k] || k === kind).sort((a, b) => (a === 'box') - (b === 'box') || (kn[b] || 0) - (kn[a] || 0))
        .map((k) => `<button type="button" data-kind="${k}" class="${k === kind ? 'on' : ''}"><img src="img/${k}.webp" alt="" width="20" height="20">${esc(ART_LABEL[k])}<small>${fmtNum(kn[k] || 0)}</small></button>`).join('');
    drawFreq();
    const pickedN = Object.keys(state.picks).length;
    $$('#rf-show button').forEach((b) => b.classList.toggle('active', b.dataset.show === show));
    const pn = pickedN ? ` ${pickedN}` : '';
    if ($('#rf-picked-n').textContent !== pn) { $('#rf-picked-n').textContent = pn; bump($('#rf-picked-n')); }
    $('#rf-shown').textContent = `${fmtNum(items.length)} / ${fmtNum(all.length)} รายการ`;
    const readyN = all.filter((i) => i.available_qty > 0).length;
    $('#rf-live').innerHTML = `<i aria-hidden="true"></i>มีของพร้อมเบิก <b>${fmtNum(readyN)}</b> จาก ${fmtNum(all.length)} รายการ`;

    const groups = new Map();
    for (const i of items) {
      const k = groupKey(i.name);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(i);
    }
    const keys = [...groups.keys()];
    const row = (i) => {
      const n = state.picks[i.id] || 0;
      const out = i.available_qty <= 0;
      return `<li class="pick ${out ? 'out' : ''} ${n ? 'selected' : ''}">
        <div class="card-top"><span class="code">${esc(i.code)}</span>${stockTag(i)}</div>
        ${artImg(i, 'pick-art')}${n ? `<b class="pick-q" aria-hidden="true">×${fmtNum(n)}</b>` : ''}
        <div class="pick-body">
          <div class="pick-name">${esc(i.name)}</div>
          <div class="pick-meta">${stockBadge(i)}${i.price > 0 ? `<span class="price">${fmtMoney(i.price)} บาท / ${esc(i.unit)}</span>` : ''}</div>
          ${hasPack(i) ? `<div class="pick-pack">${packChip(i)}</div>` : ''}
          ${n && (hasPack(i) || i.price > 0) ? `<div class="pick-sum">เบิก <b>${fmtNum(n)} ${esc(i.unit)}</b>${hasPack(i) ? ` <b class="pcs">= ${esc(pcsText(i, n))}</b>` : ''}${i.price > 0 ? ` · รวม ${fmtMoney(i.price * n)} บาท` : ''}</div>` : ''}
        </div>
        ${n ? `<div class="step-col"><div class="stepper">
            <button type="button" data-dec="${i.id}" class="${n === 1 ? 'rm' : ''}" aria-label="${n === 1 ? 'นำออก' : 'ลด'}">${n === 1 ? IC.trash : IC.minus}</button>
            <input type="number" inputmode="numeric" min="0" max="${MAX_QTY}" value="${n}" data-qty="${i.id}" aria-label="จำนวน">
            <button type="button" data-inc="${i.id}" aria-label="เพิ่ม" ${n >= MAX_QTY ? 'disabled' : ''}>${IC.plus}</button>
          </div><span class="step-unit">${esc(i.unit)}</span></div>`
          : `<button type="button" class="btn add-btn${out ? ' out-btn' : ''}" data-inc="${i.id}">${out ? `${ICON.phone}หมด · ขอเบิก` : `${IC.plus}เพิ่มลงใบเบิก`}</button>`}
      </li>`;
    };
    // แสดงหัวข้อ A B C … ก ข ค เฉพาะตอนดูรายการยาว ๆ
    const grouped = !q && show !== 'picked' && keys.length > 3;
    $('#rf-az').innerHTML = grouped ? keys.map((k, idx) => `<button type="button" data-jump="${idx}">${esc(k)}</button>`).join('') : '';
    $('#rf-az').hidden = !grouped;
    // หน้าว่างพร้อมปุ่มแก้ได้ในแตะเดียว
    const E = (ic, t, h, acts) => `<div class="empty${wasEmpty ? '' : ' enter'}"><span class="empty-ic">${ic}</span><p class="empty-t">${t}</p>${h ? `<p class="empty-h">${h}</p>` : ''}${acts ? `<div class="empty-act">${acts}</div>` : ''}</div>`;
    const qv = esc($('#rf-q').value.trim());
    $('#rf-list').innerHTML = items.length
      ? (grouped
        ? keys.map((k, idx) => `<div class="pick-group" data-group="${idx}"><div class="pick-letter">${esc(k)}</div>
            <ul class="list">${groups.get(k).map(row).join('')}</ul></div>`).join('')
        : `<ul class="list">${items.map(row).join('')}</ul>`)
      : (show === 'picked'
        ? E(ICON.box, 'ยังไม่ได้เลือกพัสดุ', 'แตะ "+ เพิ่มลงใบเบิก" ที่การ์ดพัสดุ', '<button type="button" class="btn sm" data-show-set="ready">ดูรายการที่มีของ</button>')
        : q && show === 'ready'
          ? E(ICON.search, `ไม่พบ "${qv}" ในรายการที่มีของ`, '', '<button type="button" class="btn sm" data-show-set="all">ค้นในทั้งหมด</button><button type="button" class="btn sm plain" data-clear-q>ล้างคำค้น</button>')
          : q
            ? E(ICON.search, `ไม่พบ "${qv}"`, 'ลองพิมพ์ชื่อสั้นลง หรือค้นด้วยรหัส เช่น NSO-010', '<button type="button" class="btn sm plain" data-clear-q>ล้างคำค้น</button>')
            : E(ICON.box, 'ยังไม่มีรายการพัสดุ', '', ''));
    wasEmpty = !items.length;
    drawSummary();
    if (spy) { spy.disconnect(); rfObservers = rfObservers.filter((o) => o !== spy); spy = null; }
    // ตัวติดตามหัวข้อ A–Z: วัดความสูงเมนูในเฟรมถัดไป (ตอนนี้เพิ่งเปลี่ยนรายการ ถ้าวัดทันทีต้องจัดหน้าทั้งหมดก่อน)
    const token = ++spyToken;
    if (grouped && 'IntersectionObserver' in window) requestAnimationFrame(() => {
      if (token !== spyToken || !tools.isConnected) return;
      const top = navH() + tools.offsetHeight + 4;
      spy = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) markLetter(e.target.dataset.group); },
        { rootMargin: `-${top}px 0px -${Math.max(0, innerHeight - top - 2)}px 0px` });
      $$('#rf-list .pick-group').forEach((g) => spy.observe(g));
      rfObservers.push(spy);
    });
    if (tick) { const t = tick; tick = null; afterChange(t); }
  }
  redrawPickList = drawList;

  const setQty = (id, qty, rect = null) => {
    const i = itemById(id);
    const from = state.picks[id] || 0;
    qty = Math.max(0, Math.min(MAX_QTY, Math.floor(Number(qty) || 0)));
    if (qty) state.picks[id] = qty; else delete state.picks[id];
    if (qty) { PdfDoc.preload(); loadQr().catch(() => {}); } // โหลดตัวสร้าง PDF (900 KB) และ QR ไว้ก่อน ใบเบิก/ตั๋วจะพร้อมเร็วขึ้นหลังกดยืนยัน
    const ae = document.activeElement;
    tick = { id: String(id), from, to: qty, rect, zone: ae?.closest?.('#rf-slip') ? '#rf-slip' : '#rf-list',
      focus: ae?.matches?.('[data-dec]') ? 'dec' : ae?.matches?.('[data-inc]') ? 'inc' : ae?.matches?.('[data-qty]') ? 'qty' : null };
    drawList();
  };
  // หลังวาดใหม่: คืนโฟกัสปุ่มเดิม + อนิเมชัน (ตัวเลขเลื่อน, แถวเด้งเข้า/ออก, จำนวนในแถบยืนยันเด้ง)
  function afterChange({ id, from, to, focus, rect, zone }) {
    const q = (a, z = '#rf-list') => $(`${z} [${a}="${id}"]`);
    if (focus) [q(`data-${focus}`, zone), q('data-inc', zone), q('data-dec', zone), q('data-qty', zone)].find((el) => el && !el.disabled)?.focus({ preventScroll: true });
    if (!motionOK() || from === to) return;
    const li = (q('data-inc') || q('data-dec'))?.closest('.pick');
    if (!from) { li?.classList.add('just-on'); if (!(rect && flyToCheckout(rect, id))) bump($('#rf-count')); }
    else if (!to) { li?.classList.add('just-off'); bump($('#rf-count')); }
    else { q('data-qty')?.classList.add(to > from ? 'roll-up' : 'roll-down'); bump($('#rf-count')); }
  }
  // ภาพพัสดุลอยโค้งจากการ์ดเข้าใบเบิก (จอกว้าง: ลงแถวในใบเบิก · มือถือ: ลงแถบด้านล่าง) แล้วเด้งรับ
  function flyToCheckout(a, id) {
    if (!motionOK() || !a.width) return false;
    const item = itemById(id);
    const sheet = sheetMq.matches;
    const inView = (el) => { const r = el?.getBoundingClientRect(); return r && r.width && r.top >= 0 && r.bottom <= innerHeight ? r : null; };
    let row = sheet ? null : $(`#rf-slip [data-inc="${id}"]`)?.closest('li');
    let land = row && inView(row);
    if (!land) {
      row = null;
      const bar = $('.checkout');
      if (sheet && (!bar || +getComputedStyle(bar).opacity < 0.5)) return false;
      land = inView(sheet ? ($('#rf-thumbs img:last-child') || $('#rf-count')) : $('.slip-head')) || inView($('#rf-count'));
      if (!land) return false;
    }
    const s0 = Math.min(a.width, 96), s1 = row ? 34 : 32;
    const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2;
    const art = row && $('.slip-art', row)?.getBoundingClientRect();
    const x1 = art ? art.left + art.width / 2 : land.left + land.width / 2, y1 = art ? art.top + art.height / 2 : land.top + land.height / 2;
    const o = document.createElement('i');
    o.className = 'fly';
    o.innerHTML = `<i><img src="${item ? itemArt(item) : 'img/box.webp'}" alt="" width="${s0}" height="${s0}"></i>`;
    o.style.left = x0 + 'px';
    o.style.top = y0 + 'px';
    o.style.setProperty('--s', s0 + 'px');
    document.body.append(o);
    row?.classList.add('incoming');
    const dur = 640;
    o.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${x1 - x0}px)` }], { duration: dur, easing: 'cubic-bezier(.35,0,.55,1)', fill: 'forwards' });
    o.firstChild.animate([
      { transform: 'translateY(0) scale(1) rotate(0)', offset: 0 },
      { transform: `translateY(${(y1 - y0) * 0.15 - 70}px) scale(${(s0 + s1) / 2 / s0}) rotate(-14deg)`, offset: 0.35 },
      { transform: `translateY(${(y1 - y0) * 0.92}px) scale(${(s1 / s0) * 1.1}) rotate(0)`, opacity: 1, offset: 0.86 },
      { transform: `translateY(${y1 - y0}px) scale(${s1 / s0}) rotate(0)`, opacity: 0, offset: 1 },
    ], { duration: dur, easing: 'cubic-bezier(.45,0,.4,1)', fill: 'forwards' }).finished.then(() => {
      o.remove();
      if (row) { row.classList.remove('incoming'); row.classList.add('land'); }
      sparkBurst({ left: x1 - 10, top: y1 - 10, width: 20, height: 20 }, 8);
      bump($('#rf-count'));
      bump($('#rf-thumbs'));
    }, () => { o.remove(); row?.classList.remove('incoming'); });
    return true;
  }
  // การ์ดเอียงตามเมาส์ + แสงสะท้อน (เฉพาะเมาส์/ทัชแพด)
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const list = $('#rf-list');
    let tilt = null, tf = 0;
    const reset = (c) => { if (c) { c.classList.remove('tilting'); c.style.removeProperty('--rx'); c.style.removeProperty('--ry'); } };
    list.addEventListener('pointermove', (e) => {
      if (!motionOK()) return;
      const card = e.target.closest('.pick');
      if (tilt !== card) { reset(tilt); tilt = card; }
      if (!card) return;
      cancelAnimationFrame(tf);
      tf = requestAnimationFrame(() => {
        const r = card.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        card.classList.add('tilting');
        card.style.setProperty('--rx', ((0.5 - py) * 7).toFixed(2) + 'deg');
        card.style.setProperty('--ry', ((px - 0.5) * 9).toFixed(2) + 'deg');
        card.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
        card.style.setProperty('--my', (py * 100).toFixed(1) + '%');
      });
    });
    list.addEventListener('pointerleave', () => { cancelAnimationFrame(tf); reset(tilt); tilt = null; });
  }
  $('#rf-list').addEventListener('click', (e) => {
    const ss = e.target.closest('[data-show-set]');
    if (ss) { show = ss.dataset.showSet; drawList(); return; }
    if (e.target.closest('[data-clear-q]')) { $('#rf-q').value = ''; drawList(); $('#rf-q').focus(); return; }
    const inc = e.target.closest('[data-inc]');
    const dec = e.target.closest('[data-dec]');
    if (inc) {
      const it = itemById(inc.dataset.inc);
      const first = inc.classList.contains('add-btn');
      const btn = first ? inc.getBoundingClientRect() : null;
      const rect = first ? ($('.pick-art img', inc.closest('.pick')) || inc).getBoundingClientRect() : null;
      const add = () => { if (btn) sparkBurst(btn, 12); setQty(inc.dataset.inc, (state.picks[inc.dataset.inc] || 0) + 1, rect); };
      if (it && it.available_qty <= 0 && !state.picks[it.id]) askOutOfStock(it, add); else add();
    }
    if (dec) setQty(dec.dataset.dec, (state.picks[dec.dataset.dec] || 0) - 1);
  });
  $('#rf-list').addEventListener('change', (e) => {
    const inp = e.target.closest('[data-qty]');
    if (inp) setQty(inp.dataset.qty, inp.value);
  });
  // พิมพ์ค้นหาเร็ว ๆ วาดรายการใหม่ครั้งเดียวต่อเฟรม (ไม่วาด 301 แถวทุกตัวอักษร)
  let qFrame = 0;
  $('#rf-kinds').addEventListener('click', (e) => { const b = e.target.closest('[data-kind]'); if (b) { kind = b.dataset.kind; drawList(); } });
  $('#rf-freq').addEventListener('click', (e) => {
    const b = e.target.closest('[data-inc]');
    if (!b) return;
    const it = itemById(b.dataset.inc);
    const add = () => setQty(b.dataset.inc, (state.picks[b.dataset.inc] || 0) + 1);
    if (it && it.available_qty <= 0 && !state.picks[it.id]) askOutOfStock(it, add); else add();
  });
  form.department.addEventListener('change', drawFreq);
  $('#rf-q').addEventListener('input', () => { cancelAnimationFrame(qFrame); qFrame = requestAnimationFrame(drawList); });
  $$('#rf-show button').forEach((b) => b.addEventListener('click', () => { show = b.dataset.show; drawList(); }));
  // กดตัวอักษร → เลื่อนไปที่กลุ่มนั้น (เผื่อความสูงแถบเมนูและแถบค้นหาที่ติดอยู่ด้านบน)
  $('#rf-az').addEventListener('click', (e) => {
    const b = e.target.closest('[data-jump]');
    const g = b && $(`[data-group="${b.dataset.jump}"]`);
    if (!g) return;
    const offset = $('#nav-bar').offsetHeight + $('.pick-tools').offsetHeight + 8;
    scrollToSettled(g, offset);
    const L = $('.pick-letter', g);
    if (L && motionOK()) { L.classList.remove('hit'); void L.offsetWidth; L.classList.add('hit'); }
  });
  $('#rf-slip').addEventListener('click', (e) => {
    const inc = e.target.closest('[data-inc]');
    const dec = e.target.closest('[data-dec]');
    if (inc) setQty(inc.dataset.inc, (state.picks[inc.dataset.inc] || 0) + 1);
    if (dec) setQty(dec.dataset.dec, (state.picks[dec.dataset.dec] || 0) - 1);
  });

  form.addEventListener('submit', safe(async (e) => {
    e.preventDefault();
    const data = formData(form);
    data.first_name = checkThai(form, 'first_name', 'ชื่อจริง');
    data.last_name = checkThai(form, 'last_name', 'นามสกุล');
    data.borrower_name = `${data.first_name} ${data.last_name}`;
    if (!data.department) { flag(form.department); throw new Error('กรุณาเลือกแผนก'); }
    data.head_name = deptHead(data.department);
    delete data.date;
    if (form.date) {
      const d = dateValue(form.date, 'วันที่เบิก');
      if (!d) { flag(form.date); throw new Error('กรุณาใส่วันที่เบิก'); }
      if (d > today()) { flag(form.date); throw new Error('วันที่เบิกต้องไม่เกินวันนี้'); }
      if (d < today()) data.date = d;
    }
    const items = Object.entries(state.picks).map(([item_id, qty]) => ({ item_id: Number(item_id), qty }));
    if (!items.length) throw new Error('กรุณาเลือกพัสดุอย่างน้อย 1 รายการ');
    primeSound();
    // ป๊อปอัปสรุปรายการและยอดเงินก่อนบันทึกจริง
    confirmWithdraw(data, items, () => submit(data, items));
  }));
  async function submit(data, items) {
    const btn = $('#rf-submit');
    btn.disabled = true;
    btn.classList.add('busy');
    try {
      let id;
      try {
        // type: 'withdraw' ให้ Apps Script เวอร์ชันเก่า (ก่อนตัดระบบยืม) ยังรับใบเบิกได้จนกว่าจะอัปเดต
        id = await store.act('createRequest', { ...data, type: 'withdraw', items }, { done: false });
      } catch (err) {
        // Apps Script เวอร์ชันเก่ายังไม่ให้เบิกของที่หมด (ยอดติดลบ)
        if (/คงเหลือไม่พอ/.test(err.message)) {
          throw new Error(err.message + ' — ระบบใน Google Sheet ยังเป็นเวอร์ชันเก่า ให้เจ้าหน้าที่พัสดุอัปเดต Apps Script (Deploy → New version) แล้วจะเบิกของที่หมดได้');
        }
        throw err;
      }
      lsSet('last-first', data.first_name);
      lsSet('last-last', data.last_name);
      lsSet('last-dept', data.department);
      // หน้าเช็คตั๋ว: จำใบนี้ไว้ในเครื่อง (เจ้าหน้าที่ที่เบิกแทนผู้อื่นไม่ต้องจำ)
      const sent = state.db.requests.find((x) => x.id === id);
      if (sent && !isAdmin()) rememberMine({ request_no: sent.request_no, token: sent.token || '' });
      try {
        const all = JSON.parse(lsGet('freq') || '{}');
        const f = all[data.department] || (all[data.department] = {});
        items.forEach((l) => { f[l.item_id] = (f[l.item_id] || 0) + 1; });
        lsSet('freq', JSON.stringify(all));
      } catch { /* เก็บไม่ได้ก็ไม่เป็นไร */ }
      state.picks = {};
      setSheet(false);
      lastSnapshot = JSON.stringify(state.db);
      form.note.value = '';
      showNote(false);
      if (form.date) { form.date.value = thDate(today()); drawBack(); }
      $('#rf-q').value = '';
      drawList();
      showSuccess(id);
    } finally {
      btn.disabled = false;
      btn.classList.remove('busy');
    }
  }

  // ตัดรายการที่ถูกลบ/ปิดใช้งานออกจากที่เลือกไว้
  for (const id of Object.keys(state.picks)) if (!itemById(id)?.active) delete state.picks[id];
  if (q0) $('#rf-q').value = q0;
  drawList();
  if (q0 || kind) requestAnimationFrame(() => $('.pick-col')?.scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'start' }));
}

// รายการพัสดุในใบเบิก บรรทัดละ 1 รายการ ลงท้ายด้วยจำนวน (ยาวเกิน max แสดง "และอีก n รายการ")
function itemLines(lines, max = 5) {
  const shown = lines.slice(0, max);
  return `<ul class="item-lines">${shown.map((l) => `<li><span>${esc(l.name)}</span><b>×${fmtNum(l.qty)} ${esc(l.unit)}${l.pcs ? ` <small class="pcs">(${esc(l.pcs)})</small>` : ''}</b></li>`).join('')}${lines.length > max ? `<li class="more">และอีก ${fmtNum(lines.length - max)} รายการ</li>` : ''}</ul>`;
}

// ป๊อปอัปยืนยันการเบิก: ผู้เบิก แผนก รายการพัสดุ จำนวน ราคา และยอดรวม
function confirmWithdraw(data, items, onOk) {
  const lines = items.map(({ item_id, qty }) => {
    const i = itemById(item_id);
    const short = BorrowCore.shortOf(i.available_qty, qty);
    return { name: i.name, code: i.code, unit: i.unit, qty, price: i.price || 0, short, value: round2(qty * (i.price || 0)), neg: qty > i.available_qty, pcs: pcsText(i, qty), art: itemArt(i) };
  });
  const total = round2(lines.reduce((s, l) => s + l.value, 0));
  const qty = lines.reduce((s, l) => s + l.qty, 0);
  const ch = data.first_name.replace(/^[เแโใไ]/, '').charAt(0);
  const when = data.date ? thDate(data.date) : new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
  // ป๊อปอัปยืนยันแบบใบเสร็จ: บัตรผู้รับ · รายการพร้อมภาพพัสดุ · รอยปรุ · ยอดรวมนับขึ้น
  confirmBox({
    title: 'ยืนยันการเบิกพัสดุ?',
    tone: 'primary',
    icon: '<img src="img/clipboard.webp" alt="" width="96" height="96">',
    cls: 'wd-confirm wdc',
    cancel: 'กลับไปแก้ไข',
    ok: 'ยืนยันเบิก',
    html: `<p class="wdc-sub">ตรวจรายการอีกครั้งก่อนส่ง · ${esc(when)}</p>
      <div class="wdc-ticket">
        <div class="wdc-who"><span class="who-av" style="--dc:${deptColor(data.department)}">${esc(ch)}</span>
          <span class="who-tx"><small>ผู้รับพัสดุ</small><b>${esc(data.borrower_name.trim())}</b><span>${esc(deptFull(data.department))}</span></span></div>
        ${data.head_name ? `<p class="wdc-head">ผู้เบิกในใบเบิก (หัวหน้าแผนก) <b>${esc(data.head_name)}</b></p>` : ''}
        ${data.date ? `<p class="hint warn-t">${ICON.clock} ลงใบเบิกย้อนหลัง วันที่ <b>${thDate(data.date)}</b> · นับในรายงานของวันที่นี้</p>` : ''}
        <ul class="wdc-lines">${lines.map((l, k) => `<li style="--i:${k}">
          <span class="slip-art" aria-hidden="true"><img src="${l.art}" alt="" width="36" height="36"></span>
          <span class="wdc-n"><b>${esc(l.name)}</b><small>${esc(l.code)}${l.price ? ` · ${fmtMoney(l.price)} บาท / ${esc(l.unit)}` : ''}${l.neg ? ` · ${shortNote(l.short, l.unit)}` : ''}</small>${l.pcs ? `<small class="pcs-tag">= ${esc(l.pcs)}</small>` : ''}</span>
          <span class="wdc-q"><b>×${fmtNum(l.qty)}</b><small>${esc(l.unit)}</small></span>
          ${total ? `<span class="wdc-v">${l.price ? fmtMoney(l.value) : '-'}</span>` : ''}</li>`).join('')}</ul>
        <div class="slip-tear" aria-hidden="true"><i></i></div>
        <div class="wdc-total"><span><b class="wdc-cnt">${fmtNum(lines.length)}</b> รายการ · ${fmtNum(qty)} หน่วย</span>${total ? `<span class="wdc-money">ราคารวม <b id="wdc-money">${fmtMoney(motionOK() ? 0 : total)}</b> บาท</span>` : ''}</div>
        ${data.note ? `<p class="wdc-note">หมายเหตุ: ${esc(data.note)}</p>` : ''}
      </div>
      ${lines.some((l) => l.neg) && (CONTACT_PHONE || CONTACT_LINE) ? `<div class="out-notice compact"><div class="out-notice-txt"><b>มีรายการที่ของไม่พอ / หมด</b><span>กรุณาติดต่อสอบถามเจ้าหน้าที่พัสดุก่อนเบิก</span></div>${contactButtons()}</div>` : ''}`,
    onOk,
  });
  const d = $('dialog.wdc');
  $('[data-c="ok"]', d)?.classList.add('go');
  if (total && motionOK()) setTimeout(() => rollNum($('#wdc-money', d), 0, total, fmtMoney, undefined, 800), 380);
}

// ===================== Google Sheet (เจ้าหน้าที่) =====================
// ลิงก์ไปชีตที่เว็บเชื่อมอยู่: Apps Script ส่ง URL มาให้เฉพาะคำขอที่มี PIN (หรือใส่ SHEET_URL ใน config.js เอง)
const SHEET_TABS = [
  ['รายการเบิก', 'ทุกรายการที่ถูกเบิก 1 แถวต่อพัสดุ: วันที่เวลา เลขที่ ผู้เบิก แผนก ชื่อพัสดุ จำนวน (ล่าสุดอยู่บน)', 'view'],
  ['อุปกรณ์', 'รายชื่อพัสดุและยอดคงเหลือ แก้คอลัมน์ available_qty (คงเหลือ) ชื่อ หน่วย ที่เก็บ ได้ · เพิ่มพัสดุใหม่: พิมพ์แถวใหม่ท้ายตาราง ใส่ code, name, unit, available_qty (เว้น id ว่างไว้ ระบบตั้งให้)', 'edit'],
  ['หน่วยงาน', 'รายชื่อแผนกที่ให้เลือกในฟอร์ม เพิ่ม/แก้ได้', 'edit'],
  ['หมวดหมู่', 'หมวดหมู่ของพัสดุ', 'edit'],
  ['ประวัติสต็อก', 'ทุกการเคลื่อนไหวของสต็อก ใช้ตรวจสอบย้อนหลัง', 'keep'],
  ['ประวัติการเบิก', 'ใบเบิกทั้งหมด 1 แถวต่อใบ ล่าสุดอยู่บน: เลขที่ วันที่เวลา ผู้เบิก แผนก รายการพัสดุ จำนวนรวม · คอลัมน์หัวสีเทาท้ายตารางเป็นข้อมูลระบบ', 'keep'],
  ['รายการในคำขอ', 'ข้อมูลระบบ: พัสดุแต่ละชิ้นในใบเบิก', 'keep'],
];
function renderSheet(page) {
  const sh = state.sheet || (CONFIG.SHEET_URL ? { url: CONFIG.SHEET_URL, name: '' } : null);
  const url = sh && /^https:\/\/docs\.google\.com\//.test(sh.url) ? sh.url : '';
  const tag = { view: '<span class="pill">ดูอย่างเดียว</span>', edit: '<span class="pill in">แก้ได้</span>', keep: '<span class="pill low">ไม่ควรแก้</span>' };
  page.insertAdjacentHTML('beforeend', `
    <div class="page-head"><h1>Google Sheet</h1><p class="lead">ข้อมูลพัสดุ สต็อก และใบเบิกทั้งหมดของเว็บนี้บันทึกอยู่ในชีตนี้</p></div>
    <section class="card sheet-card">
      <span class="sheet-ic" aria-hidden="true">${ICON.sheet}</span>
      <div class="sheet-main">
        ${url ? `<h2>${esc(sh.name || 'Google Sheet ที่เชื่อมอยู่')}</h2>
          <p class="sheet-url">${esc(url)}</p>
          <div class="sheet-actions">
            <a class="btn primary lg" href="${esc(url)}" target="_blank" rel="noopener noreferrer">เปิด Google Sheet ${ICON.ext}</a>
            <button type="button" class="btn lg" id="sheet-copy">คัดลอกลิงก์</button>
          </div>
          <p class="muted small">เปิดได้เฉพาะบัญชี Google ที่ได้รับสิทธิ์ในชีตนี้ (ตั้งค่าที่ปุ่ม แชร์ ใน Google Sheet)</p>`
        : DEMO ? `<h2>ยังไม่ได้เชื่อม Google Sheet</h2>
          <p class="muted">ตอนนี้เป็นโหมดทดลอง ข้อมูลเก็บในเบราว์เซอร์เครื่องนี้เท่านั้น ทำตามคู่มือใน README หัวข้อ "เชื่อม Google Sheets" เพื่อใช้ข้อมูลร่วมกันทุกเครื่อง</p>`
        : `<h2>ยังไม่พบลิงก์ของชีต</h2>
          <p class="muted">อัปเดตโค้ด Apps Script เป็นไฟล์ AllInOne.gs ล่าสุด แล้ว Deploy → Manage deployments → New version
            ลิงก์จะแสดงที่นี่อัตโนมัติ (หรือใส่ SHEET_URL ใน config.js)</p>`}
      </div>
    </section>
    ${lineCard()}
    ${speedCard()}
    <section class="card">
      <div class="card-head"><h3>แท็บในชีต</h3></div>
      <ul class="rows sheet-tabs">${SHEET_TABS.map(([n, d, k]) => `<li><div class="sheet-tab"><b>${esc(n)}</b>${tag[k]}</div><p>${esc(d)}</p></li>`).join('')}</ul>
      <p class="muted small sheet-note">คอลัมน์ที่หัวเป็นสีฟ้าอ่อน ระบบเขียนให้อัตโนมัติ แก้แล้วจะถูกเขียนทับ ·
        แก้ยอดในชีตโดยตรงจะไม่ถูกบันทึกในประวัติสต็อก (ใช้ปุ่ม รับเข้า / ตรวจนับ บนเว็บถ้าต้องการประวัติครบ)</p>
    </section>`);
  $('#sheet-copy')?.addEventListener('click', safe(async () => {
    await navigator.clipboard.writeText(url);
    toast('คัดลอกลิงก์แล้ว');
  }));
}

// ความเร็วการเชื่อมต่อล่าสุด: เวลาที่ Apps Script ใช้แต่ละขั้น + เวลาเดินทางของข้อมูล (ไว้หาว่าช้าตรงไหน)
function speedCard() {
  if (DEMO) return '';
  const sec = (n) => (n == null ? '-' : (n / 1000).toFixed(1) + ' วิ');
  const row = (label, t) => {
    if (!t) return `<li class="line-row"><span>${label}</span><b class="muted">ยังไม่มีข้อมูล</b></li>`;
    const parts = [t.wait > 50 && 'รอคิว ' + sec(t.wait), 'อ่านชีต ' + sec(t.read), t.run != null && 'คำนวณ ' + sec(t.run), t.write != null && 'เขียนชีต ' + sec(t.write),
      t.line != null && 'LINE ' + sec(t.line), 'เน็ต/Google ' + sec(Math.max(0, t.all - (t.total || 0)))].filter(Boolean);
    return `<li class="line-row"><span>${label}</span><b>${sec(t.all)}</b></li><li class="speed-sub muted small">${parts.join(' · ')}</li>`;
  };
  return `<section class="card line-card">
    <div class="card-head"><h3>ความเร็วการเชื่อมต่อ</h3><span class="muted small">ครั้งล่าสุดในแท็บนี้</span></div>
    <ul class="line-rows">${row('โหลดข้อมูล', timings.load)}${row('บันทึก', timings.save)}</ul>
    <p class="muted small">ถ้าช้า ส่วนใหญ่อยู่ที่ "อ่านชีต / เขียนชีต" (Google Sheets) หรือ "เน็ต/Google" (อินเทอร์เน็ต + เปิดสคริปต์)</p>
  </section>`;
}

// สถานะแจ้งเตือน LINE OA (ตั้งค่าที่ Apps Script · ดู README หัวข้อ "แจ้งเตือนผ่าน LINE OA")
function lineCard() {
  if (DEMO) return '';
  const l = state.line;
  const MODE = { instant: 'แจ้งทันทีทุกใบ', hourly: 'สรุปทุกชั่วโมง', off: 'ปิด' };
  const row = (ok, label, value) => `<li class="line-row"><span class="line-dot ${ok ? 'on' : ''}" aria-hidden="true"></span><span>${label}</span><b>${value}</b></li>`;
  const ready = l && l.configured && l.targets > 0;
  return `<section class="card line-card">
    <div class="card-head"><h3>แจ้งเตือนผ่าน LINE OA</h3><span class="pill ${ready ? 'in' : 'low'}">${ready ? 'ใช้งานอยู่' : 'ยังไม่ได้ตั้งค่า'}</span></div>
    ${l ? `<ul class="line-rows">
        ${row(l.configured, 'Channel access token (LINE_TOKEN)', l.configured ? 'ตั้งแล้ว' : 'ยังไม่ได้ตั้ง')}
        ${row(l.targets > 0, 'ผู้รับที่เชื่อมต่อ (คน/กลุ่ม)', fmtNum(l.targets))}
        ${row(l.mode !== 'off', 'แจ้งเมื่อมีผู้เบิก', MODE[l.mode] || esc(l.mode))}
        ${row(l.daily_on, 'สรุปของใกล้หมดอายุ / ใกล้หมดสต็อก', l.daily_on ? `ทุกวันราว ${l.daily_hour}:00 น.` : 'ยังไม่ได้ตั้งเวลา')}
      </ul>` : '<p class="muted">Apps Script ยังเป็นเวอร์ชันเก่า: วาง AllInOne.gs ล่าสุด แล้ว Deploy → New version ก่อน</p>'}
    <ol class="line-steps">
      <li>สร้าง LINE Official Account แล้วเปิด Messaging API (LINE OA Manager → ตั้งค่า → Messaging API)</li>
      <li>คัดลอก <b>Channel access token</b> จาก LINE Developers ไปใส่ใน Apps Script → ตั้งค่าโปรเจ็กต์ → คุณสมบัติของสคริปต์ ชื่อ <code>LINE_TOKEN</code></li>
      <li>ตั้ง <b>Webhook URL</b> เป็นลิงก์ /exec ของ Apps Script นี้ แล้วเปิด Use webhook</li>
      <li>เพิ่ม LINE OA เป็นเพื่อน หรือเชิญเข้ากลุ่ม LINE ของเจ้าหน้าที่ แล้วพิมพ์ <code>เชื่อมต่อ รหัสPIN</code></li>
      <li>ใน Apps Script เลือกฟังก์ชัน <code>setupLine</code> แล้วกด เรียกใช้ (ตั้งเวลาสรุปทุกเช้า) · ทดสอบด้วย <code>testLine</code></li>
    </ol>
    <p class="small"><b>ค้นหาในแชต LINE</b> (ตอบกลับฟรี): <code>เมนู</code> · <code>เช็ค ถุงมือ</code> · <code>สรุป</code> · <code>ใกล้หมดอายุ</code> ·
      <code>ใกล้หมด</code> · <code>เบิกวันนี้</code> · <code>ยังไม่รับ</code></p>
    <p class="small"><b>เมนูปุ่มใหญ่ด้านล่างแชต (Rich menu)</b>: ใน Apps Script เรียกใช้ <code>setupRichMenu</code> ครั้งเดียว ·
      ข้อความส่งเป็นการ์ดอ่านง่าย (ตั้ง <code>LINE_STYLE</code> = <code>text</code> ถ้าต้องการข้อความล้วน)</p>
    <p class="muted small">LINE OA แบบฟรีส่งได้ราว 300 ข้อความ/เดือน นับ 1 ข้อความต่อผู้รับ 1 คน (ส่งเข้ากลุ่มนับตามจำนวนสมาชิก) ·
      เบิกเยอะ ตั้ง <code>LINE_NOTIFY_REQUESTS</code> = <code>hourly</code> เพื่อสรุปรวมทุกชั่วโมง</p>
  </section>`;
}

// ===================== ตั๋วเบิก + QR code (บันทึกเป็นรูปลงแกลเลอรี่ได้) =====================
// QR เปิดหน้าเช็คตั๋ว: เจ้าหน้าที่ (เข้าสู่ระบบแล้ว) ไปที่ใบเบิกในหน้าประวัติทันที แล้วติ๊กรับของได้ · ผู้เบิกกรอกชื่อจริง + แผนกเพื่อดูตั๋ว
// t = รหัสลับของใบเบิก: เครื่องพิมพ์ใบเบิกที่เคาน์เตอร์ใช้ตรวจตั๋ว · มือถือที่สแกนเปิดลิงก์นี้จำใบเบิกไว้ในหน้าเช็คตั๋ว
const ticketUrl = (r) => `${location.origin}${location.pathname}#/tickets?doc=${encodeURIComponent(r.request_no)}${r.token ? `&t=${encodeURIComponent(r.token)}` : ''}`;
let qrLib = null;
// โหลดตัวสร้าง QR (vendor/qrcode.js, MIT) เมื่อใช้ครั้งแรก
const loadQr = () => qrLib || (qrLib = new Promise((ok, no) => {
  if (window.qrcode) { ok(window.qrcode); return; }
  const sc = document.createElement('script');
  sc.src = 'vendor/qrcode.js';
  sc.onload = () => (window.qrcode ? ok(window.qrcode) : no(new Error('โหลดตัวสร้าง QR ไม่สำเร็จ')));
  sc.onerror = () => { qrLib = null; no(new Error('โหลดตัวสร้าง QR ไม่สำเร็จ')); };
  document.head.append(sc);
}));
async function qrMatrix(text) {
  const lib = await loadQr();
  const q = lib(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  return { n, dark: (y, x) => q.isDark(y, x) };
}
// QR เป็น SVG (คมทุกขนาดจอ) · ช่องดำต่อกันในแถวรวมเป็นเส้นเดียว ไฟล์เล็ก
function qrSvg(m) {
  let d = '';
  for (let y = 0; y < m.n; y++) {
    for (let x = 0; x < m.n; x++) {
      if (!m.dark(y, x)) continue;
      let w = 1;
      while (x + w < m.n && m.dark(y, x + w)) w++;
      d += `M${x} ${y}h${w}v1h-${w}z`;
      x += w - 1;
    }
  }
  return `<svg viewBox="0 0 ${m.n} ${m.n}" shape-rendering="crispEdges" aria-hidden="true"><path d="${d}"/></svg>`;
}
const initialOf = (name) => String(name || '').trim().replace(/^[เแโใไ]/, '').charAt(0);
const loadImg = (src) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });
// วาดตั๋วเป็นรูป PNG กว้าง 1080 px (ขนาดเหมาะกับแกลเลอรี่มือถือ) · art = ใส่ภาพพัสดุ 3 มิติ
async function drawTicket(r, m, art = true) {
  const css = getComputedStyle(document.documentElement);
  const FD = css.getPropertyValue('--font-display').trim() || 'sans-serif';
  const FB = css.getPropertyValue('--font').trim() || 'sans-serif';
  if (document.fonts?.load) {
    await Promise.race([
      Promise.all([`600 60px ${FD}`, `500 30px ${FB}`, `600 30px ${FB}`, `400 30px ${FB}`].map((f) => document.fonts.load(f, 'ใบเบิกพัสดุ WD'))),
      new Promise((ok) => setTimeout(ok, 2500)),
    ]).catch(() => {});
  }
  const lines = r.items;
  const SHOW = lines.length > 7 ? 6 : lines.length;
  const imgs = art ? await Promise.all([loadImg('img/box.webp'), ...lines.slice(0, SHOW).map((l) => loadImg(itemArt(itemById(l.item_id) || { name: l.name })))]) : [];
  const W = 1080, M = 56, X = M, CW = W - M * 2, PAD = 56;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = 3400;
  const g = cv.getContext('2d');
  const bg = g.createLinearGradient(0, 0, W, cv.height);
  bg.addColorStop(0, '#e3eefd');
  bg.addColorStop(0.55, '#eef4fd');
  bg.addColorStop(1, '#e2f5ee');
  const font = (w, px, fam = FB) => { g.font = `${w} ${px}px ${fam}`; };
  const fit = (t, max) => { t = String(t); if (g.measureText(t).width <= max) return t; while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1); return t + '…'; };
  const rr = (x, y, w, h, rad) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, rad) : g.rect(x, y, w, h); };
  // ความสูงของการ์ด: หัว + เลขที่/QR + รอยปรุ + ผู้รับ + รายการ + ยอดรวม + ท้าย
  const ROW = 96;
  const headH = 200, mainH = 960, whoH = r.head_name ? 220 : 180;
  const listH = 56 + SHOW * ROW + (lines.length > SHOW ? 52 : 0);
  const CH = headH + mainH + 40 + whoH + listH + 130 + 90;
  const H = CH + M * 2;
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // แสงนุ่ม ๆ บนพื้น
  [[160, 140, 380, 'rgba(185,211,251,.55)'], [W - 120, H - 220, 420, 'rgba(195,236,223,.6)']].forEach(([cx, cy, rad, c]) => {
    const rg = g.createRadialGradient(cx, cy, 0, cx, cy, rad); rg.addColorStop(0, c); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, W, H);
  });
  // การ์ด
  g.save();
  g.shadowColor = 'rgba(14,34,64,.18)'; g.shadowBlur = 60; g.shadowOffsetY = 24;
  rr(X, M, CW, CH, 48); g.fillStyle = '#fff'; g.fill();
  g.restore();
  g.save();
  rr(X, M, CW, CH, 48); g.clip();
  const hd = g.createLinearGradient(X, M, X + CW, M + headH);
  hd.addColorStop(0, '#4d8ff0'); hd.addColorStop(1, '#1d66dd');
  g.fillStyle = hd; g.fillRect(X, M, CW, headH);
  g.fillStyle = 'rgba(255,255,255,.12)';
  g.beginPath(); g.arc(X + CW - 120, M + 10, 190, 0, Math.PI * 2); g.fill();
  g.restore();
  let y = M;
  g.textBaseline = 'alphabetic';
  g.fillStyle = 'rgba(255,255,255,.86)'; font(500, 30);
  g.fillText(fit(CONFIG.HOSPITAL_NAME || 'ระบบเบิกพัสดุ', CW - PAD * 2 - 200), X + PAD, y + 78);
  g.fillStyle = '#fff'; font(600, 66, FD);
  g.fillText('ใบเบิกพัสดุ', X + PAD, y + 158);
  if (imgs[0]) g.drawImage(imgs[0], X + CW - PAD - 170, y + 16, 170, 170);
  // เลขที่เอกสาร (กลาง) + QR ใหญ่ใต้เลขที่ ให้สแกนติดง่าย
  y += headH;
  const QS = 560, qx = X + (CW - QS) / 2, qy = y + 330;
  g.textAlign = 'center';
  g.fillStyle = '#7a8aa3'; font(500, 28);
  g.fillText('เลขที่เอกสาร', W / 2, y + 84);
  g.fillStyle = '#0b5cc4'; font(600, 100, FD);
  g.fillText(fit(r.request_no, CW - PAD * 2), W / 2, y + 190);
  g.fillStyle = '#4b5b73'; font(400, 30);
  const when = r.edited_at ? `แก้ไข ${fmtDateTime(r.edited_at)}` : fmtDateTime(r.created_at);
  g.fillText(fit(when, CW - PAD * 2), W / 2, y + 242);
  g.fillStyle = '#2a9d6c'; font(600, 28);
  g.fillText('● e-Ticket ใบเบิกอิเล็กทรอนิกส์', W / 2, y + 292);
  rr(qx - 10, qy - 10, QS + 20, QS + 20, 40); g.fillStyle = '#eef4fd'; g.fill();
  rr(qx, qy, QS, QS, 32); g.fillStyle = '#fff'; g.fill();
  const cell = Math.floor((QS - 72) / m.n), q0 = (QS - cell * m.n) / 2; // ขอบขาวรอบ QR ≥ 3 ช่อง ให้สแกนติดง่าย
  g.fillStyle = '#0d2a52';
  for (let a = 0; a < m.n; a++) for (let b = 0; b < m.n; b++) if (m.dark(a, b)) g.fillRect(qx + q0 + b * cell, qy + q0 + a * cell, cell, cell);
  g.fillStyle = '#7a8aa3'; font(500, 28);
  g.fillText('สแกนเพื่อเปิดใบเบิก', W / 2, qy + QS + 56);
  g.textAlign = 'left';
  // รอยปรุ
  y += mainH;
  g.strokeStyle = 'rgba(14,34,64,.18)'; g.lineWidth = 3; g.setLineDash([16, 14]);
  g.beginPath(); g.moveTo(X + 40, y + 20); g.lineTo(X + CW - 40, y + 20); g.stroke(); g.setLineDash([]);
  g.fillStyle = bg;
  [X, X + CW].forEach((cx) => { g.beginPath(); g.arc(cx, y + 20, 26, 0, Math.PI * 2); g.fill(); });
  // ผู้รับพัสดุ
  y += 40;
  const av = 104, ay = y + 24;
  g.fillStyle = deptColor(r.department);
  g.beginPath(); g.arc(X + PAD + av / 2, ay + av / 2, av / 2, 0, Math.PI * 2); g.fill();
  const gl = g.createLinearGradient(0, ay, 0, ay + av);
  gl.addColorStop(0, 'rgba(255,255,255,.3)'); gl.addColorStop(0.6, 'rgba(255,255,255,0)');
  g.fillStyle = gl;
  g.beginPath(); g.arc(X + PAD + av / 2, ay + av / 2, av / 2, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; font(600, 48, FD); g.textAlign = 'center';
  g.fillText(initialOf(r.borrower_name), X + PAD + av / 2, ay + av / 2 + 17);
  g.textAlign = 'left';
  const tx = X + PAD + av + 28, tw = CW - PAD * 2 - av - 28;
  g.fillStyle = '#7a8aa3'; font(500, 26); g.fillText('ผู้รับพัสดุ', tx, ay + 26);
  g.fillStyle = '#0d1b2e'; font(600, 42); g.fillText(fit(r.borrower_name, tw), tx, ay + 74);
  g.fillStyle = '#4b5b73'; font(400, 28); g.fillText(fit(deptFull(r.department), tw), tx, ay + 114);
  if (r.head_name) { g.fillStyle = '#7a8aa3'; font(400, 26); g.fillText(fit(`หัวหน้าแผนก (ผู้เบิกในใบเบิก): ${r.head_name}`, CW - PAD * 2), X + PAD, ay + 168); }
  // รายการ
  y += whoH;
  g.fillStyle = '#7a8aa3'; font(500, 26); g.fillText(`รายการพัสดุ (${fmtNum(lines.length)})`, X + PAD, y + 30);
  y += 56;
  lines.slice(0, SHOW).forEach((l, k) => {
    const ry = y + k * ROW;
    if (k) { g.fillStyle = '#e8eef7'; g.fillRect(X + PAD, ry - 6, CW - PAD * 2, 2); }
    rr(X + PAD, ry + 8, 72, 72, 20); g.fillStyle = '#eef4fd'; g.fill();
    if (imgs[k + 1]) g.drawImage(imgs[k + 1], X + PAD + 8, ry + 16, 56, 56);
    const qt = `×${fmtNum(l.qty)} ${l.unit}`;
    font(600, 30, FD); const qw = g.measureText(qt).width + 36;
    rr(X + CW - PAD - qw, ry + 24, qw, 48, 24); g.fillStyle = '#e4effd'; g.fill();
    g.fillStyle = '#164fae'; g.fillText(qt, X + CW - PAD - qw + 18, ry + 59);
    const nw = CW - PAD * 2 - 96 - qw - 20;
    g.fillStyle = '#0d1b2e'; font(600, 32); g.fillText(fit(l.name, nw), X + PAD + 96, ry + 44);
    g.fillStyle = '#7a8aa3'; font(400, 24); g.fillText(fit(`${l.code}${l.pcs ? ` · = ${l.pcs}` : ''}`, nw), X + PAD + 96, ry + 78);
  });
  y += SHOW * ROW;
  if (lines.length > SHOW) { g.fillStyle = '#4b5b73'; font(500, 28); g.fillText(`และอีก ${fmtNum(lines.length - SHOW)} รายการ (ดูครบในใบเบิก PDF)`, X + PAD, y + 30); y += 52; }
  // ยอดรวม
  rr(X + PAD, y + 16, CW - PAD * 2, 96, 28); g.fillStyle = '#f3f7fd'; g.fill();
  const qty = lines.reduce((t, l) => t + l.qty, 0);
  g.fillStyle = '#4b5b73'; font(500, 30);
  g.fillText(`รวม ${fmtNum(lines.length)} รายการ · ${fmtNum(qty)} หน่วย`, X + PAD + 32, y + 76);
  if (r.total > 0) {
    g.textAlign = 'right';
    g.fillStyle = '#0b5cc4'; font(600, 44, FD);
    g.fillText(`${fmtMoney(r.total)} บาท`, X + CW - PAD - 32, y + 80);
    g.textAlign = 'left';
  }
  y += 130;
  g.fillStyle = '#8a98ad'; font(400, 25); g.textAlign = 'center';
  g.fillText('แสดง QR นี้ให้เจ้าหน้าที่พัสดุตอนรับของ · พิมพ์ใบเบิก PDF เพื่อลงลายมือชื่อ', W / 2, y + 40);
  g.textAlign = 'left';
  // ตัดส่วนที่เกินออก
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  out.getContext('2d').drawImage(cv, 0, 0);
  return out;
}
// รูปตั๋ว PNG · ภาพพัสดุโหลดจากที่อื่นไม่ได้ (canvas ถูกล็อก) → วาดใหม่แบบไม่มีภาพ
async function ticketBlob(r, m) {
  const toBlob = (c) => new Promise((ok, no) => { try { c.toBlob((b) => (b ? ok(b) : no(new Error('สร้างรูปตั๋วไม่สำเร็จ'))), 'image/png'); } catch (e) { no(e); } });
  try { return await toBlob(await drawTicket(r, m, true)); } catch { return toBlob(await drawTicket(r, m, false)); }
}
// บันทึกรูปลงเครื่อง: iPhone/iPad เปิดเมนูแชร์ (เลือก "บันทึกรูปภาพ" → แอปรูปภาพ) · Android/คอม ดาวน์โหลด (แกลเลอรี่เห็นในโฟลเดอร์ Download)
async function saveImage(blob, name) {
  const file = new File([blob], name, { type: 'image/png' });
  if (DEVICE === 'ios' && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
const IC_IMG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Zm0 16H5v-1.6l3.6-3.6 2.6 2.6 4.6-4.6L19 15v4Zm0-6.8-3.2-3.2-4.6 4.6-2.6-2.6L5 14.6V5h14v7.2ZM8.5 10A1.5 1.5 0 1 0 8.5 7a1.5 1.5 0 0 0 0 3Z"/></svg>';

// ตั๋วใบเบิก (หน้าเบิกสำเร็จ + หน้าเช็คตั๋ว): QR · ผู้รับ · ภาพพัสดุ · ปุ่มบันทึกรูปลงแกลเลอรี่ · countUp = ตัวเลขเริ่มที่ 0 แล้วนับขึ้น
function ticketSection(r, { edited = false, countUp = motionOK() } = {}) {
  // ภาพพัสดุในใบเบิกเด้งเข้ามาทีละชิ้น (สูงสุด 6 ชิ้น ที่เหลือรวมเป็น +n)
  const MAXA = 6;
  const arts = r.items.slice(0, r.items.length > MAXA ? MAXA - 1 : MAXA).map((l, k) =>
    `<span class="ok-it" style="--i:${k}" title="${esc(l.name)} ×${fmtNum(l.qty)} ${esc(l.unit)}"><img src="${itemArt(itemById(l.item_id) || { name: l.name })}" alt="" width="56" height="56"><b>×${fmtNum(l.qty)}</b></span>`).join('')
    + (r.items.length > MAXA ? `<span class="ok-it more" style="--i:${MAXA - 1}">+${fmtNum(r.items.length - MAXA + 1)}</span>` : '');
  const qty = r.items.reduce((t, l) => t + l.qty, 0);
  const roll = [...r.request_no].map((c, k) => `<span style="--i:${k}">${esc(c)}</span>`).join('');
  return `<section class="tk" aria-label="ตั๋วใบเบิก ${esc(r.request_no)}">
    <div class="tk-top">
      <span class="tk-org">${esc(CONFIG.HOSPITAL_NAME || 'ระบบเบิกพัสดุ')}</span>
      <b class="tk-title">ใบเบิกพัสดุ</b>
      <img class="tk-art" src="img/box.webp" alt="" width="84" height="84">
    </div>
    <div class="tk-main">
      <p class="doc-no"><span class="doc-label">เลขที่เอกสาร</span><b class="doc-id"><span class="sr-only">${esc(r.request_no)}</span><span class="doc-roll" aria-hidden="true">${roll}</span></b><span>${edited ? 'แก้ไข ' + esc(fmtDateTime(r.edited_at)) : esc(fmtDateTime(r.created_at))}</span><em class="tk-e">e-Ticket</em></p>
      <figure class="tk-qr"><span class="tk-qr-box" id="tk-qr" role="img" aria-label="QR code เปิดใบเบิก ${esc(r.request_no)}"><span class="spinner"></span></span><figcaption>สแกนเปิดใบเบิก</figcaption></figure>
    </div>
    <div class="slip-tear" aria-hidden="true"><i></i></div>
    <div class="wdc-who tk-who"><span class="who-av" style="--dc:${deptColor(r.department)}">${esc(initialOf(r.borrower_name))}</span>
      <span class="who-tx"><small>ผู้รับพัสดุ</small><b>${esc(r.borrower_name)}</b><span>${esc(deptFull(r.department))}</span></span></div>
    <div class="ok-items" aria-label="พัสดุในใบเบิก">${arts}</div>
    <p class="ok-sum"><span>${fmtNum(r.items.length)} รายการ · รวม <b id="ok-qty">${countUp ? 0 : fmtNum(qty)}</b> หน่วย</span>${r.total > 0 ? `<span>ราคารวม <b id="ok-money">${fmtMoney(countUp ? 0 : r.total)}</b> บาท</span>` : ''}</p>
    <p class="tk-foot">แสดง QR นี้ให้เจ้าหน้าที่พัสดุตอนรับของ</p>
  </section>
  <button type="button" class="btn lg tk-save" id="tk-save" disabled>${IC_IMG}<span>บันทึกตั๋วลงแกลเลอรี่</span></button>`;
}
// สร้าง QR แล้วเตรียมรูป PNG ไว้ก่อน (กดบันทึกต้องเปิดเมนูแชร์ได้ทันทีจากการแตะ)
function wireTicket(body, r) {
  let tkBlob = null;
  const tkName = `${r.request_no}-ticket.png`;
  const tkBtn = $('#tk-save', body);
  qrMatrix(ticketUrl(r)).then((m) => {
    const box = $('#tk-qr', body);
    if (box) { box.innerHTML = qrSvg(m); box.classList.add('ready'); }
    return ticketBlob(r, m);
  }).then((b) => { tkBlob = b; tkBtn.disabled = false; }).catch((e) => {
    $('#tk-qr', body)?.replaceChildren(document.createTextNode('สร้าง QR ไม่สำเร็จ'));
    tkBtn.querySelector('span').textContent = 'บันทึกตั๋วไม่ได้';
    console.warn(e);
  });
  tkBtn.addEventListener('click', safe(async () => {
    if (!tkBlob) return;
    if (await saveImage(tkBlob, tkName)) {
      tkBtn.classList.add('done');
      tkBtn.innerHTML = `${TOAST_IC.ok}<span>${DEVICE === 'ios' ? 'บันทึกแล้ว · ดูได้ในแอปรูปภาพ' : 'บันทึกแล้ว · อยู่ในโฟลเดอร์ดาวน์โหลด'}</span>`;
      bump(tkBtn);
      if (motionOK()) navigator.vibrate?.(14);
    }
  }));
}

// ===================== เช็คตั๋ว (ผู้ใช้ทั่วไป): กรอกชื่อจริง + แผนก แล้วเปิดตั๋ว QR ของใบเบิกย้อนหลัง =====================
function renderTickets(page) {
  const doc = (hashParams().get('doc') || '').trim();
  // เจ้าหน้าที่สแกน QR → เปิดใบเบิกในหน้าประวัติทันที (ติ๊กรับของได้)
  if (doc && isAdmin()) { location.replace(`#/requests?doc=${encodeURIComponent(doc)}`); return; }
  // ผู้เบิกสแกน QR ของตั๋วด้วยมือถือ: เครื่องนี้จำใบนั้นไว้ (ดูสถานะการจัดของได้ในหน้านี้)
  const tok = (hashParams().get('t') || '').trim().toLowerCase();
  if (doc && /^[a-z0-9]{6,40}$/.test(tok)) rememberMine({ request_no: doc.toUpperCase(), token: tok });
  const first = lsGet('last-first') || splitName(lsGet('last-name'))[0];
  page.insertAdjacentHTML('beforeend', `
    <div class="page-head"><h1>เช็คตั๋ว</h1><p class="lead">สถานะการจัดของ และตั๋ว QR ของใบเบิกย้อนหลัง ${BorrowCore.TICKET_DAYS} วัน</p></div>
    ${mineBlock()}
    <section class="card tq">
      <span class="tq-aura" aria-hidden="true"><i></i><i></i></span>
      <img class="tq-art" src="img/clipboard.webp" alt="" width="120" height="120">
      <form class="fields tq-form" id="tq-form" novalidate>
        ${doc ? `<p class="tq-doc full">${ICON.doc}<span>สแกนตั๋วเลขที่ <b>${esc(doc)}</b> · กรอกชื่อจริงและแผนกของผู้เบิกเพื่อเปิดตั๋ว</span></p>` : ''}
        <label class="field">ชื่อจริง <span class="req">*</span>
          <input name="first_name" required autocomplete="given-name" lang="th" data-thai placeholder="เช่น สมชาย" value="${esc(first)}"></label>
        <label class="field">แผนก <span class="req">*</span>
          <select name="department" required>${deptOptions(lsGet('last-dept'))}</select></label>
        <p class="who-hint full"><span aria-hidden="true">ก</span>ชื่อจริงภาษาไทยตามที่กรอกตอนเบิก · <b>ไม่ต้องใส่นามสกุล</b></p>
        <button class="btn primary lg full tq-go" type="submit" id="tq-go">${ICON.search}<span>ค้นหาตั๋ว</span></button>
      </form>
    </section>
    <section class="tq-out" id="tq-out" aria-live="polite"></section>`);
  wireMine();
  const form = $('#tq-form');
  const out = $('#tq-out');
  const go = $('#tq-go');
  let views = [];
  const flag = (el, on) => el.closest('.field').classList.toggle('invalid', on);
  form.addEventListener('input', (e) => e.target.closest('.field')?.classList.remove('invalid'));
  form.addEventListener('change', (e) => e.target.closest('.field')?.classList.remove('invalid'));
  const search = safe(async (auto) => {
    const f = form.first_name, d = form.department;
    const name = f.value.trim().replace(/\s+/g, ' ');
    const problem = thaiProblem(name);
    flag(f, !name || !!problem);
    flag(d, !d.value);
    if (!name || problem || !d.value) {
      if (!auto) { (!name || problem ? f : d).focus(); toast(problem || (!name ? 'กรุณากรอกชื่อจริง' : 'กรุณาเลือกแผนก'), true); }
      return;
    }
    go.disabled = true;
    go.classList.add('busy');
    out.innerHTML = `<div class="tq-wait"><span class="spinner"></span> กำลังค้นหาตั๋ว…</div>`;
    try {
      const res = await store.tickets({ first_name: name, department: d.value });
      lsSet('last-first', name.split(' ')[0]);
      lsSet('last-dept', d.value);
      views = res.requests.map((r) => requestView(r, res.request_items.filter((l) => l.request_id === r.id)));
      drawList(name, d.value);
      const hit = doc && views.find((v) => v.request_no === doc);
      if (hit) setTimeout(() => showTicket(hit), motionOK() ? 380 : 0);
    } catch (e) {
      out.innerHTML = `<div class="empty enter"><span class="empty-ic">${ICON.warn}</span><p class="empty-t">ค้นหาไม่สำเร็จ</p><p class="empty-h">${esc(e.message)}</p></div>`;
      e.shown = true;
    } finally {
      go.disabled = false;
      go.classList.remove('busy');
    }
  });
  function drawList(name, dept) {
    if (!views.length) {
      out.innerHTML = `<div class="empty enter tq-none">
        <img src="img/box.webp" alt="" width="96" height="96">
        <p class="empty-t">ไม่พบตั๋วของ ${esc(name)} · ${esc(dept)}</p>
        <p class="empty-h">ตรวจชื่อจริงและแผนกให้ตรงกับตอนเบิก · ค้นได้ย้อนหลัง ${BorrowCore.TICKET_DAYS} วัน</p>
        <div class="empty-act"><a class="btn primary" href="#/request">เริ่มเบิกพัสดุ</a></div></div>`;
      return;
    }
    const missing = doc && !views.some((v) => v.request_no === doc);
    out.innerHTML = `
      <p class="tq-sum"><b>พบ ${fmtNum(views.length)} ตั๋ว</b> ของ ${esc(name)} · ${esc(deptFull(dept))}</p>
      ${missing ? `<p class="tq-miss">${ICON.warn}<span>ไม่พบเลขที่ ${esc(doc)} ในชื่อและแผนกนี้</span></p>` : ''}
      <ul class="tq-list">${views.map((v, k) => {
        const art = v.items[0] ? itemArt(itemById(v.items[0].item_id) || { name: v.items[0].name }) : 'img/box.webp';
        return `<li style="--i:${Math.min(k, 8)}"><button type="button" class="tq-row${v.request_no === doc ? ' hit' : ''}" data-id="${v.id}">
          <span class="tq-ic"><img src="${art}" alt="" width="44" height="44">${v.items.length > 1 ? `<i>+${fmtNum(v.items.length - 1)}</i>` : ''}</span>
          <span class="tq-tx"><b>${esc(v.request_no)}</b><span>${esc(fmtDateTime(v.created_at))} · ${fmtNum(v.items.length)} รายการ${v.total > 0 ? ` · ${fmtMoney(v.total)} บาท` : ''}</span></span>
          <span class="pill ${v.received_at ? 'in' : v.stage === 'ready' ? 'in ready' : 'wait'}">${esc(v.received_at ? 'รับของแล้ว' : v.stage_label || 'รอรับของ')}</span>
          <span class="tq-go-ic" aria-hidden="true">${ICON.chev}</span></button></li>`;
      }).join('')}</ul>`;
  }
  out.addEventListener('click', (e) => {
    const b = e.target.closest('.tq-row');
    if (b) showTicket(views.find((v) => v.id === Number(b.dataset.id)));
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); search(false); });
  // เคยกรอกไว้ในเครื่องนี้ / สแกน QR มา: ค้นให้ทันที
  if (form.first_name.value.trim() && form.department.value) search(true);
  else (form.first_name.value.trim() ? form.department : form.first_name).focus({ preventScroll: true });
}
// เปิดตั๋วจากหน้าเช็คตั๋ว: QR · บันทึกรูปลงแกลเลอรี่ · ดาวน์โหลดใบเบิก PDF
function showTicket(r) {
  if (!r) return;
  const qty = r.items.reduce((t, l) => t + l.qty, 0);
  const body = openModal('', `
    <div class="success fx tq-view">
      <h2>ตั๋วใบเบิกพัสดุ</h2>
      <p class="tq-state ${r.received_at || r.stage === 'ready' ? 'in' : ''}">${r.received_at ? `${TOAST_IC.ok}รับของแล้ว · ${esc(fmtDateTime(r.received_at))}` : `${ICON.clock}${esc(r.stage_label && r.stage !== 'sent' ? r.stage_label : 'รอรับของ')} · แสดง QR นี้ให้เจ้าหน้าที่พัสดุ`}</p>
      ${ticketSection(r, { edited: !!r.edited_at })}
      <button type="button" class="btn primary lg tq-pdf" id="tq-pdf" disabled><span class="file-icon">PDF</span><span>${PdfDoc.isIOS ? 'บันทึกใบเบิก PDF' : 'ดาวน์โหลดใบเบิก PDF'}</span></button>
    </div>`);
  wireTicket(body, r);
  if (motionOK()) {
    setTimeout(() => {
      rollNum($('#ok-qty', body), 0, qty, (v) => fmtNum(Math.round(v)), undefined, 800);
      if (r.total > 0) rollNum($('#ok-money', body), 0, r.total, fmtMoney, undefined, 1000);
    }, 450);
  }
  let blob = null;
  const btn = $('#tq-pdf', body);
  const fileName = PdfDoc.fileName(r);
  PdfDoc.build(r, CONFIG.HOSPITAL_NAME, CONFIG.STAFF_NAME).then((b) => { blob = b; btn.disabled = false; })
    .catch((e) => { btn.lastElementChild.textContent = 'สร้าง PDF ไม่สำเร็จ'; console.warn(e); });
  btn.addEventListener('click', safe(async () => {
    if (blob && await PdfDoc.save(blob, fileName)) { closeModal(); savedPopup(fileName); }
  }));
}

// ===================== Success + PDF =====================
// สร้าง PDF รอไว้ก่อน กดบันทึกแล้วถามว่าต้องการคำแนะนำไหม → (ภาพสาธิต) → บันทึก → ป๊อปอัปกลางจอเมื่อบันทึกแล้ว
function showSuccess(id, { edited = false, merged = false } = {}) {
  if (merged) edited = true;
  const r = requestView(state.db.requests.find((x) => x.id === id));
  // ใบที่ผู้เบิกเพิ่งส่งจากเครื่องนี้: มีตั๋ว QR และดูสถานะได้
  const mine = !edited && r.token ? mineList().find((m) => m.request_no === r.request_no && m.token === r.token) : null;
  // มีเครื่องพิมพ์ใบเบิกที่ห้องพัสดุแล้ว (CONFIG.PRINT_STATION): ผู้เบิกไม่ต้องบันทึก PDF ใช้ตั๋ว QR แทน
  const station = !!(CONFIG.PRINT_STATION && mine);
  const qty = r.items.reduce((t, l) => t + l.qty, 0);
  const body = openModal('', `
    <div class="success fx">
      <button type="button" class="done" id="ok-burst" aria-label="ฉลองอีกครั้ง"><span class="ok-rays" aria-hidden="true"></span><svg class="check-anim" viewBox="0 0 76 76" aria-hidden="true"><circle cx="38" cy="38" r="34"/><path d="M23 39.5 33.5 50 54 28"/></svg></button>
      <h2>${merged ? 'รวมใบเบิกเรียบร้อย' : edited ? 'แก้ไขใบเบิกเรียบร้อย' : 'เบิกพัสดุเรียบร้อย'}</h2>
      ${ticketSection(r, { edited })}
      <div class="permission">
        <span class="file-icon">PDF</span>
        <div>
          <p id="pdf-q">${edited ? 'กำลังจัดทำใบเบิกฉบับแก้ไข...' : 'กำลังจัดทำใบเบิกพัสดุ...'}</p>
          <p class="muted" id="pdf-sub"><span class="spinner" style="width:12px;height:12px"></span> กรุณารอสักครู่</p>
        </div>
      </div>
      <div class="actions">
        <button class="btn lg" id="pdf-skip">ไม่ใช่ตอนนี้</button>
        ${canPrintDirect ? `<button class="btn lg" id="pdf-print">พิมพ์</button>` : ''}
        <button class="btn${station ? '' : ' primary'} lg" id="pdf-save" disabled>${PdfDoc.isIOS ? 'บันทึก PDF' : 'ดาวน์โหลด PDF'}</button>
      </div>
      ${station ? `<p class="station-note">${ICON.doc}<span><b>ไม่ต้องบันทึกหรือพิมพ์ PDF</b>มารับของแล้วยื่นตั๋ว QR ให้เครื่องสแกนที่เคาน์เตอร์ ใบเบิกจะพิมพ์ที่ห้องพัสดุ</span></p>` : `<button type="button" class="save-alert" id="save-demo">
        <span class="save-alert-ic" aria-hidden="true">${ICON.bell}</span>
        <span class="save-alert-txt"><b>สำคัญ! อย่าลืมบันทึกใบเบิก</b><span>ดูภาพสาธิตวิธีบันทึกและพิมพ์ (iPhone · Android · คอม)</span></span>
        <span class="save-alert-go">ดูวิธี ›</span>
      </button>
      <a class="help-link" href="#/help?s=save" data-close-help>${ICON.book} อ่านวิธีบันทึกและพิมพ์แบบละเอียด</a>`}
      ${mine ? `<a class="help-link" href="#/tickets" data-go-mine>${ICON.clock} ดูสถานะใบเบิก (จัดของเสร็จหรือยัง)</a>` : ''}
    </div>`);
  // ฉลอง: พลุกระดาษจากเครื่องหมายถูกและสองมุมล่าง + สั่นเบา ๆ · ตัวเลขนับขึ้น · แตะเครื่องหมายถูกเพื่อฉลองอีกครั้ง
  const party = (big) => {
    const c = $('#ok-burst', body)?.getBoundingClientRect();
    if (!c) return;
    const x = c.left + c.width / 2, y = c.top + c.height / 2, H = innerHeight, W = innerWidth;
    confetti(big ? [
      { x, y, n: 70, angle: -90, spread: 360, v: 11 },
      { x: 0, y: H * 0.85, n: 70, angle: -62, spread: 34, v: 26, delay: 140 },
      { x: W, y: H * 0.85, n: 70, angle: -118, spread: 34, v: 26, delay: 140 },
    ] : [{ x, y, n: 60, angle: -90, spread: 360, v: 12 }]);
    if (motionOK()) navigator.vibrate?.(big ? [16, 50, 24] : 14);
  };
  setTimeout(() => party(true), 320);
  if (motionOK()) {
    setTimeout(() => {
      rollNum($('#ok-qty', body), 0, qty, (v) => fmtNum(Math.round(v)), undefined, 900);
      if (r.total > 0) rollNum($('#ok-money', body), 0, r.total, fmtMoney, undefined, 1100);
    }, 650);
  }
  $('#ok-burst', body).addEventListener('click', (e) => { bump(e.currentTarget); party(false); });
  wireTicket(body, r);
  $('[data-go-mine]', body)?.addEventListener('click', (e) => { e.preventDefault(); closeModal(); setTimeout(() => { location.hash = '#/tickets'; }, 240); });
  let blob = null;
  const fileName = PdfDoc.fileName(r);
  // ต้องเรียกตรงจากการแตะของผู้ใช้ (ส่วนก่อน await แรก) เบราว์เซอร์จึงยอมเปิดหน้าต่างบันทึก/แชร์
  const save = safe(async () => {
    if (!blob) { toast('กำลังจัดทำไฟล์ PDF รอสักครู่แล้วกดบันทึกอีกครั้ง'); pointToSave(); return; }
    if (await PdfDoc.save(blob, fileName)) {
      closeModal();
      savedPopup(fileName);
    }
  });
  $('[data-close-help]', body)?.addEventListener('click', (e) => { e.preventDefault(); closeModal(); setTimeout(() => { location.hash = '#/help?s=save'; }, 240); });
  $('#save-demo', body)?.addEventListener('click', () => showSaveGuide({ onFinish: save, point: true }));
  // สัญญาณเตือนให้บันทึกใบเบิก: เสียงสั้น ๆ + สั่น
  setTimeout(() => { if ($('#save-demo') && modalOpen()) alertSignal(); }, 1100);
  PdfDoc.build(r, CONFIG.HOSPITAL_NAME, CONFIG.STAFF_NAME).then((b) => {
    blob = b;
    $('#pdf-q', body).innerHTML = `อนุญาตให้บันทึก <b>${esc(fileName)}</b> ลงในเครื่องนี้หรือไม่?`;
    $('#pdf-sub', body).textContent = 'ใช้พิมพ์และลงลายมือชื่อผู้เบิกและเจ้าหน้าที่พัสดุ · ควรเก็บไฟล์ไว้ (เจ้าหน้าที่พัสดุออกให้ใหม่ได้)';
    $('#pdf-save', body).disabled = false;
    $('.permission', body).classList.add('ready');
    $('#pdf-save', body).classList.add('ready');
    if (motionOK()) navigator.vibrate?.(12);
  }).catch((e) => {
    $('#pdf-q', body).textContent = 'สร้างไฟล์ PDF ไม่สำเร็จ';
    $('#pdf-sub', body).textContent = e.message + ' — แจ้งเจ้าหน้าที่พัสดุให้ออกเอกสารจากหน้าประวัติ';
  });
  $('#pdf-skip', body).addEventListener('click', closeModal);
  $('#pdf-print', body)?.addEventListener('click', safe(() => printButton(r, $('#pdf-print', body))));
  $('#pdf-save', body).addEventListener('click', () => askGuide(save));
}

// หน้าต่างเล็กถามก่อนบันทึก: ใช่ = เปิดภาพสาธิต (ปุ่มสุดท้ายบันทึกไฟล์ให้) · ไม่ต้อง = บันทึกทันที
function askGuide(save) {
  if ($('dialog.ask')) return;
  const d = document.createElement('dialog');
  d.className = 'ask';
  d.setAttribute('aria-labelledby', 'ask-t');
  d.innerHTML = `
    <span class="ask-ic" aria-hidden="true">${ICON.book}</span>
    <h3 id="ask-t">ต้องการให้แนะนำวิธีการใช้งานหรือไม่?</h3>
    <p>ดูภาพสาธิตวิธีบันทึกไฟล์และพิมพ์ใบเบิกทีละขั้น (iPhone · Android · คอมพิวเตอร์)</p>
    <div class="ask-actions">
      <button type="button" class="btn lg" data-ask="no">ไม่ต้อง บันทึกเลย</button>
      <button type="button" class="btn primary lg" data-ask="yes">ใช่ แนะนำวิธี</button>
    </div>`;
  document.body.append(d);
  const close = () => {
    if (!motionOK()) { d.close(); d.remove(); return; }
    d.classList.add('closing');
    setTimeout(() => { d.close(); d.remove(); }, 180);
  };
  $('[data-ask="no"]', d).addEventListener('click', () => { close(); save(); });
  $('[data-ask="yes"]', d).addEventListener('click', () => { close(); showSaveGuide({ onFinish: save, point: true }); });
  d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  d.showModal();
  $('[data-ask="yes"]', d).focus();
}

// ป๊อปอัปกลางจอเมื่อบันทึกไฟล์แล้ว (แตะเพื่อปิด หรือปิดเองใน 6 วินาที)
function savedPopup(name) {
  const where = {
    ios: 'ถ้าเลือก "บันทึกไปยังไฟล์" เปิดดูได้ที่แอป ไฟล์ (Files) → Downloads',
    android: 'ไฟล์อยู่ในโฟลเดอร์ ดาวน์โหลด (Download) เปิดได้ที่แอป Files / ไฟล์ของฉัน',
    pc: 'ไฟล์อยู่ในโฟลเดอร์ที่เลือกไว้ (ปกติคือ ดาวน์โหลด / Downloads)',
  }[DEVICE];
  donePopup({ title: 'บันทึกไฟล์เรียบร้อย', tag: 'PDF', name, text: esc(where) });
}
// ป๊อปอัปกลางจอ (เครื่องหมายถูก) ปิดเองใน 6 วินาที หรือแตะ/กด Esc · text เป็น HTML ที่ escape แล้ว
function donePopup({ title, tag, name, text = '', cls = '' }) {
  const el = mountHud('saved ' + cls);
  el.innerHTML = `<div class="hud-card" data-state="ok" tabindex="-1">
      <span class="hud-ic ok" aria-hidden="true"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="30"/><path d="M20 33.5 28.5 42 45 24"/></svg></span>
      <h3>${esc(title)}</h3>
      <p class="saved-file"><span class="file-icon">${esc(tag)}</span><b>${esc(name)}</b></p>
      <p>${text}</p>
      <button type="button" class="btn primary lg saved-ok">ตกลง</button>
      <span class="hud-bar" aria-hidden="true"><i style="animation-duration:6s"></i></span>
    </div>`;
  const close = () => { clearTimeout(timer); dismissHud(el); };
  const timer = setTimeout(close, 6000);
  el.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  el.addEventListener('click', close);
  $('.saved-ok', el).focus({ preventScroll: true });
  raiseHud(el);
  if (motionOK()) navigator.vibrate?.(30);
}

// ===================== ตั๋ว QR แบบย่อ (ผู้เบิก): ยื่นให้เครื่องสแกนที่เคาน์เตอร์ห้องพัสดุ =====================
// เปิดจากรายการใบเบิกในเครื่องนี้ (มีแค่เลขที่ + รหัสลับ) · QR เป็นลิงก์เดียวกับ e-Ticket (ticketUrl)
async function showQrTicket({ request_no, token }) {
  if (!token) { toast('ใบเบิกนี้ไม่มีตั๋ว บอกเลขที่ใบเบิกกับเจ้าหน้าที่แทน', true); return; }
  const lib = await loadQr();
  const q = lib(0, 'M');
  q.addData(ticketUrl({ request_no, token }));
  q.make();
  const d = document.createElement('dialog');
  d.className = 'ticket';
  d.setAttribute('aria-labelledby', 'ticket-no');
  d.innerHTML = `
    <p class="ticket-h">ตั๋วรับของ</p>
    <img class="ticket-qr" src="${q.createDataURL(12, 4)}" alt="QR ตั๋วใบเบิก ${esc(request_no)}">
    <b class="ticket-no" id="ticket-no">${esc(request_no)}</b>
    <p class="ticket-t">ยื่นจอนี้ให้เครื่องสแกนที่เคาน์เตอร์ห้องพัสดุ</p>
    <p class="ticket-s">เพิ่มความสว่างหน้าจอให้สุด · ถ้าสแกนไม่ติด บอกเลขที่ใบเบิกกับเจ้าหน้าที่</p>
    <button type="button" class="btn lg" data-close>ปิด</button>`;
  document.body.append(d);
  let wake = null;
  navigator.wakeLock?.request('screen').then((w) => { wake = w; }).catch(() => {});
  const close = () => { wake?.release().catch(() => {}); d.close(); d.remove(); };
  $('[data-close]', d).addEventListener('click', close);
  d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  d.showModal();
}

// ===================== ใบเบิกจากเครื่องนี้ (ผู้เบิก): สถานะใบเบิกที่ส่งจากเครื่องนี้ แสดงบนหน้าเช็คตั๋ว =====================
// เครื่องจำ [{ request_no, token, at }] ไว้ 30 ใบล่าสุด · ใบเก่าที่ไม่มีรหัสลับจำนามสกุลแทน (last) แล้วถามด้วยเลขที่ + นามสกุล
const MINE_KEY = 'my-requests';
function mineList() { try { return JSON.parse(lsGet(MINE_KEY) || '[]').filter((m) => m && m.request_no); } catch { return []; } }
function rememberMine(m) {
  const list = [{ ...m, at: new Date().toISOString() }, ...mineList().filter((x) => x.request_no !== m.request_no)].slice(0, 30);
  lsSet(MINE_KEY, JSON.stringify(list));
}
function forgetMine(no) { lsSet(MINE_KEY, JSON.stringify(mineList().filter((x) => x.request_no !== no))); }
// ขั้นที่แสดงเป็นแถบ (ห้องพัสดุได้รับใบแล้ว = ยังอยู่ขั้นแรก)
const MINE_STEPS = [['sent', 'ส่งแล้ว'], ['preparing', 'กำลังจัด'], ['ready', 'พร้อมรับ'], ['arrived', 'มาถึงห้องพัสดุ'], ['received', 'รับของแล้ว']];
const MINE_NOTE = {
  sent: 'ห้องพัสดุยังไม่เริ่มจัดของ',
  printed: 'ห้องพัสดุได้รับใบเบิกแล้ว รอจัดของ',
  preparing: 'เจ้าหน้าที่กำลังจัดของให้',
  ready: 'พร้อมรับ มารับของได้เลย',
  arrived: 'มาถึงห้องพัสดุแล้ว รอรับของที่เคาน์เตอร์',
  received: 'รับของเรียบร้อยแล้ว',
};
async function fetchMine(list) {
  const keyed = list.filter((m) => m.token);
  const rows = keyed.length ? await store.query('myRequests', { keys: keyed.map((m) => ({ request_no: m.request_no, token: m.token })) }) : [];
  const old = await Promise.all(list.filter((m) => !m.token && m.last)
    .map((m) => store.query('myRequests', { lookup: { request_no: m.request_no, last_name: m.last } }).then((x) => x[0])));
  const by = Object.fromEntries([...rows, ...old].map((x) => [x.request_no, x]));
  return list.map((m) => by[m.request_no] || { request_no: m.request_no, stage: 'missing' });
}
function mineCard(x, token = '') {
  if (x.stage === 'missing' || x.stage === 'merged') {
    return `<article class="card mine-card gone">
      <div class="mine-top"><b class="mine-no">${esc(x.request_no)}</b></div>
      <p class="mine-note">${x.stage === 'merged' ? `ถูกรวมเข้าใบเบิก <b>${esc(x.merged_into)}</b> แล้ว` : 'ไม่พบใบเบิกนี้ (อาจถูกลบ หรือเก่ากว่า 30 วัน)'}</p>
      <div class="mine-act"><button type="button" class="btn sm plain" data-forget="${esc(x.request_no)}">ลบออกจากเครื่องนี้</button></div>
    </article>`;
  }
  const at = { sent: 0, printed: 0, preparing: 1, ready: 2, arrived: 3, received: 4 }[x.stage] ?? 0;
  return `<article class="card mine-card stage-${esc(x.stage)}">
    <div class="mine-top"><b class="mine-no">${esc(x.request_no)}</b><span class="pill mine-pill">${esc(x.stage_label)}</span></div>
    <p class="muted small">${esc(x.department)} · ${fmtNum(x.item_count)} รายการ · ส่งเมื่อ ${esc(fmtDateTime(x.created_at))}</p>
    <ol class="mine-steps" aria-label="ขั้นของใบเบิก">${MINE_STEPS.map(([, label], i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}><span>${label}</span></li>`).join('')}</ol>
    <p class="mine-note">${MINE_NOTE[x.stage] || ''}${x.stage_at && x.stage !== 'sent' ? ` <span class="muted small">· ${esc(fmtDateTime(x.stage_at))}</span>` : ''}</p>
    <div class="mine-act">${token && x.stage !== 'received' ? `<button type="button" class="btn${x.stage === 'ready' ? ' primary' : ''}" data-ticket="${esc(x.request_no)}">แสดงตั๋วรับของ (QR)</button>` : ''}</div>
  </article>`;
}
// หน้าเดิม #/mine รวมเข้าหน้าเช็คตั๋วแล้ว (ลิงก์เก่ายังใช้ได้)
function renderMine() { location.replace('#/tickets'); }
// ส่วน "ใบเบิกจากเครื่องนี้" บนหน้าเช็คตั๋ว: สถานะการจัดของของใบที่เครื่องนี้จำไว้ อัปเดตเองทุก 1 นาที
function mineBlock() {
  return mineList().length ? `<section class="mine-sec" id="mine-sec" aria-labelledby="mine-h">
    <div class="mine-bar"><h2 class="mine-h" id="mine-h">ใบเบิกจากเครื่องนี้</h2><span class="muted small" id="mine-at"></span><button type="button" class="btn sm" id="mine-refresh">รีเฟรช</button></div>
    <div class="mine-list" id="mine-list"><p class="muted"><span class="spinner"></span> กำลังโหลดสถานะ…</p></div>
  </section>` : '';
}
function wireMine() {
  const listEl = $('#mine-list');
  if (!listEl) return;
  let busy = false;
  const draw = async ({ quiet = false } = {}) => {
    if (busy) return;
    const list = mineList();
    if (!list.length) { $('#mine-sec')?.remove(); return; }
    busy = true;
    try {
      const rows = await fetchMine(list);
      if (!listEl.isConnected) return;
      const tokens = Object.fromEntries(list.map((m) => [m.request_no, m.token]));
      listEl.innerHTML = rows.map((x) => mineCard(x, tokens[x.request_no])).join('');
      $('#mine-at').textContent = 'อัปเดตล่าสุด ' + new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
      document.dispatchEvent(new CustomEvent('mine-drawn', { detail: { rows, list } }));
    } catch (e) {
      if (!listEl.isConnected) return;
      const old = /ไม่รู้จักคำสั่ง/.test(e.message);
      if (!quiet || old) listEl.innerHTML = `<div class="banner warn">${old ? 'ระบบยังไม่รองรับการดูสถานะใบเบิก — แจ้งเจ้าหน้าที่พัสดุให้อัปเดต Apps Script (วาง AllInOne.gs ล่าสุด แล้ว Deploy → New version)' : 'ดึงสถานะไม่สำเร็จ: ' + esc(e.message)}</div>`;
    } finally {
      busy = false;
    }
  };
  listEl.addEventListener('click', (e) => {
    const t = e.target.closest('[data-ticket]');
    if (t) { const m = mineList().find((x) => x.request_no === t.dataset.ticket); if (m) safe(showQrTicket)(m); return; }
    const b = e.target.closest('[data-forget]');
    if (!b) return;
    forgetMine(b.dataset.forget);
    draw();
  });
  $('#mine-refresh').addEventListener('click', () => draw());
  draw();
  pageTimer = setInterval(() => { if (document.visibilityState === 'visible') draw({ quiet: true }); }, 60e3);
}

// ===================== พิมพ์ใบเบิกตรง ๆ (คอมที่ต่อปริ้นเตอร์) =====================
// พิมพ์รูปหน้ากระดาษจากหน้าเว็บนี้เอง (ไม่ใช้ iframe หรือตัวเปิด PDF จึงไม่ติด Content-Security-Policy)
// Chrome ที่เปิดด้วย --kiosk-printing ส่งเข้าปริ้นเตอร์หลักของ Windows ทันทีโดยไม่มีหน้าต่างให้กด
const canPrintDirect = matchMedia('(pointer: fine)').matches && !PdfDoc.isIOS;
let printing = Promise.resolve();
let printJobs = 0;
function printSlip(r) {
  printJobs++;
  const job = printing.then(async () => {
    const imgs = await PdfDoc.pageImages(r, CONFIG.HOSPITAL_NAME, CONFIG.STAFF_NAME);
    // คอมที่เปิดโปรแกรมสถานีพิมพ์ไว้: ส่งเข้าปริ้นเตอร์ที่เลือกไว้ตรง ๆ ไม่มีหน้าต่างให้กด
    if (station.info) return stationPrint(imgs, r.request_no);
    let root = $('#print-root');
    if (!root) { root = document.createElement('div'); root.id = 'print-root'; document.body.append(root); }
    root.innerHTML = imgs.map((src) => `<img src="${src}" alt="">`).join('');
    await Promise.all([...root.querySelectorAll('img')].map((img) => img.decode().catch(() => null)));
    document.body.classList.add('printing');
    try {
      const done = new Promise((resolve) => {
        const end = () => { removeEventListener('afterprint', end); resolve(); };
        addEventListener('afterprint', end);
        setTimeout(end, 30e3);
      });
      window.print();
      await done;
    } finally {
      document.body.classList.remove('printing');
      root.innerHTML = '';
    }
  });
  printing = job.catch(() => {}).finally(() => { printJobs--; });
  return job;
}
async function printButton(r, btn) {
  const label = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> กำลังเตรียมพิมพ์';
  try {
    await printSlip(r);
  } finally {
    btn.disabled = false;
    btn.innerHTML = label;
  }
}

// ===================== สถานีสแกน-พิมพ์: คุยกับโปรแกรมในคอม (station/start-station.ps1) =====================
// เว็บมองไม่เห็นรายชื่อปริ้นเตอร์และสาย USB เอง จึงถามโปรแกรมเล็ก ๆ ในคอมเครื่องเดียวกัน (127.0.0.1 เท่านั้น):
// ปริ้นเตอร์ที่มีและสถานะ · พิมพ์ตรงไปยังเครื่องที่เลือก · เครื่องสแกนเสียบอยู่ไหม · จำการเข้าสู่ระบบ · ปิดโปรแกรม
// ถามเฉพาะหน้าต่างที่เปิดจากไอคอน "สแกนตั๋ว-พิมพ์ใบเบิก" (scanKiosk) เบราว์เซอร์ของคนอื่นไม่ถูกถามสิทธิ์
const STATION_URL = 'http://127.0.0.1:17653';
const STATION_VERSION = 3;
const STATION_ZIP = 'station/print-station.zip';
const station = { info: null, fails: 0, asking: false, restoring: false, jobsAt: 0, offAt: 0, shotAt: 0 };
const STATION_ERR = {
  'printer-missing': 'ไม่พบปริ้นเตอร์ที่เลือกไว้ เลือกปริ้นเตอร์ใหม่ในช่อง "ปริ้นเตอร์"',
  'printer-prompt': 'ปริ้นเตอร์ที่เลือกเป็นตัวบันทึกไฟล์ ไม่ได้พิมพ์ลงกระดาษ เลือกปริ้นเตอร์จริงในช่อง "ปริ้นเตอร์"',
};
const PRINTER_STATE = {
  offline: 'ออฟไลน์ ตรวจว่าเปิดเครื่องและเสียบสายแล้ว', paper: 'กระดาษหมด', toner: 'หมึกหมด', door: 'ฝาเปิดอยู่', jam: 'กระดาษติด',
  error: 'เครื่องแจ้งข้อผิดพลาด ดูที่หน้าปริ้นเตอร์', paused: 'หยุดพักอยู่ใน Windows', missing: 'ไม่พบปริ้นเตอร์',
};
async function stationCall(path, { post = false, body = '', ms = 8000 } = {}) {
  let res;
  try {
    res = await fetch(STATION_URL + path, { method: post ? 'POST' : 'GET', headers: { 'X-Station': '1' }, body: post ? body : undefined, signal: AbortSignal.timeout(ms) });
  } catch { throw new Error('โปรแกรมสถานีพิมพ์ในคอมไม่ตอบ ปิดแล้วเปิดใหม่จากไอคอนบนหน้าจอ'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(STATION_ERR[data.error] || `ปริ้นเตอร์แจ้งว่า: ${data.error || res.status}`);
  return data;
}
async function stationPoll(ms) {
  if (!scanKiosk() || station.asking) return;
  station.asking = true;
  try {
    stationSet(await stationCall('/status', { ms }));
  } catch {
    if (++station.fails >= 2) station.info = null; // พลาดครั้งเดียวอาจแค่กำลังพิมพ์อยู่
  } finally {
    station.asking = false;
  }
  drawStation();
}
function stationSet(info) {
  station.info = info;
  station.fails = 0;
  station.offAt = info.scanner.link === 'off' ? station.offAt || Date.now() : 0;
  station.jobsAt = info.printer.jobs ? station.jobsAt || Date.now() : 0;
}
async function stationConfig(q) {
  stationSet(await stationCall('/config?' + new URLSearchParams(q), { post: true }));
  drawStation();
}
const stationPrint = (imgs, title) =>
  stationCall('/print?title=' + encodeURIComponent(title), { post: true, body: imgs.map((u) => u.split(',')[1]).join('\n'), ms: 90e3 });
// หน้าทดสอบ: ไม่ใช้ใบเบิกจริง จึงไม่มีชื่อผู้เบิกติดออกมา
async function stationTestPage() {
  await document.fonts.load('700 60px Sarabun').catch(() => {});
  const c = document.createElement('canvas');
  c.width = 1240;
  c.height = 1754;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = g.fillStyle = '#000';
  g.lineWidth = 4;
  g.strokeRect(70, 70, c.width - 140, c.height - 140);
  g.textAlign = 'center';
  [['700 64px', 'ทดสอบปริ้นเตอร์', 420], ['400 38px', station.info?.printer.name || '', 510], ['400 34px', new Date().toLocaleString('th-TH'), 575],
    ['400 34px', 'ถ้าเห็นกรอบครบทั้ง 4 ด้าน ปริ้นเตอร์พร้อมพิมพ์ใบเบิก', 690]].forEach(([font, text, y]) => { g.font = `${font} Sarabun, sans-serif`; g.fillText(text, c.width / 2, y, c.width - 220); });
  return stationPrint([c.toDataURL('image/jpeg', 0.92)], 'test');
}
// เปิดคอมแล้วพร้อมสแกนเลย: ใช้การเข้าสู่ระบบที่จำไว้ในคอมเครื่องนี้ (โปรแกรมสถานีเข้ารหัสไว้กับบัญชี Windows)
// อินเทอร์เน็ตอาจยังไม่มาตอนเพิ่งเปิดเครื่อง ลองใหม่จนกว่าจะได้ · รหัสถูกเปลี่ยน = ลืมรหัสเดิมแล้วถามใหม่
async function stationRestore() {
  if (!scanKiosk()) return;
  station.restoring = true;
  try {
    await stationPoll(60e3); // ครั้งแรก Chrome อาจถามสิทธิ์ รอให้กดอนุญาต
    setInterval(stationPoll, 3000);
    if (state.pin || !station.info?.login) return;
    const { user, pin } = await stationCall('/login');
    while (pin && !state.pin) {
      state.user = user;
      state.pin = pin;
      try {
        await store.act('checkPin', undefined, { quiet: true });
        sessionStorage.setItem('pin', pin);
        ssSet('user', user);
        lsSet('last-user', user);
        renderMode();
      } catch (e) {
        clearLogin();
        if (/PIN|รหัสผิด/.test(e.message)) { stationForget(); break; }
        $('#page').innerHTML = `<div class="st-wait" role="status"><span class="spinner"></span><b>กำลังรออินเทอร์เน็ต…</b><p>เชื่อมต่อได้แล้วหน้านี้จะพร้อมสแกนเอง</p></div>`;
        await sleep(5000);
      }
    }
  } catch { /* อ่านไม่ได้: ให้เจ้าหน้าที่ใส่รหัสเอง */ } finally {
    station.restoring = false;
  }
}
const stationForget = () => { if (station.info) stationCall('/login', { post: true }).catch(() => {}); };

// อ่านออกเสียงภาษาไทย (ถ้าเครื่องมีเสียงภาษาไทย) เช่น "ใบเบิก WD69-012 มาถึงแล้ว"
function stationSpeak(text) {
  try {
    const v = speechSynthesis.getVoices().find((x) => /^th/i.test(x.lang));
    if (!v) return;
    const u = new SpeechSynthesisUtterance(text);
    u.voice = v;
    u.lang = v.lang;
    speechSynthesis.speak(u);
  } catch { /* ไม่รองรับ */ }
}
// ทุก 1 นาทีที่เปิดหน้าสแกนค้างไว้: ดึงใบเบิกใหม่ และพิมพ์ใบใหม่ให้เองถ้าเปิดไว้
const PRINT_AUTO_KEY = 'print-auto';
let autoPrinting = false;
async function stationTick() {
  if (!DEMO) {
    try {
      await store.load();
      applyPendingReceived();
      rvCache.db = null;
    } catch (e) {
      if (/PIN/.test(e.message)) { stationForget(); clearLogin(); renderMode(); route(); $('#btn-admin').click(); return; }
    }
  }
  if (currentRoute() !== 'scan') return;
  drawRecent();
  if (lsGet(PRINT_AUTO_KEY) !== '1' || autoPrinting || !isAdmin()) return;
  autoPrinting = true;
  try {
    for (const r of BorrowCore.printQueue(state.db, today())) {
      if (currentRoute() !== 'scan' || lsGet(PRINT_AUTO_KEY) !== '1') break;
      await printSlip(requestView(r));
      await store.act('markPrinted', { ids: [r.id] }, { quiet: true });
      drawRecent();
      await sleep(3000);
    }
  } catch (e) {
    toast('พิมพ์อัตโนมัติไม่สำเร็จ: ' + e.message, true);
  } finally {
    autoPrinting = false;
  }
}
// เครื่องสแกน: link = เสียบอยู่ไหม (on / off / pick = มีคีย์บอร์ดหลายตัว ให้เลือก / '' = ไม่รู้) · ready = ยิงตอนนี้แล้วเข้าหน้านี้ไหม
function gunState() {
  // หาไม่เจอในรายชื่ออุปกรณ์ แต่ยิงเข้ามาได้หลังจากนั้น = ใช้งานได้จริง เชื่อการยิงมากกว่า
  const seen = station.offAt && station.shotAt > station.offAt;
  const link = seen ? 'on' : station.info?.scanner.link || '';
  const front = document.hasFocus();
  return { link, front, ready: front && link !== 'off' };
}
const stPill = (tone, text) => `<span class="pill ${tone}">${esc(text)}</span>`;
// วาดเฉพาะส่วนที่เปลี่ยน: ช่องเลือกที่เปิดค้างอยู่ต้องไม่หุบเองทุก 3 วินาที
function stFill(sel, el, html) {
  if (!el || el.dataset.html === html || document.activeElement === el) return;
  el.dataset.html = html;
  el.innerHTML = html;
  el.value = sel;
}
function drawStation() {
  const box = $('#st');
  if (!box) return;
  gunPanel();
  const i = station.info, g = gunState();
  // --- เครื่องสแกน
  const shot = station.shotAt ? `ยิงล่าสุด ${new Date(station.shotAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.` : 'ยังไม่มีการยิงตั้งแต่เปิดหน้านี้';
  $('#st-gun').innerHTML = `${g.link === 'on' ? stPill('in', 'เชื่อมต่ออยู่') : g.link === 'off' ? stPill('out', 'ไม่ได้เชื่อมต่อ') : stPill('', g.link === 'pick' ? 'เลือกเครื่องสแกนก่อน' : 'ตรวจสายไม่ได้')}
    ${g.ready ? stPill('in', 'พร้อมใช้งาน') : stPill('low', 'ยังไม่พร้อม')}`;
  $('#st-gun-sub').textContent = g.link === 'off' ? 'เสียบสาย USB หรือตัวรับสัญญาณของเครื่องสแกนที่คอมเครื่องนี้'
    : !g.front ? 'หน้าต่างนี้ไม่ได้อยู่ด้านหน้า คลิกที่หน้านี้ 1 ครั้ง' : [i?.scanner.name, shot].filter(Boolean).join(' · ');
  const kb = i?.keyboards || [];
  const gsel = $('#st-gun-sel');
  // รู้แน่จากชื่ออุปกรณ์แล้วว่าตัวไหนคือเครื่องสแกน: ไม่ต้องให้เลือก
  gsel.hidden = !i || (!i.picked_scanner && (!kb.length || (g.link === 'on' && kb.some((k) => k.likely && k.id === i.scanner.id))));
  const gopts = kb.map((k) => `<option value="${esc(k.id)}">${esc(k.name || 'อุปกรณ์ ' + k.id.replace(/VID_|PID_/g, '').replace('&', ':'))}</option>`).join('');
  stFill(i?.picked_scanner || '', gsel, `<option value="">${g.link === 'pick' ? 'ตัวไหนคือเครื่องสแกน?' : 'หาเครื่องสแกนให้เอง'}</option>${gopts}${i?.picked_scanner && !kb.some((k) => k.id === i.picked_scanner) ? `<option value="${esc(i.picked_scanner)}">เครื่องที่เลือกไว้ (ไม่ได้เสียบ)</option>` : ''}`);
  // --- ปริ้นเตอร์
  const p = i?.printer;
  const stuck = p?.jobs && Date.now() - station.jobsAt > 25e3;
  $('#st-prn').innerHTML = !i ? stPill('', 'ตามที่ตั้งใน Windows') : p.virtual ? stPill('low', 'ไม่ใช่ปริ้นเตอร์กระดาษ')
    : p.state !== 'ok' ? stPill('out', p.state === 'missing' ? 'ไม่พบปริ้นเตอร์' : 'ยังไม่พร้อม') : stuck ? stPill('low', `งานค้าง ${fmtNum(p.jobs)} งาน`) : stPill('in', 'พร้อมพิมพ์');
  $('#st-prn-sub').textContent = !i ? 'เปิดจากไอคอนโปรแกรมสถานี จึงจะเลือกปริ้นเตอร์ตรงนี้ได้' : p.virtual ? 'ตัวนี้บันทึกเป็นไฟล์ เลือกปริ้นเตอร์จริงด้านล่าง'
    : PRINTER_STATE[p.state] || (stuck ? 'ดูที่หน้าปริ้นเตอร์ว่ากระดาษหมดหรือติดอยู่ไหม' : p.jobs ? 'กำลังพิมพ์…' : p.picked ? 'เลือกไว้เอง' : `เลือกให้เอง: ${p.name}`);
  const psel = $('#st-prn-sel');
  psel.hidden = $('#st-test').hidden = !i;
  if (i) {
    const list = [...i.printers].sort((a, b) => a.virtual - b.virtual || a.name.localeCompare(b.name, 'th'));
    stFill(p.picked, psel, `<option value="">เลือกให้เอง (เครื่อง USB ที่เสียบอยู่ก่อน)</option>${list.map((x) => `<option value="${esc(x.name)}">${esc(x.name)}${x.virtual ? ' (บันทึกเป็นไฟล์)' : x.state === 'offline' ? ' (ออฟไลน์)' : ''}</option>`).join('')}${p.picked && !list.some((x) => x.name === p.picked) ? `<option value="${esc(p.picked)}">${esc(p.picked)} (ไม่พบ)</option>` : ''}`);
  }
  // --- โปรแกรมในคอม
  const app = $('#st-app');
  const old = i && i.v < STATION_VERSION;
  app.hidden = !!i && !old;
  $('#st-app-t').textContent = old ? 'มีโปรแกรมสถานีรุ่นใหม่' : scanKiosk() ? 'ยังเชื่อมกับโปรแกรมสถานีในคอมไม่ได้' : 'คอมเครื่องนี้ต่อปริ้นเตอร์และเครื่องสแกนใช่ไหม?';
  $('#st-app-p').textContent = old || scanKiosk() ? 'ดาวน์โหลดแล้วติดตั้งทับของเดิมได้เลย · ถ้า Chrome ถามขอเข้าถึงอุปกรณ์ในเครื่อง ให้กด อนุญาต'
    : 'ติดตั้งโปรแกรมสถานี แล้วหน้านี้จะเปิดเองตอนเปิดคอม เลือกปริ้นเตอร์ได้ และพิมพ์โดยไม่ต้องกดอะไร';
  $('#sc-exit').hidden = !scanKiosk();
  $('#st-front-row').hidden = !i;
  if (i) $('#st-front').checked = i.front;
}
// ---------- ตัวรับเครื่องสแกน QR (เช่น CLABEL T585HW) ----------
// อ่านจากปุ่มที่กด (BorrowCore.scanChar) จึงได้ข้อความถูกแม้ Windows ตั้งแป้นพิมพ์ภาษาไทย
// เครื่องสแกนส่งข้อความมาเหมือนพิมพ์คีย์บอร์ดเร็ว ๆ แล้วปิดท้ายด้วย Enter (บางเครื่องตั้งเป็น Tab, Ctrl+J หรือไม่มีตัวปิดท้าย รับได้ทุกแบบ)
const gun = { buf: '', lastKey: 0, mute: 0, idle: 0 };
const GUN_FULL = /[?&]doc=[^&#]+&t=[a-z0-9]{12,}$/; // ลิงก์ตั๋วครบทั้งเลขที่และรหัสลับแล้ว ไม่ต้องรอ Enter
function gunSink() {
  if (!isAdmin() || $('dialog[open]:not(.hud)')) return null;
  if (currentRoute() === 'scan') return gunScan;
  return scanKiosk() ? gunElsewhere : null;
}
// คอมสถานีที่เปิดหน้าอื่นค้างไว้: ยิงตั๋วแล้วพากลับมาหน้าสแกนเอง
async function gunElsewhere(text) {
  location.hash = '#/scan';
  for (let i = 0; i < 40 && !$('#sc-result'); i++) await sleep(80);
  if ($('#sc-result')) gunScan(text);
}
function gunFire(sink, field) {
  clearTimeout(gun.idle);
  const text = gun.buf;
  gun.buf = '';
  // Enter ที่ตามมาทีหลัง (CR+LF) ต้องไม่ไปกดปุ่ม "จ่ายของแล้ว" ที่เพิ่งขึ้นมาและได้โฟกัสอยู่
  gun.mute = performance.now() + 500;
  if (field) { field.value = ''; field.blur(); }
  primeSound();
  sink(text);
}
addEventListener('keydown', (e) => {
  const sink = gunSink();
  if (!sink) return;
  const now = performance.now();
  const end = ['Enter', 'NumpadEnter', 'Tab'].includes(e.code) || (e.ctrlKey && e.code === 'KeyJ');
  if (end && now < gun.mute) { e.preventDefault(); e.stopPropagation(); return; }
  if (!end && (e.ctrlKey || e.altKey || e.metaKey)) return;
  if (now - gun.lastKey > 250) gun.buf = '';
  // ช่องพิมพ์เลขที่ใบเบิกมีเคอร์เซอร์อยู่: คนพิมพ์เองปล่อยตามปกติ แต่ถ้าเป็นลิงก์ตั๋วแปลว่ามาจากเครื่องสแกน รับแทนแล้วล้างช่อง
  const field = e.target.closest?.('input:not([type=checkbox]), textarea') || null;
  if (end) {
    if (gun.buf.length < 6 || ((field || sink !== gunScan) && !/[?&]doc=/.test(gun.buf))) { gun.buf = ''; return; }
    e.preventDefault();
    e.stopPropagation();
    gunFire(sink, field);
    return;
  }
  const ch = BorrowCore.scanChar(e.code, e.shiftKey);
  if (!ch) return;
  gun.lastKey = now;
  gun.buf += ch;
  if (!field && sink === gunScan) e.preventDefault();
  clearTimeout(gun.idle);
  if (GUN_FULL.test(gun.buf)) gun.idle = setTimeout(() => { const to = gunSink(); if (to) gunFire(to, field); }, 180);
}, true);
['blur', 'focus'].forEach((ev) => addEventListener(ev, drawStation));

async function downloadPdf(r, btn) {
  const label = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> กำลังสร้าง PDF';
  const hud = progressHud('กำลังสร้างไฟล์ PDF', `ใบเบิก ${r.request_no}`);
  try {
    const blob = await PdfDoc.build(r, CONFIG.HOSPITAL_NAME, CONFIG.STAFF_NAME);
    hud.success('สร้าง PDF เรียบร้อย', `กดปุ่ม "บันทึก ${PdfDoc.fileName(r)}" เพื่อเก็บไฟล์`);
    // การสร้างอาจใช้เวลา เบราว์เซอร์อาจไม่ยอมเปิดหน้าต่างบันทึกโดยไม่มีการคลิกใหม่ จึงให้กดยืนยันอีกครั้ง
    btn.innerHTML = `${ICON.doc} บันทึก ${esc(PdfDoc.fileName(r))}`;
    btn.disabled = false;
    btn.onclick = safe(async () => {
      if (await PdfDoc.save(blob, PdfDoc.fileName(r))) { closeModal(); savedPopup(PdfDoc.fileName(r)); }
    });
    btn.classList.add('primary');
  } catch (e) {
    btn.innerHTML = label;
    btn.disabled = false;
    hud.fail(e.message);
    e.shown = true;
    throw e;
  }
}

// ===================== Items / Stock =====================
// การ์ดสรุป 3 ใบ (ตามต้นแบบ): มูลค่าคลัง (เจ้าหน้าที่) / พร้อมเบิก (ผู้ใช้ทั่วไป) · ใกล้หมด · หมด
function stockStats() {
  const items = itemsView().filter((i) => i.active);
  const low = items.filter((i) => i.available_qty > 0 && isLow(i)).length;
  const out = items.filter((i) => i.available_qty <= 0).length;
  const card = (img, value, label, sub, tone, show) => `<button type="button" class="stat3 ${tone}" ${show ? `data-show-set="${show}"` : 'data-stop'}>
      <img src="img/${img}.webp" alt="" width="64" height="64"><span><b>${value}</b><small>${label}</small>${sub ? `<em>${sub}</em>` : ''}</span></button>`;
  let first;
  if (isAdmin()) {
    const v = stockValueView();
    first = card('chart', `฿${fmtMoney(v.value).replace(/\.00$/, '')}`, 'มูลค่าพัสดุในคลังตอนนี้',
      `${fmtNum(v.count)} รายการ · ${fmtNum(v.qty)} หน่วย${v.noPrice ? ` · <span class="warn-t">${fmtNum(v.noPrice)} รายการยังไม่ใส่ราคา</span>` : ''}`, 'value', '');
  } else first = card('box', fmtNum(items.length - out), 'รายการพร้อมเบิก', `จากทั้งหมด ${fmtNum(items.length)} รายการ`, 'value', 'ready');
  return `<div class="stat3-row" aria-live="polite">${first}${card('bottle', fmtNum(low), 'ใกล้หมด (ถึงจุดสั่งซื้อ)', '', 'warn', 'low')}${card('tape', fmtNum(out), 'หมด / คงเหลือ 0', '', 'bad', 'out')}</div>`;
}

function renderItems(page) {
  const params = hashParams();
  let show = ['low', 'out', 'ready'].includes(params.get('show')) ? params.get('show') : params.get('low') === '1' ? 'low' : '';
  const cats = state.db.categories || [];
  page.insertAdjacentHTML('beforeend', `
    <div class="page-head-row">
      <div class="page-head"><h1>พัสดุคงเหลือ</h1><p class="lead">ยอดล่าสุดจาก Google Sheet อัปเดตให้อัตโนมัติ</p></div>
      ${isAdmin() ? `<div class="head-actions">
        <button class="btn" id="btn-pack">${ICON.box} ขนาดบรรจุ${(() => { const n = state.db.items.filter(needsPack).length; return n ? ` <span class="seg-count warn">ยังขาด ${fmtNum(n)}</span>` : ''; })()}</button>
        <button class="btn" id="btn-bulk">แก้ยอดคงเหลือ</button>
        <button class="btn" id="btn-export">${IC_DL}ส่งออก CSV</button>
        <button class="btn" id="btn-add">${IC.plus} เพิ่มพัสดุ</button>
        <button class="btn primary" id="btn-recv">${ICON.truck} รับพัสดุเข้า</button>
      </div>` : ''}
    </div>
    <div id="items-value">${stockStats()}</div>
    ${DEMO ? '' : `<div class="live" id="live"><span class="live-dot" aria-hidden="true"></span>
      <span id="live-text">${liveText()}</span>
      <button type="button" class="btn sm" id="live-refresh">รีเฟรช</button></div>`}
    <div class="v2-bar">
      <div class="search">${ICON.search}<input type="search" id="f-q" placeholder="ค้นหาชื่อ รหัส หรือสถานที่เก็บ" value="${esc(params.get('q') || '')}"></div>
      ${cats.length > 1 ? `<select id="f-cat" class="chip-sel" style="width:auto">${options(cats, params.get('cat'), 'ทุกหมวดหมู่')}</select>` : ''}
      ${isAdmin() ? `<label class="check"><input type="checkbox" id="f-hidden" ${params.get('hidden') === '1' ? 'checked' : ''}> แสดงที่ซ่อน</label>` : ''}
      <div class="segmented" id="f-show" role="group" aria-label="สถานะสต็อก">
        <button type="button" data-v="">ทั้งหมด</button><button type="button" data-v="low">ใกล้หมด</button><button type="button" data-v="out">หมด</button><button type="button" data-v="ready">พร้อมเบิก</button>
      </div>
    </div>
    <p class="muted small" id="items-sum"></p>
    <section class="card stock-list"><ul class="rows" id="items-grid"></ul></section>`);

  const filtered = () => {
    const q = $('#f-q').value.trim().toLowerCase();
    const cat = $('#f-cat')?.value || '';
    const hidden = !!$('#f-hidden')?.checked;
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (cat) qs.set('cat', cat);
    if (show) qs.set('show', show);
    if (hidden) qs.set('hidden', '1');
    history.replaceState(null, '', `#/items${qs.toString() ? '?' + qs : ''}`);
    return itemsView().filter((i) => (i.active || (isAdmin() && hidden)) &&
      (!q || [i.name, i.code, i.location].some((s) => s.toLowerCase().includes(q))) &&
      (!cat || i.category === cat) &&
      (!show || (show === 'out' ? i.available_qty <= 0 : show === 'low' ? i.available_qty > 0 && isLow(i) : i.available_qty > 0)));
  };

  const statusTag = (i) => i.available_qty < 0 ? tag('bad', `ติดลบ ${fmtNum(-i.available_qty)}`) : i.available_qty === 0 ? tag('bad', 'หมด') : isLow(i) ? tag('warn', 'ใกล้หมด') : tag('good', 'พร้อมเบิก');
  const actionBtns = (i) => isAdmin()
    ? `<button type="button" class="btn sm" data-stock="receive" data-id="${i.id}">${IC.plus} รับเข้า</button><button type="button" class="btn sm plain" data-stock="adjust" data-id="${i.id}">นับ</button>${delItemBtn(i)}`
    : `<a class="btn sm primary" href="#/request?item=${i.id}" ${i.active ? '' : 'hidden'}>เบิก</a>`;

  // จำยอดที่แสดงอยู่ เมื่อดึงจาก Google Sheet แล้วยอดเปลี่ยน แถวนั้นจะกะพริบให้เห็น
  let shown = null;
  let limit = 120;
  const draw = () => {
    const prev = shown;
    shown = {};
    $$('#f-show button').forEach((b) => b.classList.toggle('active', b.dataset.v === show));
    const list = filtered();
    $('#items-sum').textContent = `${fmtNum(list.length)} รายการ${show || $('#f-q').value.trim() ? ` จากทั้งหมด ${fmtNum(itemsView().filter((i) => i.active).length)}` : ''} · แตะแถวเพื่อดูรายละเอียดและประวัติ`;
    $('#items-grid').innerHTML = list.slice(0, limit).map((i) => {
      shown[i.id] = i.available_qty;
      const changed = prev && i.id in prev && prev[i.id] !== i.available_qty;
      return `
      <li class="row v2-row stock-row${i.available_qty <= 0 ? ' out' : ''}${changed ? ' changed' : ''}" data-item="${i.id}">
        ${artImg(i, 'item-art')}
        <div class="row-body">
          <div class="row-title">${esc(i.name)}${i.active ? '' : ' <span class="pill">ปิดใช้งาน</span>'}</div>
          <div class="row-sub">${[esc(i.code), i.min_qty ? `จุดสั่งซื้อ ${fmtNum(i.min_qty)}` : '', i.price > 0 ? `฿${fmtMoney(i.price).replace(/\.00$/, '')}/${esc(i.unit)}` : '', esc(i.location || '')].filter(Boolean).join(' · ')}</div>
          ${hasPack(i) ? `<div class="row-pack">${packChip(i)}</div>` : ''}
          ${stockBar(i)}
        </div>
        <div class="row-acts" data-stop>${actionBtns(i)}</div>
        <div class="row-qty">${statusTag(i)}<b>${fmtNum(i.available_qty)}</b><span>${esc(i.unit)}</span></div>
      </li>`;
    }).join('') || `<li class="v2-empty"><img src="img/box.webp" alt="" width="96" height="96"><b>ไม่พบรายการ</b><span class="muted small">ลองเปลี่ยนคำค้นหรือตัวกรอง</span></li>`;
    if (list.length > limit) $('#items-grid').insertAdjacentHTML('beforeend', `<li class="more-row"><button type="button" class="btn" id="items-more">แสดงเพิ่ม (อีก ${fmtNum(list.length - limit)} รายการ)</button></li>`);
    bindRowClicks($('#items-grid'));
  };

  $('#f-q').addEventListener('input', () => { limit = 120; draw(); });
  $('#f-cat')?.addEventListener('change', draw);
  $('#f-hidden')?.addEventListener('change', draw);
  $('#f-show').addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) { show = b.dataset.v; limit = 120; draw(); } });
  $('#items-value').addEventListener('click', (e) => {
    const b = e.target.closest('[data-show-set]');
    if (!b) return;
    show = show === b.dataset.showSet ? '' : b.dataset.showSet;
    limit = 120;
    draw();
    $('#f-show').scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'center' });
  });
  $('#items-grid').addEventListener('click', (e) => {
    if (e.target.closest('#items-more')) { limit += 200; draw(); return; }
    const del = e.target.closest('[data-del-item]');
    if (del) { e.stopPropagation(); deleteItemAsk(Number(del.dataset.delItem)); return; }
    const st = e.target.closest('[data-stock]');
    if (st) { e.stopPropagation(); const it = itemById(st.dataset.id); if (it) stockForm(it, st.dataset.stock); return; }
    if (e.target.closest('a.btn')) e.stopPropagation();
  }, true);
  $('#btn-export')?.addEventListener('click', () => downloadCsv('stock',
    ['รหัส', 'ชื่อ', 'หมวดหมู่', 'หน่วย', 'คงเหลือ', 'จุดสั่งซื้อขั้นต่ำ', 'สถานที่เก็บ', 'ราคาต่อหน่วย (บาท)', 'ขนาดบรรจุ'],
    filtered().map((i) => [i.code, i.name, i.category, i.unit, i.available_qty, i.min_qty, i.location, i.price || 0, packText(i)])));
  if (isAdmin()) {
    $('#btn-add').addEventListener('click', () => itemForm(null));
    $('#btn-recv').addEventListener('click', () => receiveBatchForm(''));
    $('#btn-bulk').addEventListener('click', () => bulkStockForm());
    $('#btn-pack').addEventListener('click', () => packListForm());
  }
  $('#live-refresh')?.addEventListener('click', () => syncFromSheet({ manual: true }));
  redrawItems = () => { draw(); if ($('#items-value')) $('#items-value').innerHTML = stockStats(); };
  draw();
}

// ปุ่มลบพัสดุ (ถังขยะ) · พัสดุที่ซ่อนอยู่แล้วและลบถาวรไม่ได้ ไม่ต้องมีปุ่ม
function delItemBtn(i, label = false) {
  if (!i.active && !BorrowCore.itemUsage(state.db, i.id).deletable) return '';
  return label ? `<button type="button" class="btn danger-soft" data-del-item="${i.id}">${IC.trash} ลบ</button>`
    : `<button type="button" class="icon-btn item-del" data-del-item="${i.id}" aria-label="ลบ ${esc(i.name)}" title="ลบพัสดุนี้">${IC.trash}</button>`;
}
function deleteItemAsk(id) {
  const i = itemById(id);
  if (!i) return;
  const u = BorrowCore.itemUsage(state.db, id);
  const used = [u.requests && `อยู่ในใบเบิก ${fmtNum(u.requests)} ใบ`, u.receipts && `รับเข้าจากบริษัท ${fmtNum(u.receipts)} ครั้ง`].filter(Boolean).join(' · ');
  confirmBox(u.deletable ? {
    title: `ลบ "${i.name}"?`,
    html: `<p class="muted small">${esc(i.code)} · ลบออกจากรายการพัสดุถาวร (ยังไม่เคยถูกเบิกหรือรับเข้าจากบริษัท)${i.available_qty ? `<br>ยอดคงเหลือ ${fmtNum(i.available_qty)} ${esc(i.unit)} จะถูกลบไปด้วย` : ''}</p>`,
    ok: 'ลบ',
    onOk: async () => {
      await store.act('deleteItem', { id }, { done: () => ['ลบพัสดุเรียบร้อย', `${i.code} ${i.name}`] });
      closeModal();
      refresh();
    },
  } : {
    title: `ซ่อน "${i.name}" ออกจากรายการ?`,
    html: `<p class="muted small">${esc(i.code)} · ${esc(used)} จึงลบถาวรไม่ได้ (ใบเบิกเก่า งบแผนก และรายงานยังต้องใช้ข้อมูลนี้)
      <br>ระบบจะซ่อนออกจากหน้าพัสดุคงเหลือและหน้าเบิกแทน · ดูได้ที่ติ๊ก "แสดงที่ซ่อน" และเปิดกลับได้ที่ แก้ไข → เปิดใช้งาน</p>`,
    ok: 'ซ่อนออกจากรายการ',
    onOk: async () => {
      await store.act('deleteItem', { id }, { done: () => ['ซ่อนพัสดุแล้ว', `${i.code} ${i.name} · ไม่แสดงในหน้าเบิกแล้ว`] });
      closeModal();
      refresh();
    },
  });
}

function showItem(id) {
  const i = itemsView().find((x) => x.id === id);
  if (!i) return;
  const moves = state.db.movements.filter((m) => m.item_id === id).sort((a, b) => b.id - a.id).slice(0, 100);
  const body = openModal(i.name, `
    <dl class="info">
      <dt>รหัส</dt><dd>${esc(i.code)}</dd>
      <dt>หมวดหมู่</dt><dd>${esc(i.category || '-')}</dd>
      <dt>คงเหลือในคลัง</dt><dd>${fmtNum(i.available_qty)} ${esc(i.unit)} ${isLow(i) ? '<span class="pill low">ต่ำกว่าจุดขั้นต่ำ</span>' : ''}</dd>
      <dt>จุดสั่งซื้อขั้นต่ำ</dt><dd>${fmtNum(i.min_qty)} ${esc(i.unit)}</dd>
      <dt>สถานที่เก็บ</dt><dd>${esc(i.location || '-')}</dd>
      <dt>ราคาต่อหน่วย</dt><dd>${priceText(i)}</dd>
      ${hasPack(i) ? `<dt>ขนาดบรรจุ</dt><dd>${packChip(i)}${i.price > 0 && i.pack_qty > 1 ? ` <span class="muted small">≈ ${fmtMoney(i.price / i.pack_qty)} บาท/${esc(packUnit(i))}</span>` : ''}</dd>` : ''}
      ${isAdmin() && i.price > 0 ? `<dt>มูลค่าคงเหลือ</dt><dd><span class="${i.available_qty < 0 ? 'neg' : ''}">${fmtMoney(i.available_qty * i.price)}</span> บาท${i.available_qty < 0 ? ' <span class="muted small">(ยอดติดลบ จ่ายไปก่อนรับเข้า)</span>' : ''}</dd>` : ''}
    </dl>
    <div class="toolbar">
      ${i.active ? `<a class="btn primary" href="#/request?item=${i.id}" data-close>เบิกรายการนี้</a>` : ''}
      ${isAdmin() ? `<span class="spacer"></span><button class="btn ok" data-stock="receive">รับเข้า</button>
        <button class="btn" data-stock="adjust">แก้ยอด / ตรวจนับ</button>
        <button class="btn" data-stock="lost">ตัดชำรุด</button>
        <button class="btn" id="i-edit">แก้ไข</button>
        <button class="btn" id="i-back">${ICON.clock} เพิ่มประวัติย้อนหลัง</button>
        ${delItemBtn(i, true)}` : ''}
    </div>
    ${isAdmin() ? `<h4>ประวัติสต็อก</h4>
    <div class="sub-card table-wrap"><table>
      <thead><tr><th>วันเวลา</th><th>ประเภท</th><th class="num">จำนวน</th><th class="num">คงเหลือ</th><th>อ้างอิง</th></tr></thead>
      <tbody>${moves.map((m) => `<tr><td>${fmtDateTime(m.created_at)}</td><td>${movePill(m)}</td>
        <td class="num">${m.qty > 0 ? '+' : ''}${fmtNum(m.qty)}</td><td class="num">${fmtNum(m.available_after)}</td>
        <td>${esc(m.request_no)} ${m.note ? `<div class="muted small">${esc(m.note)}</div>` : ''}${lotInfo(m)}${byLine(m)}${receiptEdit(m)}</td></tr>`).join('') ||
        '<tr><td colspan="5" class="empty">ไม่มี</td></tr>'}</tbody>
    </table></div>` : ''}`, { wide: isAdmin() });
  $$('[data-close]', body).forEach((a) => a.addEventListener('click', closeModal));
  bindRowClicks(body);
  if (isAdmin()) {
    $('#i-edit', body).addEventListener('click', () => itemForm(i));
    $('#i-back', body).addEventListener('click', () => backfillMenu(i));
    $('[data-del-item]', body)?.addEventListener('click', () => deleteItemAsk(i.id));
    $$('[data-stock]', body).forEach((b) => b.addEventListener('click', () => stockForm(i, b.dataset.stock)));
    body.addEventListener('click', (e) => { const b = e.target.closest('[data-receipt]'); if (b) receiptForm(Number(b.dataset.receipt), () => showItem(id)); });
  }
}

// เพิ่มประวัติย้อนหลัง (พัสดุที่เพิ่งเพิ่มเข้าระบบทีหลัง): รับเข้าย้อนหลัง · ลงใบเบิกใหม่ย้อนหลัง · เพิ่มลงใบเบิกเดิม
// ทุกแบบลงวันที่ตามที่เลือก รายงานรายเดือน/รายปี งบแผนก และยอดคงเหลือ ณ สิ้นเดือน นับตามวันที่นั้น
function backfillMenu(i) {
  const body = openModal(`เพิ่มประวัติย้อนหลัง · ${i.name}`, `
    <p class="muted small">สำหรับพัสดุที่เพิ่มเข้าระบบทีหลัง แต่มีการรับเข้า/เบิกไปแล้วก่อนหน้านี้ · ลงตามวันที่จริง รายงานสรุปรายเดือนจะนับยอดเหล่านี้ในเดือนนั้นให้เอง</p>
    <div class="bf-opts">
      <button type="button" class="bf-opt" data-bf="receive"><b>${ICON.truck} รับเข้าย้อนหลัง</b><span>ใส่วันที่รับเข้าจริง บริษัท และเลขใบส่งของ</span></button>
      <button type="button" class="bf-opt" data-bf="new"><b>${ICON.withdraw} ลงใบเบิกย้อนหลัง (ใบใหม่)</b><span>ใบเบิกที่ยังไม่มีในระบบ · เลือกวันที่เบิก ผู้เบิก และแผนก</span></button>
      <button type="button" class="bf-opt" data-bf="add"><b>${ICON.doc} เพิ่มลงใบเบิกเดิม</b><span>ใบเบิกที่มีในระบบแล้วแต่ยังขาดพัสดุนี้ · สต็อกตัดลงวันที่ของใบนั้น</span></button>
    </div>
    <div class="actions"><button type="button" class="btn" data-back>กลับ</button></div>`);
  $('[data-back]', body).addEventListener('click', () => showItem(i.id));
  body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bf]');
    if (!b) return;
    if (b.dataset.bf === 'receive') stockForm(i, 'receive');
    if (b.dataset.bf === 'new') {
      if (!i.active) { toast('พัสดุนี้ซ่อนอยู่ — เปิดใช้งานก่อน (แก้ไข → เปิดใช้งาน) จึงจะลงใบเบิกได้', true); return; }
      closeModal();
      location.hash = `#/request?item=${i.id}&date=${today()}`;
    }
    if (b.dataset.bf === 'add') pickRequestFor(i);
  });
}
// เลือกใบเบิกเดิมที่จะเพิ่มพัสดุนี้ลงไป (ค้นหาเลขที่ ผู้เบิก แผนก)
function pickRequestFor(i) {
  const body = openModal(`เลือกใบเบิกที่จะเพิ่ม "${i.name}"`, `
    <div class="toolbar"><div class="search">${ICON.search}<input type="search" id="pr-q" placeholder="ค้นหาเลขที่ ชื่อผู้เบิก แผนก หรือวันที่ เช่น 3/11/2569" autocomplete="off"></div></div>
    <ul class="pr-list" id="pr-list"></ul>
    <div class="actions"><button type="button" class="btn" data-back>กลับ</button></div>`, { wide: true });
  const draw = () => {
    const q = $('#pr-q', body).value.trim().toLowerCase();
    const list = requestsView().filter((r) => !q || [r.request_no, r.borrower_name, r.department, thDate(r.created_at.slice(0, 10))].some((v) => String(v || '').toLowerCase().includes(q))).slice(0, 60);
    $('#pr-list', body).innerHTML = list.map((r) => `<li><button type="button" data-req="${r.id}">
      <span><b>${esc(r.request_no)}</b> <span class="muted small">${fmtDateTime(r.created_at)}</span><span class="muted small pr-who">${esc(r.borrower_name)} · ${esc(r.department)} · ${fmtNum(r.items.length)} รายการ</span></span>
      ${r.items.some((l) => l.item_id === i.id) ? '<span class="pill">มีพัสดุนี้แล้ว</span>' : '<span class="er-plus">เลือก</span>'}</button></li>`).join('') || '<li class="empty">ไม่พบใบเบิก</li>';
  };
  $('#pr-q', body).addEventListener('input', draw);
  $('[data-back]', body).addEventListener('click', () => backfillMenu(i));
  $('#pr-list', body).addEventListener('click', (e) => {
    const b = e.target.closest('[data-req]');
    const r = b && requestsView().find((x) => x.id === Number(b.dataset.req));
    if (r) editRequestForm(r, { add: i.id });
  });
  draw();
  $('#pr-q', body).focus();
}

// ช่องเลือกจากรายการ (บริษัท หน่วยนับ สถานที่เก็บ): เลือก "+ เพิ่ม…ใหม่" แล้วพิมพ์ชื่อ บันทึกลงแท็บใน Google Sheet ทันที
const ADD_NEW = '__add__';
const MASTER_UI = {
  suppliers: { label: 'บริษัท', placeholder: 'เช่น บริษัท เอ บี ซี จำกัด' },
  units: { label: 'หน่วยนับ', placeholder: 'เช่น แพ็ค, แกลลอน, รีม' },
  locations: { label: 'สถานที่เก็บ', placeholder: 'เช่น ตู้ A ชั้น 2' },
};
function masterOptions(table, selected, blank) {
  // บริษัทที่ลบแล้ว (ซ่อนไว้เพราะมีประวัติ) ไม่แสดงในตัวเลือก
  const names = (state.db[table] || []).filter((x) => x.active !== 0).map((x) => x.name);
  if (selected && !names.includes(selected)) names.push(selected); // ค่าเดิมที่ไม่อยู่ในรายการแล้ว
  return (blank ? `<option value="">${esc(blank)}</option>` : '') +
    names.map((n) => `<option ${n === selected ? 'selected' : ''}>${esc(n)}</option>`).join('') +
    `<option value="${ADD_NEW}">+ เพิ่ม${MASTER_UI[table].label}ใหม่…</option>`;
}
function masterField(table, name, { label, selected = '', blank = '', cls = 'full', hint = '' }) {
  const ui = MASTER_UI[table];
  return `<label class="field ${cls}">${label}${hint}<select name="${name}" data-master="${table}" data-blank="${esc(blank)}">${masterOptions(table, selected, blank)}</select></label>
    <div class="field full add-master" data-for="${name}" hidden>
      <span>ชื่อ${ui.label}ใหม่ <span class="hint">(บันทึกลงแท็บ${ui.label}ใน Google Sheet ด้วย)</span></span>
      <div class="inline-add">
        <input placeholder="${esc(ui.placeholder)}" autocomplete="off" aria-label="ชื่อ${ui.label}ใหม่">
        <button type="button" class="btn primary" data-a="add">เพิ่ม</button>
        <button type="button" class="btn" data-a="cancel">ยกเลิก</button>
      </div>
    </div>`;
}
function bindMasterFields(form) {
  $$('select[data-master]', form).forEach((sel) => {
    const table = sel.dataset.master;
    const box = $(`.add-master[data-for="${sel.name}"]`, form);
    const inp = $('input', box);
    let prev = sel.value;
    sel.addEventListener('change', () => {
      if (sel.value === ADD_NEW) { box.hidden = false; inp.focus(); return; }
      prev = sel.value;
      box.hidden = true;
    });
    $('[data-a="cancel"]', box).addEventListener('click', () => { box.hidden = true; inp.value = ''; sel.value = prev; sel.dispatchEvent(new Event('change')); });
    const add = safe(async () => {
      const name = inp.value.trim();
      if (!name) { inp.focus(); throw new Error('กรุณาพิมพ์ชื่อ' + MASTER_UI[table].label); }
      if (state.oldServer) throw new Error(OLD_SERVER_MSG);
      const label = MASTER_UI[table].label;
      if (!(state.db[table] || []).some((s) => s.name === name)) {
        await store.act('addMaster', { table, name }, { busy: [`กำลังเพิ่ม${label}`, name], done: () => [`เพิ่ม${label}เรียบร้อย`, `${name} · บันทึกลงแท็บ${label}ใน Google Sheet แล้ว`] });
      }
      sel.innerHTML = masterOptions(table, name, sel.dataset.blank);
      inp.value = '';
      sel.dispatchEvent(new Event('change'));
    });
    $('[data-a="add"]', box).addEventListener('click', add);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  });
}
// ค่าจากฟอร์ม: ช่องที่ยังค้างที่ "+ เพิ่ม…ใหม่" นับเป็นไม่ได้เลือก
function formValues(form) {
  const data = formData(form);
  $$('select[data-master]', form).forEach((sel) => { if (data[sel.name] === ADD_NEW) data[sel.name] = ''; });
  return data;
}

// ข้อมูลล็อตที่รับเข้า: บริษัท (เลือกจากรายการ หรือเพิ่มใหม่) · วันที่รับเข้า · วันหมดอายุ (พิมพ์ วว/ดด/ปปปป) · เลขใบส่งของ
function lotFields({ date = false } = {}) {
  return `
    ${masterField('suppliers', 'supplier', { label: 'บริษัท / ผู้จำหน่าย', selected: lsGet('last-supplier'), blank: '- ไม่ระบุ -' })}
    ${date ? `<label class="field">วันที่รับเข้า <span class="hint">(วว/ดด/ปปปป)</span>${dateInput('date', today())}</label>` : ''}
    <label class="field">วันหมดอายุ <span class="hint">(วว/ดด/ปปปป · ไม่มีเว้นว่าง)</span>${dateInput('expiry_date')}</label>
    <label class="field">เลขใบส่งของ<input name="delivery_no" placeholder="เช่น IV-2569/0012" autocomplete="off"></label>`;
}
function bindLotFields() { /* ช่องวันที่จัดรูปแบบเองทั้งหน้า (ดู [data-date]) */ }
// ค่าล็อตจากฟอร์ม
function lotData(form) {
  const supplier = formValues(form).supplier || '';
  if (supplier) lsSet('last-supplier', supplier);
  const out = { supplier, expiry_date: dateValue(form.expiry_date, 'วันหมดอายุ'), delivery_no: form.delivery_no.value.trim() };
  if (form.date) {
    out.date = dateValue(form.date, 'วันที่รับเข้า');
    if (!out.date) { flag(form.date); throw new Error('กรุณาใส่วันที่รับเข้า'); }
    if (out.date > today()) { flag(form.date); throw new Error('วันที่รับเข้าต้องไม่เกินวันนี้'); }
  }
  return out;
}
// ชื่อเจ้าหน้าที่ที่บันทึกรายการ (ข้อมูลก่อนมีบัญชีเจ้าหน้าที่ไม่มีชื่อ)
const byTag = (name, label = 'โดย') => (name ? `<span class="by-tag">${ICON.user}${label} ${esc(name)}</span>` : '');
const byLine = (m) => (m.by ? `<div class="muted small">${byTag(m.by, m.type === 'receive' ? 'รับเข้าโดย' : 'บันทึกโดย')}</div>` : '');
// บริษัท · เลขใบส่งของ · วันหมดอายุ ของรายการรับเข้า (แสดงใต้ประวัติสต็อก)
function lotInfo(m) {
  // รับเข้าที่ไม่ใช่การรับจากบริษัท (ยอดยกมา / คืนของ / ลงซ้ำ) ไม่นับในรายงานรับเข้าและช่อง "รับ" ของรายงานบัญชีวัสดุ
  const k = BorrowCore.receiveKind(m);
  const kind = k && k !== 'receipt' && m.note !== BorrowCore.OPENING ? `<span class="pill kind-${k}">${esc(BorrowCore.RECEIVE_KIND[k].replace(/ \(.*\)$/, ''))} · ไม่นับเป็นรับ</span>` : '';
  const parts = [kind,m.supplier && esc(m.supplier), m.delivery_no && 'ใบส่งของ ' + esc(m.delivery_no), m.expiry_date && 'หมดอายุ ' + fmtDate(m.expiry_date),
    m.type === 'receive' && m.price > 0 && `${fmtMoney(m.price)} บาท/หน่วย`].filter(Boolean);
  return parts.length ? `<div class="muted small lot">${parts.join(' · ')}</div>` : '';
}
// Apps Script ที่ยังไม่อัปเดตจะไม่บันทึกข้อมูลใหม่ (หน่วยนับ สถานที่เก็บ ราคา บริษัท ฯลฯ)
const OLD_SERVER_MSG = 'Apps Script ยังเป็นเวอร์ชันเก่า: วาง AllInOne.gs ล่าสุด แล้ว Deploy → Manage deployments → New version ก่อน จึงจะบันทึกหน่วยนับ สถานที่เก็บ ราคา และบริษัทได้';
const oldServerNote = () => (state.oldServer ? `<p class="banner full">${OLD_SERVER_MSG}</p>` : '');
const priceText = (i) => (i.price > 0 ? `${fmtMoney(i.price)} บาท / ${esc(i.unit)}` : '-');

// ===================== กันลงซ้ำ: ชื่อพัสดุคล้ายของเดิม · รับเข้าจำนวนเดิมในเวลาใกล้กัน =====================
// พบชื่อคล้าย: ถามว่าจะใช้รายการเดิมหรือเพิ่มใหม่ → 'new' | id ของรายการเดิม | null (ยกเลิก)
function askSimilar(name, excludeId = 0) {
  const list = BorrowCore.similarItems(state.db, name, excludeId);
  if (!list.length) return Promise.resolve('new');
  return new Promise((resolve) => {
    $('dialog.ask')?.remove();
    const d = document.createElement('dialog');
    d.className = 'ask confirm sim-ask';
    d.setAttribute('aria-labelledby', 'sim-t');
    d.innerHTML = `
      <span class="ask-ic warn" aria-hidden="true">${ICON.warn}</span>
      <h3 id="sim-t">มีพัสดุชื่อคล้ายกันอยู่แล้ว</h3>
      <p>กำลังเพิ่ม <b>"${esc(name.trim())}"</b> · จะใช้รายการเดิมที่มีอยู่ หรือเพิ่มเป็นรายการใหม่?</p>
      <ul class="sim-list">${list.map((x) => `<li><button type="button" data-use="${x.id}">
        <span><b>${esc(x.name)}</b><span class="muted small">${esc(x.code)}${x.category ? ' · ' + esc(x.category) : ''} · คงเหลือ ${fmtNum(x.available_qty)} ${esc(x.unit)}${x.active ? '' : ' · <em>ซ่อนอยู่</em>'}</span></span>
        <span class="sim-use">ใช้อันเดิมนี้</span></button></li>`).join('')}</ul>
      <div class="ask-actions">
        <button type="button" class="btn lg" data-c="no">ยกเลิก</button>
        <button type="button" class="btn primary lg" data-c="new">เพิ่มเป็นรายการใหม่</button>
      </div>`;
    document.body.append(d);
    const done = (v) => {
      resolve(v);
      if (!motionOK()) { d.close(); d.remove(); return; }
      d.classList.add('closing');
      setTimeout(() => { d.close(); d.remove(); }, 180);
    };
    $('[data-c="no"]', d).addEventListener('click', () => done(null));
    $('[data-c="new"]', d).addEventListener('click', () => done('new'));
    d.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    $$('[data-use]', d).forEach((b) => b.addEventListener('click', () => done(Number(b.dataset.use))));
    d.showModal();
    $('[data-use]', d).focus();
  });
}
// รับเข้าที่อาจลงซ้ำ (พัสดุเดียวกัน จำนวนเท่ากัน ห่างกันไม่เกิน 3 วัน หรือเลขใบส่งของเดียวกัน): ให้ยืนยันก่อน → true = บันทึกต่อ
// rows = [{ item, qty, date, delivery_no }]
function askNearReceipts(rows) {
  const found = rows.map((r) => ({ ...r, hits: BorrowCore.nearReceipts(state.db, { item_id: r.item.id, qty: r.qty, date: r.date || today(), delivery_no: r.delivery_no }) }))
    .filter((r) => r.hits.length);
  if (!found.length) return Promise.resolve(true);
  const why = (r, m) => (r.delivery_no && m.delivery_no === r.delivery_no && !BorrowCore.isTempDelivery(r.delivery_no) ? 'เลขใบส่งของเดียวกัน'
    : `จำนวนเท่ากัน${m.created_at.slice(0, 10) === (r.date || today()) ? ' วันเดียวกัน' : ` ห่าง ${fmtNum(Math.round(Math.abs(new Date(m.created_at.slice(0, 10)) - new Date(r.date || today())) / 864e5))} วัน`}`);
  return new Promise((resolve) => confirmBox({
    title: 'อาจรับเข้าซ้ำ — ยืนยันรับเข้าใช่ไหม?',
    tone: 'warn',
    icon: ICON.warn,
    cls: 'near-ask',
    ok: 'ยืนยันรับเข้า',
    cancel: 'ยกเลิก กลับไปตรวจ',
    html: `<p class="muted small">พบประวัติรับเข้าที่ใกล้กันมาก ตรวจว่าไม่ได้ลงใบเดียวกันซ้ำ</p>
      <ul class="near-list">${found.map((r) => `<li><b>${esc(r.item.name)}</b> <span class="muted small">กำลังรับเข้า ${fmtNum(r.qty)} ${esc(r.item.unit)} · ${thDate(r.date || today())}</span>
        <ul>${r.hits.map((m) => `<li><span class="pill low">${esc(why(r, m))}</span> ${fmtDateTime(m.created_at)} รับเข้า <b>${fmtNum(m.qty)}</b> ${esc(r.item.unit)}${m.delivery_no ? ` · ใบส่งของ ${esc(m.delivery_no)}` : ''}${m.supplier ? ` · ${esc(m.supplier)}` : ''}${m.by ? ` · โดย ${esc(m.by)}` : ''}</li>`).join('')}</ul></li>`).join('')}</ul>`,
    onOk: async () => resolve(true),
    onCancel: () => resolve(false),
  }));
}

function itemForm(item) {
  // พัสดุใหม่: ระบบตั้งรหัสถัดไปให้เอง (เช่น NSO-302) เจ้าหน้าที่ไม่ต้องกรอก
  const nextCode = BorrowCore.nextItemCode(state.db.items);
  const unit = item?.unit || 'ชิ้น';
  const body = openModal(item ? 'แก้ไขข้อมูลพัสดุ' : 'เพิ่มพัสดุใหม่', `
    <form id="item-form" class="fields">
      ${oldServerNote()}
      ${item
        ? `<label class="field">รหัสพัสดุ <span class="req">*</span><input name="code" required value="${esc(item.code)}"></label>`
        : `<label class="field">รหัสพัสดุ <span class="hint">(ระบบตั้งให้อัตโนมัติ)</span><input value="${esc(nextCode)}" readonly class="auto-code" tabindex="-1" aria-readonly="true"></label>`}
      <label class="field">หมวดหมู่<select name="category">${options(state.db.categories, item?.category, '- ไม่ระบุ -')}</select></label>
      <label class="field full">ชื่อพัสดุ <span class="req">*</span><input name="name" required value="${esc(item?.name)}" autocomplete="off">
        <span class="hint warn-t sim-hint" id="sim-hint" hidden></span></label>
      ${masterField('units', 'unit', { label: 'หน่วยนับ', selected: unit, cls: '' })}
      <label class="field">ราคาต่อหน่วย (บาท) <span class="hint" id="price-unit">ต่อ 1 ${esc(unit)}</span>
        <input name="price" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="${item?.price > 0 ? item.price : ''}"></label>
      <fieldset class="pack-box full">
        <legend>${ICON.box} ขนาดบรรจุ <span class="pack-auto" id="pk-auto" hidden>อ่านจากชื่อให้แล้ว</span></legend>
        <div class="pack-row"><b>1 <span id="pk-u">${esc(unit)}</span> =</b>
          <input name="pack_qty" type="number" min="0" step="1" inputmode="numeric" aria-label="จำนวนต่อ 1 หน่วยนับ" placeholder="เช่น 100" value="${item && item.pack_qty !== '' ? item.pack_qty || '' : ''}">
          <input name="pack_unit" list="pk-units" aria-label="หน่วยย่อย" placeholder="ชิ้น" value="${esc(item?.pack_unit || '')}" autocomplete="off"></div>
        <datalist id="pk-units">${PACK_UNITS.map((u) => `<option value="${u}"></option>`).join('')}</datalist>
        <p class="muted small">เว้นว่างถ้าพัสดุนับเป็นชิ้นอยู่แล้ว · ใส่ 0 = ไม่มีขนาดบรรจุ · สต็อกและราคายังนับเป็นหน่วยนับเดิม</p>
        <div class="pack-preview" id="pk-prev"></div>
      </fieldset>
      ${item && item.pack_qty > 1 ? `<div class="pack-convert full">
        <span>แผนกเบิกทีละ${esc(packUnit(item))}เป็นประจำ? เปลี่ยนให้รายการนี้นับเป็น${esc(packUnit(item))}ทั้งรายการ: ${fmtNum(item.available_qty)} ${esc(item.unit)} → ${fmtNum(item.available_qty * item.pack_qty)} ${esc(packUnit(item))}${item.price > 0 ? ` · ${fmtMoney(item.price)} → ${fmtMoney(item.price / item.pack_qty)} บาท/${esc(packUnit(item))}` : ''}</span>
        <button type="button" class="btn sm" id="pk-convert">เปลี่ยนเป็นนับเป็น${esc(packUnit(item))}…</button></div>` : ''}
      ${item ? `<label class="field">จำนวนคงเหลือ <span class="hint">(แก้ได้เลย ติดลบได้)</span><input name="available_qty" type="number" step="1" value="${item.available_qty}"></label>` : ''}
      <label class="field">จุดสั่งซื้อขั้นต่ำ <span class="hint">(เตือนเมื่อคงเหลือ ≤)</span><input name="min_qty" type="number" min="0" value="${item?.min_qty ?? 0}"></label>
      ${item ? '' : '<label class="field">จำนวนเริ่มต้น<input name="initial_qty" type="number" min="0" value="0"></label>'}
      ${masterField('locations', 'location', { label: 'สถานที่เก็บ', selected: item?.location, blank: '- ไม่ระบุ -', cls: item ? '' : 'full' })}
      ${item ? `<label class="check full"><input type="checkbox" name="active" ${item.active ? 'checked' : ''}> เปิดใช้งาน (ให้เบิกได้)</label>`
        : `<p class="form-sec full">รับเข้าครั้งแรก <span class="hint">(ใส่เมื่อมีจำนวนเริ่มต้น · วันที่ย้อนหลังได้)</span></p>${lotFields({ date: true })}`}
      <div class="actions full"><button class="btn primary lg">บันทึก</button></div>
    </form>`);
  const form = $('#item-form', body);
  bindMasterFields(form);
  if (!item) bindLotFields(form);
  // ราคาต่อหน่วยตามหน่วยนับที่เลือก
  form.unit.addEventListener('change', () => { if (form.unit.value !== ADD_NEW) $('#price-unit', form).textContent = 'ต่อ 1 ' + form.unit.value; drawPack(); });
  // ขนาดบรรจุ: เดาจากชื่อให้ (จนกว่าจะพิมพ์เอง) · ตัวอย่างที่ผู้เบิกจะเห็น
  let packTyped = !!(item && item.pack_qty !== '' && !(item.pack_qty > 0 && sameGuess()));
  function sameGuess() { const g = BorrowCore.guessPack(item); return g && g.qty === item.pack_qty && g.unit === item.pack_unit; }
  function drawPack() {
    const u = form.unit.value === ADD_NEW ? unit : form.unit.value;
    $('#pk-u', form).textContent = u;
    if (!packTyped) {
      const g = BorrowCore.guessPack({ name: form.name.value, unit: u });
      form.pack_qty.value = g ? g.qty : (item && item.pack_qty > 0 && !sameGuess() ? item.pack_qty : '');
      if (g) form.pack_unit.value = g.unit;
      $('#pk-auto', form).hidden = !g;
    }
    const q = Math.floor(Number(form.pack_qty.value) || 0);
    const pu = form.pack_unit.value.trim() || 'ชิ้น';
    const price = Number(form.price.value) || 0;
    const fake = { unit: u, pack_qty: q, pack_unit: pu };
    $('#pk-prev', form).innerHTML = q > 0 ? `<span class="muted small">ผู้เบิกจะเห็น</span> ${packChip(fake)} · เบิก 2 ${esc(u)} <b class="pcs">= ${esc(pcsText(fake, 2))}</b>${price > 0 && q > 1 ? ` · ≈ ${fmtMoney(price / q)} บาท/${esc(pu)}` : ''}` : '';
  }
  form.name.addEventListener('input', drawPack);
  // พิมพ์ชื่อแล้วมีชื่อคล้ายของเดิม: เตือนใต้ช่องชื่อ (ตอนบันทึกจะถามอีกครั้ง)
  let simT = 0;
  form.name.addEventListener('input', () => {
    clearTimeout(simT);
    simT = setTimeout(() => {
      const sim = BorrowCore.similarItems(state.db, form.name.value, item?.id || 0, 3);
      const h = $('#sim-hint', form);
      h.hidden = !sim.length;
      h.innerHTML = sim.length ? `${ICON.warn} มีชื่อคล้ายกันแล้ว: ${sim.map((x) => `<b>${esc(x.name)}</b> (${esc(x.code)})`).join(', ')}` : '';
    }, 250);
  });
  form.price.addEventListener('input', drawPack);
  ['pack_qty', 'pack_unit'].forEach((n) => form[n].addEventListener('input', () => { packTyped = true; $('#pk-auto', form).hidden = true; drawPack(); }));
  drawPack();
  $('#pk-convert', form)?.addEventListener('click', () => convertPiecesAsk(item));
  form.addEventListener('submit', safe(async (e) => {
    e.preventDefault();
    const data = formValues(form);
    if (!data.unit) { form.unit.focus(); throw new Error('กรุณาเลือกหน่วยนับ'); }
    if (state.oldServer && Number(data.price) > 0) throw new Error(OLD_SERVER_MSG); // เวอร์ชันเก่าไม่เก็บราคา
    // ขนาดบรรจุ: ช่องว่างของรายการที่ยังไม่เคยตั้ง = ยังไม่ตั้ง (ไม่ส่ง) · ว่างของรายการที่เคยตั้ง = ลบออก
    if (String(data.pack_qty).trim() === '' && (!item || item.pack_qty === '')) { delete data.pack_qty; delete data.pack_unit; }
    else if (state.noPack && Number(data.pack_qty) > 0) throw new Error(PACK_OLD_MSG);
    if (item) {
      data.id = item.id;
      data.active = form.active.checked;
      // ส่งยอดคงเหลือเฉพาะเมื่อแก้ (ไม่ทับยอดที่เพิ่งเปลี่ยนจากการเบิกของคนอื่น)
      if (String(data.available_qty).trim() === String(item.available_qty)) delete data.available_qty;
    }
    else {
      Object.assign(data, lotData(form));
      // Apps Script เวอร์ชันเก่ายังต้องการรหัส: ส่งรหัสที่คำนวณไว้ให้ (เวอร์ชันใหม่ตั้งให้เองที่เซิร์ฟเวอร์ ไม่ชนกันแม้เพิ่มพร้อมกัน)
      if (state.oldServer) data.code = nextCode;
      // ชื่อคล้ายของเดิม: ใช้อันเดิม (รับเข้าจำนวนที่ใส่ไว้ให้เลย) หรือเพิ่มใหม่
      const pick = await askSimilar(data.name);
      if (pick === null) return;
      if (pick !== 'new') {
        const old = itemById(pick);
        const q = Math.floor(Number(data.initial_qty) || 0);
        if (q > 0) stockForm(old, 'receive', { qty: q, price: data.price, lot: data });
        else showItem(old.id);
        toast(`ใช้รายการเดิม: ${old.code} ${old.name}${old.active ? '' : ' (ซ่อนอยู่ — เปิดใช้งานได้ที่ แก้ไข)'}`);
        return;
      }
    }
    const id = await store.act('saveItem', data, {
      done: (id) => (item ? ['บันทึกข้อมูลพัสดุเรียบร้อย', data.name] : ['เพิ่มพัสดุใหม่เรียบร้อย', `${itemById(id)?.code || ''} · ${data.name}`]),
    });
    refresh();
    showItem(id);
  }));
}

// เปลี่ยนพัสดุให้นับเป็นหน่วยย่อยทั้งรายการ (เช่น กล่อง → ชิ้น) มีป๊อปอัปสรุปให้ยืนยันก่อน
function convertPiecesAsk(item) {
  const n = item.pack_qty, pu = packUnit(item);
  confirmBox({
    title: `เปลี่ยน "${item.name}" ให้นับเป็น${pu}?`,
    tone: 'primary',
    icon: ICON.box,
    ok: `เปลี่ยนเป็นนับเป็น${pu}`,
    html: `<ul class="conv-list">
        <li>คงเหลือ <b>${fmtNum(item.available_qty)} ${esc(item.unit)}</b> → <b>${fmtNum(item.available_qty * n)} ${esc(pu)}</b></li>
        ${item.price > 0 ? `<li>ราคา <b>${fmtMoney(item.price)}</b> → <b>${fmtMoney(item.price / n)}</b> บาท/${esc(pu)}</li>` : ''}
        <li>จุดสั่งซื้อขั้นต่ำ ${fmtNum(item.min_qty)} → ${fmtNum(item.min_qty * n)} ${esc(pu)}</li>
        <li>ประวัติสต็อกและใบเบิกเดิมแปลงตาม มูลค่าเท่าเดิม</li></ul>
      <p class="muted small">ผู้เบิกจะเบิกเป็น${esc(pu)} · รายงานบัญชีวัสดุรายการนี้จะนับเป็น${esc(pu)} · เปลี่ยนกลับต้องแก้เอง</p>`,
    onOk: async () => {
      if (state.noPack) throw new Error(PACK_OLD_MSG);
      await store.act('convertToPieces', { item_id: item.id }, { busy: ['กำลังเปลี่ยนหน่วยนับ', item.name], done: () => ['เปลี่ยนหน่วยนับเรียบร้อย', `${item.name} · นับเป็น${pu}แล้ว`] });
      refresh();
      showItem(item.id);
    },
  });
}

// ตั้งขนาดบรรจุหลายรายการ: พัสดุที่นับเป็นกล่อง โหล แพ็ค ฯลฯ · Enter ไปช่องถัดไป · บันทึกเฉพาะที่แก้
function packListForm() {
  // ดึงใหม่ทุกครั้งที่วาด (หลังบันทึก ข้อมูลพัสดุเป็นชุดใหม่)
  const poolOf = () => itemsView().filter((i) => i.active && (BIG_UNITS.includes(i.unit) || i.pack_qty > 0));
  const edits = new Map(); // item_id → { qty, unit }
  let tab = poolOf().some(needsPack) ? 'need' : 'all';
  const val = (i) => edits.get(i.id) || { qty: i.pack_qty === '' ? '' : String(i.pack_qty), unit: i.pack_unit || '' };
  const body = openModal('ขนาดบรรจุ', `
    <p class="muted small">พัสดุที่นับเป็นกล่อง โหล แพ็ค ฯลฯ ใส่ว่า 1 หน่วยมีกี่ชิ้น ผู้เบิกจะเห็นในหน้าเบิกทันที · ใส่ 0 = ไม่มีขนาดบรรจุ · ช่องที่ไม่แก้จะไม่เปลี่ยน</p>
    <div class="sub-card pk-progress" id="pk-progress"></div>
    <div class="toolbar">
      <div class="segmented" id="pk-tabs"><button type="button" data-t="need">ยังขาด</button><button type="button" data-t="done">ใส่แล้ว</button><button type="button" data-t="all">ทั้งหมด</button></div>
      <div class="search">${ICON.search}<input type="search" id="pk-q" placeholder="ค้นหาชื่อหรือรหัส"></div>
    </div>
    <datalist id="pkl-units">${PACK_UNITS.map((u) => `<option value="${u}"></option>`).join('')}</datalist>
    <ul class="pk-list" id="pk-list"></ul>
    <div class="actions"><span class="muted small">กด Enter ไปช่องถัดไป</span><span class="spacer"></span><button type="button" class="btn primary lg" id="pk-save" disabled>บันทึก</button></div>`, { wide: true });
  const isDone = (i) => { const v = val(i); return v.qty !== ''; };
  const draw = () => {
    const pool = poolOf();
    const done = pool.filter(isDone).length;
    $('#pk-progress', body).innerHTML = `<div class="pk-prog-top"><b>ใส่แล้ว ${fmtNum(done)} จาก ${fmtNum(pool.length)} รายการ</b><span class="muted small">ยังขาด ${fmtNum(pool.length - done)}</span></div>
      <div class="bar pk-bar"><span style="width:${pool.length ? (done / pool.length) * 100 : 0}%"></span></div>`;
    $$('#pk-tabs button', body).forEach((b) => b.classList.toggle('active', b.dataset.t === tab));
    const q = $('#pk-q', body).value.trim().toLowerCase();
    const list = pool.filter((i) => (tab === 'all' || (tab === 'need') !== isDone(i) || edits.has(i.id)) && (!q || (i.name + ' ' + i.code).toLowerCase().includes(q)));
    $('#pk-list', body).innerHTML = list.map((i) => {
      const v = val(i);
      return `<li data-id="${i.id}">
        <div class="pk-name"><b>${esc(i.name)}</b><span class="muted small">${esc(i.code)} · นับเป็น ${esc(i.unit)}</span></div>
        <div class="pack-row"><b>1 ${esc(i.unit)} =</b>
          <input data-k="qty" type="number" min="0" step="1" inputmode="numeric" aria-label="จำนวนต่อ 1 ${esc(i.unit)}" placeholder="?" value="${esc(v.qty)}">
          <input data-k="unit" list="pkl-units" aria-label="หน่วยย่อย" placeholder="ชิ้น" value="${esc(v.unit)}" autocomplete="off"></div>
      </li>`;
    }).join('') || `<li class="empty">${tab === 'need' ? 'ใส่ครบทุกรายการแล้ว' : 'ไม่พบรายการ'}</li>`;
    $('#pk-save', body).disabled = !edits.size;
    $('#pk-save', body).textContent = edits.size ? `บันทึก ${fmtNum(edits.size)} รายการ` : 'บันทึก';
  };
  $('#pk-list', body).addEventListener('input', (e) => {
    const inp = e.target.closest('[data-k]');
    const li = inp?.closest('li[data-id]');
    if (!li) return;
    const i = itemById(li.dataset.id);
    const v = { ...val(i), [inp.dataset.k]: inp.value.trim() };
    const orig = { qty: i.pack_qty === '' ? '' : String(i.pack_qty), unit: i.pack_unit || '' };
    if (v.qty === orig.qty && (v.unit || '') === orig.unit) edits.delete(i.id); else edits.set(i.id, v);
    $('#pk-save', body).disabled = !edits.size;
    $('#pk-save', body).textContent = edits.size ? `บันทึก ${fmtNum(edits.size)} รายการ` : 'บันทึก';
  });
  $('#pk-list', body).addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.matches('[data-k="qty"]')) return;
    e.preventDefault();
    const all = $$('#pk-list [data-k="qty"]', body);
    all[all.indexOf(e.target) + 1]?.focus();
  });
  $('#pk-tabs', body).addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; draw(); } });
  $('#pk-q', body).addEventListener('input', draw);
  $('#pk-save', body).addEventListener('click', safe(async () => {
    const items = [...edits].map(([id, v]) => {
      const n = v.qty === '' ? 0 : Number(v.qty);
      if (!(n >= 0) || n % 1) { throw new Error(`ขนาดบรรจุของ "${itemById(id).name}" ต้องเป็นจำนวนเต็ม`); }
      return { item_id: id, pack_qty: n, pack_unit: v.unit || 'ชิ้น' };
    });
    if (state.noPack) throw new Error(PACK_OLD_MSG);
    await store.act('setPacks', { items }, { busy: ['กำลังบันทึกขนาดบรรจุ', `${items.length} รายการ`], done: (n) => ['บันทึกขนาดบรรจุเรียบร้อย', `${n} รายการ · ผู้เบิกเห็นในหน้าเบิกแล้ว`] });
    edits.clear();
    refresh();
    draw();
  }));
  draw();
  $('#pk-list [data-k="qty"]', body)?.focus();
}

// แก้ยอดคงเหลือหลายรายการพร้อมกัน (เหมือนกรอกในตาราง): พิมพ์ยอดใหม่ เว้นว่าง = ไม่เปลี่ยน · Enter ไปช่องถัดไป
function bulkStockForm() {
  const edits = new Map(); // item_id → ยอดใหม่
  const items = itemsView();
  const cats = [...new Set(items.map((i) => i.category).filter(Boolean))];
  const locs = [...new Set(items.map((i) => i.location).filter(Boolean))];
  const body = openModal('แก้ยอดคงเหลือ', `
    <p class="muted small">พิมพ์ยอดคงเหลือใหม่ของรายการที่ต้องการ (ติดลบได้) ช่องที่เว้นว่างไว้จะไม่เปลี่ยน · กด Enter เพื่อไปรายการถัดไป ·
      ทุกการแก้บันทึกในประวัติสต็อกว่า "ปรับปรุงยอด"</p>
    <div class="toolbar bulk-tools">
      <div class="search">${ICON.search}<input type="search" id="bk-q" placeholder="ค้นหาชื่อหรือรหัส"></div>
      <select id="bk-cat" style="width:auto"><option value="">ทุกหมวดหมู่</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
      <select id="bk-loc" style="width:auto"><option value="">ทุกสถานที่เก็บ</option>${locs.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
      <label class="check"><input type="checkbox" id="bk-only"> เฉพาะที่แก้</label>
    </div>
    <div class="sub-card table-wrap bulk-wrap"><table class="bulk-table">
      <thead><tr><th>พัสดุ</th><th class="num">ในระบบ</th><th class="num">ยอดใหม่</th><th class="num">ต่าง</th></tr></thead>
      <tbody id="bk-body"></tbody>
    </table></div>
    <div class="bulk-foot">
      <input id="bk-note" placeholder="หมายเหตุ เช่น ตรวจนับสิ้นเดือน ต.ค." aria-label="หมายเหตุ">
      <span class="muted small" id="bk-count">ยังไม่ได้แก้</span>
      <button class="btn primary lg" id="bk-save" disabled>บันทึก</button>
    </div>`, { wide: true });
  const diffCell = (i, v) => {
    if (v === undefined || v === '') return '';
    const d = Number(v) - i.available_qty;
    return d ? `<span class="${d > 0 ? 'pos' : 'neg'}">${d > 0 ? '+' : ''}${fmtNum(d)}</span>` : '<span class="muted">0</span>';
  };
  const count = () => {
    const n = [...edits].filter(([id, v]) => v !== '' && Number(v) !== itemById(id).available_qty).length;
    $('#bk-count', body).textContent = n ? `แก้ ${fmtNum(n)} รายการ` : 'ยังไม่ได้แก้';
    $('#bk-save', body).disabled = !n;
  };
  const draw = () => {
    const q = $('#bk-q', body).value.trim().toLowerCase();
    const cat = $('#bk-cat', body).value, loc = $('#bk-loc', body).value, only = $('#bk-only', body).checked;
    const rows = items.filter((i) => (!q || (i.name + ' ' + i.code).toLowerCase().includes(q)) && (!cat || i.category === cat) &&
      (!loc || i.location === loc) && (!only || (edits.has(i.id) && edits.get(i.id) !== '' && Number(edits.get(i.id)) !== i.available_qty)));
    $('#bk-body', body).innerHTML = rows.map((i) => {
      const v = edits.get(i.id);
      return `<tr class="${v !== undefined && v !== '' && Number(v) !== i.available_qty ? 'changed' : ''}">
        <td>${esc(i.name)}<div class="muted small">${esc(i.code)}${i.location ? ' · ' + esc(i.location) : ''}</div></td>
        <td class="num">${fmtNum(i.available_qty)} <span class="muted small">${esc(i.unit)}</span></td>
        <td class="num"><input type="number" step="1" class="bk-in" data-id="${i.id}" value="${v ?? ''}" placeholder="${i.available_qty}" aria-label="ยอดใหม่ของ ${esc(i.name)}"></td>
        <td class="num bk-diff">${diffCell(i, v)}</td></tr>`;
    }).join('') || '<tr><td colspan="4" class="empty">ไม่พบรายการ</td></tr>';
  };
  $('#bk-body', body).addEventListener('input', (e) => {
    const inp = e.target.closest('.bk-in');
    if (!inp) return;
    const i = itemById(inp.dataset.id);
    edits.set(i.id, inp.value.trim());
    inp.closest('tr').classList.toggle('changed', inp.value !== '' && Number(inp.value) !== i.available_qty);
    $('.bk-diff', inp.closest('tr')).innerHTML = diffCell(i, inp.value.trim());
    count();
  });
  $('#bk-body', body).addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.matches('.bk-in')) return;
    e.preventDefault();
    const all = $$('.bk-in', body);
    all[all.indexOf(e.target) + 1]?.focus();
  });
  ['#bk-q', '#bk-cat', '#bk-loc', '#bk-only'].forEach((s) => $(s, body).addEventListener(s === '#bk-q' ? 'input' : 'change', draw));
  $('#bk-save', body).addEventListener('click', safe(async () => {
    const list = [...edits].filter(([id, v]) => v !== '' && Number(v) !== itemById(id).available_qty).map(([item_id, qty]) => ({ item_id, qty: Number(qty) }));
    if (list.some((x) => !Number.isInteger(x.qty))) throw new Error('ยอดคงเหลือต้องเป็นจำนวนเต็ม');
    await store.act('setStock', { items: list, note: $('#bk-note', body).value.trim() }, { done: (n) => ['แก้ยอดคงเหลือเรียบร้อย', `${fmtNum(n)} รายการ · บันทึกในประวัติสต็อกแล้ว`] });
    closeModal();
    refresh();
  }));
  draw();
}

function stockForm(item, type, pre = {}) {
  const titles = { receive: 'รับเข้าสต็อก', adjust: 'ตรวจนับ / ปรับยอดคงเหลือ', lost: 'ตัดชำรุด / สูญหาย' };
  const field = type === 'adjust'
    ? `<label class="field full">ยอดคงเหลือใหม่ / ที่นับได้จริง (${esc(item.unit)}) <span class="hint">(ใส่ได้ทุกจำนวน ติดลบได้)</span><input name="counted_qty" type="number" step="1" required value="${item.available_qty}"></label>
       <p class="muted small full">ยอดในระบบ ${fmtNum(item.available_qty)} ${esc(item.unit)}</p>`
    : `<label class="field full">จำนวน (${esc(item.unit)})<input name="qty" type="number" min="1" required></label>`;
  const body = openModal(`${titles[type]} · ${item.name}`, `
    <form id="stock-form" class="fields">
      ${field}
      ${type === 'receive' ? `<label class="field full">ราคาต่อหน่วยของล็อตนี้ (บาท) <span class="hint">(ไม่ใส่ = ราคาปัจจุบัน ${item.price > 0 ? fmtMoney(item.price) : '0.00'} บาท / ${esc(item.unit)})</span>
        <input name="price" type="number" min="0" step="0.01" inputmode="decimal" placeholder="${item.price > 0 ? item.price : '0.00'}"></label>
        <label class="field full">ประเภทการรับเข้า<select name="receive_kind">${Object.entries(BorrowCore.RECEIVE_KIND).filter(([k]) => k !== 'void').map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
          <span class="hint">ยอดยกมาจากปีก่อน / ของคืน เลือกให้ตรง จะไม่ไปปนกับยอดรับจากใบส่งของในรายงาน</span></label>${lotFields({ date: true })}` : ''}
      <label class="field full">หมายเหตุ${type === 'receive' ? '' : ' / เลขที่เอกสาร'}<input name="note"></label>
      <div class="actions full"><button class="btn primary lg">บันทึก</button></div>
    </form>`);
  const form = $('#stock-form', body);
  bindMasterFields(form);
  if (type === 'receive') bindLotFields(form);
  // มาจากฟอร์มเพิ่มพัสดุ (เลือกใช้รายการเดิม): ใส่จำนวน ราคา และข้อมูลล็อตที่กรอกไว้ให้
  if (pre.qty && form.qty) form.qty.value = pre.qty;
  if (pre.price && form.price) form.price.value = pre.price;
  if (pre.lot && type === 'receive') {
    if (pre.lot.supplier) form.supplier.innerHTML = masterOptions('suppliers', pre.lot.supplier, '- ไม่ระบุ -');
    if (pre.lot.date) form.date.value = thDate(pre.lot.date);
    if (pre.lot.expiry_date) form.expiry_date.value = thDate(pre.lot.expiry_date);
    if (pre.lot.delivery_no) form.delivery_no.value = pre.lot.delivery_no;
  }
  form.addEventListener('submit', safe(async (e) => {
    e.preventDefault();
    const data = { ...formValues(form), item_id: item.id, type, ...(type === 'receive' ? lotData(form) : {}) };
    if (type === 'receive' && !(await askNearReceipts([{ item, qty: Number(data.qty), date: data.date, delivery_no: data.delivery_no }]))) return;
    await store.act('stock', data, {
      done: () => [{ receive: 'รับเข้าสต็อกเรียบร้อย', adjust: 'ปรับยอดตามที่นับได้เรียบร้อย', lost: 'ตัดชำรุด/สูญหายเรียบร้อย' }[type],
        `${item.name} · คงเหลือ ${fmtNum(itemById(item.id)?.available_qty)} ${item.unit}`],
    });
    refresh();
    showItem(item.id);
  }));
}

// ===================== Requests (history) =====================
// ช่วงเวลา: ทุกเดือน / วันนี้ / เลือกเดือน (YYYY-MM)
// ===================== ติ๊ก "รับของ/เซ็นเอกสารแล้ว" (เจ้าหน้าที่) =====================
// กดแล้วเปลี่ยนทันที (ไม่ต้องรอ) แล้วบันทึกลงชีตเบื้องหลังทีละรายการตามลำดับ · บันทึกไม่สำเร็จ = กลับเป็นค่าเดิม
let redrawRequests = null;
const rcv = { chain: Promise.resolve(), pending: new Map() };
const rcvText = (r) => (r.received_at ? `รับของ/เซ็นแล้ว ${fmtDateTime(r.received_at)}${r.received_by ? ` · ติ๊กโดย ${r.received_by}` : ''}` : 'ยังไม่รับของ/ยังไม่เซ็น');
function rcvButton(r, big = false) {
  const on = !!r.received_at;
  return `<button type="button" class="rcv-check${on ? ' on' : ''}${big ? ' big' : ''}" data-stop data-rcv="${r.id}" aria-pressed="${on}"
    aria-label="${on ? 'ยกเลิกเครื่องหมายรับของแล้ว' : 'ทำเครื่องหมายว่ารับของ/เซ็นแล้ว'} ${esc(r.request_no)}" title="${esc(rcvText(r))}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2Z"/></svg></button>`;
}
// ข้อมูลชุดใหม่จากชีต (ระหว่างที่ยังบันทึกไม่เสร็จ) ใส่เครื่องหมายที่เพิ่งกดกลับเข้าไป
function applyPendingReceived() {
  if (!rcv.pending.size) return;
  rcv.pending.forEach((v, id) => { const r = state.db.requests.find((x) => x.id === id); if (r) { r.received_at = v; r.received_by = v ? state.me?.name || '' : ''; } });
  rvCache.db = null;
}
function redrawReceived(id) {
  rvCache.db = null;
  lastSnapshot = JSON.stringify(state.db);
  if (currentRoute() === 'requests') redrawRequests?.();
  if (currentRoute() === 'today') redrawToday?.();
  const r = state.db.requests.find((x) => x.id === id);
  $$(`.rcv-detail[data-rcv-box="${id}"]`).forEach((box) => { box.outerHTML = r ? rcvDetail(r) : ''; });
}
function setReceived(id, on) {
  const r = state.db.requests.find((x) => x.id === id);
  if (!r) return;
  if (state.noRcv) { toast('Apps Script ยังเป็นเวอร์ชันเก่า: วาง AllInOne.gs ล่าสุด แล้ว Deploy → New version ก่อน', true); return; }
  const prev = r.received_at, prevBy = r.received_by;
  r.received_at = on ? nowStamp() : '';
  r.received_by = on ? state.me?.name || '' : '';
  rcv.pending.set(id, r.received_at);
  redrawReceived(id);
  if (on) navigator.vibrate?.(12);
  rcv.chain = rcv.chain.then(async () => {
    const mine = rcv.pending.get(id);
    try {
      await store.act('markReceived', { id, received: on }, { quiet: true });
      if (rcv.pending.get(id) === mine) rcv.pending.delete(id);
    } catch (e) {
      rcv.pending.delete(id);
      const x = state.db.requests.find((q) => q.id === id);
      if (x) { x.received_at = prev; x.received_by = prevBy; }
      toast(`บันทึกเครื่องหมายไม่สำเร็จ: ${e.message}`, true);
    }
    applyPendingReceived();
    redrawReceived(id);
  });
}
// ช่องสถานะในหน้ารายละเอียดใบเบิก
function rcvDetail(r) {
  return `<div class="rcv-detail${r.received_at ? ' on' : ''}" data-rcv-box="${r.id}">${rcvButton(r, true)}
    <div><b>${r.received_at ? 'รับของ/เซ็นเอกสารแล้ว' : 'ยังไม่ได้ทำเครื่องหมายว่ารับของ'}</b>
      <span class="muted small">${r.received_at ? fmtDateTime(r.received_at) + (r.received_by ? ` · ${byTag(r.received_by, 'ติ๊กโดย')}` : '') + ' · กดอีกครั้งเพื่อยกเลิก' : 'กดเมื่อผู้เบิกรับของและเซ็นใบเบิกแล้ว'}</span></div></div>`;
}
// ===================== ขั้นการจัดของ (เจ้าหน้าที่): เริ่มจัด → พร้อมรับ · ผู้เบิกเห็นในหน้าเช็คตั๋ว =====================
const stageOf = (r) => BorrowCore.requestStage(r).stage;
const TO_PREP = ['sent', 'printed', 'preparing'];
function stagePill(r) {
  const st = stageOf(r);
  if (st === 'sent' || st === 'received') return '';
  return `<span class="pill stage-pill st-${st}">${esc(BorrowCore.STAGE[st])}</span>`;
}
function stageButtons(r, cls = 'sm') {
  if (r.received_at) return '';
  const st = stageOf(r);
  const b = (stage, label, primary) => `<button type="button" class="btn ${cls}${primary ? ' primary' : ''}" data-stop data-stage="${stage}" data-stage-id="${r.id}">${label}</button>`;
  if (st === 'arrived') return r.prep === 'ready' ? '' : b('ready', 'พร้อมรับ', true);
  if (r.prep === 'ready') return b('', 'ยกเลิกพร้อมรับ');
  if (r.prep === 'preparing') return b('ready', 'พร้อมรับ', true) + b('', 'ยกเลิก');
  return b('preparing', 'เริ่มจัด', true) + b('ready', 'พร้อมรับ');
}
function stageDetail(r) {
  if (r.received_at) return '';
  const st = stageOf(r);
  const note = { sent: 'ยังไม่เริ่มจัดของ', printed: 'พิมพ์ใบเบิกแล้ว ยังไม่เริ่มจัดของ', preparing: 'กำลังจัดของ', ready: 'จัดของเสร็จ พร้อมให้ผู้เบิกมารับ', arrived: 'ผู้เบิกมาถึงห้องพัสดุแล้ว' }[st];
  const when = st === 'arrived' ? r.arrived_at : r.prep ? r.prep_at : r.printed_at;
  return `<div class="stage-detail" data-stage-box="${r.id}">
    <div><b>${esc(note)}</b><span class="muted small">${when ? fmtDateTime(when) + (r.prep && r.prep_by ? ` · ${esc(r.prep_by)}` : '') : 'ผู้เบิกเห็นขั้นนี้ในหน้า "เช็คตั๋ว"'}</span></div>
    <div class="stage-btns">${stageButtons(r, '')}</div></div>`;
}
const stg = { chain: Promise.resolve() };
function setStage(id, stage) {
  const r = state.db.requests.find((x) => x.id === id);
  if (!r) return;
  if (state.noStage) { toast('Apps Script ยังเป็นเวอร์ชันเก่า: วาง AllInOne.gs ล่าสุด แล้ว Deploy → New version ก่อน', true); return; }
  const prev = [r.prep, r.prep_at, r.prep_by];
  r.prep = stage;
  r.prep_at = stage ? nowStamp() : '';
  r.prep_by = stage ? state.me?.name || '' : '';
  redrawStage(id);
  navigator.vibrate?.(12);
  stg.chain = stg.chain.then(async () => {
    try {
      await store.act('setStage', { ids: [id], stage }, { quiet: true });
    } catch (e) {
      const x = state.db.requests.find((q) => q.id === id);
      if (x) [x.prep, x.prep_at, x.prep_by] = prev;
      toast(`บันทึกสถานะไม่สำเร็จ: ${e.message}`, true);
    }
    redrawStage(id);
  });
}
function redrawStage(id) {
  rvCache.db = null;
  lastSnapshot = JSON.stringify(state.db);
  if (currentRoute() === 'requests') redrawRequests?.();
  if (currentRoute() === 'today') redrawToday?.();
  const r = state.db.requests.find((x) => x.id === id);
  $$(`.stage-detail[data-stage-box="${id}"]`).forEach((box) => { box.outerHTML = r ? stageDetail(r) : ''; });
}
let redrawToday = null;
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-stage-id]');
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  setStage(Number(b.dataset.stageId), b.dataset.stage);
}, true);

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-rcv]');
  if (!b) return;
  e.preventDefault();
  const id = Number(b.dataset.rcv);
  const r = state.db.requests.find((x) => x.id === id);
  if (r) setReceived(id, !r.received_at);
});

function renderRequests(page) {
  const params = hashParams();
  const thisMonth = today().slice(0, 7);
  let when = params.get('m') || (params.get('tab') === 'today' ? 'today' : params.get('tab') === 'month' ? thisMonth : '');
  let dept = params.get('dept') || '';
  const counts = {};
  state.db.requests.forEach((r) => { const m = r.created_at.slice(0, 7); counts[m] = (counts[m] || 0) + 1; });
  const months = [...new Set([thisMonth, ...Object.keys(counts), ...(/^\d{4}-\d{2}$/.test(when) ? [when] : [])])].sort().reverse();
  const dn = {};
  state.db.requests.forEach((r) => { dn[r.department] = (dn[r.department] || 0) + 1; });
  const depts = [...new Set([...state.db.departments.map((d) => d.name), ...Object.keys(dn)].filter(Boolean))]
    .map((d, i) => [d, i]).sort((a, b) => (dn[b[0]] || 0) - (dn[a[0]] || 0) || a[1] - b[1]).map((x) => x[0]);
  page.insertAdjacentHTML('beforeend', `
    <div class="page-head-row">
      <div class="page-head"><h1>ใบเบิก</h1><p class="lead">ดูใบเบิกย้อนหลัง ติ๊กรับของ/เซ็นแล้ว ดาวน์โหลดใบเบิกเป็น PDF หรือลบใบที่บันทึกผิด</p></div>
      <div class="head-actions">
        <button class="btn" id="r-export">${IC_DL}ส่งออก CSV</button>
        <button class="btn primary" data-monthly id="r-monthly">${ICON.doc} สรุปรายงาน (PDF)</button>
      </div>
    </div>
    <div class="v2-bar">
      <div class="search">${ICON.search}<input type="search" id="r-q" placeholder="ค้นหาเลขที่ ชื่อผู้เบิก แผนก หรือพัสดุ"></div>
      <div class="segmented" id="r-rcv" role="group" aria-label="สถานะรับของ">
        <button type="button" data-v="">ทั้งหมด</button><button type="button" data-v="prep">ต้องจัด<span class="seg-count" id="r-rcv-prep"></span></button><button type="button" data-v="no">ยังไม่รับ<span class="seg-count" id="r-rcv-no"></span></button><button type="button" data-v="yes">รับแล้ว</button>
      </div>
    </div>
    <div class="v2-bar chips-bar">
      <div class="chips" id="r-when" role="group" aria-label="ช่วงเวลา">
        <button type="button" data-w="">ทุกวัน</button><button type="button" data-w="today">วันนี้</button>
        <label class="chip-select">${ICON.cal}<select id="r-month" aria-label="เลือกเดือน">
          <option value="">เลือกเดือน</option>
          ${months.map((m) => `<option value="${m}">${esc(PdfDoc.monthName(m))} (${fmtNum(counts[m] || 0)} ใบ)</option>`).join('')}
        </select></label>
      </div>
      <div class="chips scroll" id="r-dept" role="group" aria-label="หน่วยงาน">
        <button type="button" data-d="">ทุกหน่วยงาน</button>
        ${depts.map((d) => `<button type="button" data-d="${esc(d)}">${esc(d)}</button>`).join('')}
      </div>
    </div>
    <p class="muted small" id="r-sum"></p>
    <div id="req-body"></div>`);
  if (params.get('q')) $('#r-q').value = params.get('q');
  // มาจากการสแกน QR บนตั๋วเบิก: กรองใบนั้นแล้วเปิดรายละเอียด (ติ๊กรับของได้ทันที)
  const docNo = params.get('doc');
  if (docNo) {
    $('#r-q').value = docNo;
    const hit = state.db.requests.find((x) => x.request_no === docNo);
    if (hit) setTimeout(() => showRequest(hit.id), 350);
  }

  let rcvf = ['no', 'yes', 'prep'].includes(params.get('rcv')) ? params.get('rcv') : '';
  const rcvOk = (r) => (rcvf === 'prep' ? TO_PREP.includes(stageOf(r)) : (rcvf === 'yes') === !!r.received_at);
  const match = (r) => (!when || r.created_at.startsWith(when === 'today' ? today() : when)) && (!dept || r.department === dept);
  const filtered = (useRcv = true) => {
    const q = $('#r-q').value.trim().toLowerCase();
    return requestsView().filter((r) => match(r) && (!useRcv || !rcvf || rcvOk(r)) &&
      (!q || [r.request_no, r.borrower_name, r.department, r.item_summary].some((s) => s.toLowerCase().includes(q))));
  };
  const row = (r) => {
    const n = r.items.length;
    const status = r.received_at ? tag('good', 'รับแล้ว')
      : r.created_at.startsWith(today()) ? tag(Date.now() - parseStamp(r.created_at).getTime() > 30 * 60e3 ? 'warn' : 'info', `รอ ${waitText(r.created_at)}`)
      : tag('warn', 'ยังไม่รับ');
    return `<li><div class="row v2-row${r.received_at ? ' rcv-on' : ''}" data-request="${r.id}">
      ${rcvButton(r)}
      ${deptBadge(r.department)}
      <div class="row-body">
        <div class="row-title">${esc(r.borrower_name)}</div>
        <div class="row-sub">${esc(r.request_no)} · ${fmtTime(r.created_at)} · ${fmtNum(n)} รายการ${r.total ? ` · ฿${fmtMoney(r.total)}` : ''} ${stagePill(r)}</div>
        <div class="row-items">${esc(r.item_summary)}</div>
      </div>
      <div class="row-end">${status}</div>
    </div></li>`;
  };
  const draw = () => {
    const qs = new URLSearchParams();
    if (when === 'today') qs.set('tab', 'today'); else if (when) qs.set('m', when);
    if (rcvf) qs.set('rcv', rcvf);
    if (dept) qs.set('dept', dept);
    history.replaceState(null, '', `#/requests${qs.toString() ? '?' + qs : ''}`);
    $$('#r-rcv button').forEach((b) => b.classList.toggle('active', b.dataset.v === rcvf));
    $$('#r-when button').forEach((b) => b.classList.toggle('on', b.dataset.w === when));
    $('#r-month').value = /^\d{4}-\d{2}$/.test(when) ? when : '';
    $('#r-month').closest('.chip-select').classList.toggle('on', /^\d{4}-\d{2}$/.test(when));
    $$('#r-dept button').forEach((b) => b.classList.toggle('on', b.dataset.d === dept));
    const waiting = filtered(false).filter((r) => !r.received_at).length;
    $('#r-rcv-no').textContent = waiting ? ` ${fmtNum(waiting)}` : '';
    const toPrep = filtered(false).filter((r) => TO_PREP.includes(stageOf(r))).length;
    $('#r-rcv-prep').textContent = toPrep ? ` ${fmtNum(toPrep)}` : '';
    // สรุปรายเดือนเปิดที่เดือนที่เลือกไว้
    $('#r-monthly').dataset.month = /^\d{4}-\d{2}$/.test(when) ? when : when === 'today' ? thisMonth : '';
    const rows = filtered();
    const qty = rows.reduce((s, r) => s + r.items.reduce((n, l) => n + l.qty, 0), 0);
    const money = rows.reduce((s, r) => s + r.total, 0);
    $('#r-sum').textContent = `${fmtNum(rows.length)} ใบ · ${fmtNum(qty)} หน่วย${money ? ` · รวม ${fmtMoney(money)} บาท` : ''} · ติ๊กวงกลมหน้าใบเบิกเมื่อรับของ/เซ็นแล้ว`;
    const shown = rows.slice(0, limit);
    // แยกตามวัน
    const days = new Map();
    shown.forEach((r) => { const d = r.created_at.slice(0, 10); if (!days.has(d)) days.set(d, []); days.get(d).push(r); });
    $('#req-body').innerHTML = shown.length
      ? [...days].map(([d, list]) => `<section class="day-group"><h3 class="day-h">${esc(dayLabel(d))} <span>${fmtNum(list.length)} ใบ</span></h3>
          <div class="card"><ul class="rows">${list.map(row).join('')}</ul></div></section>`).join('')
      : `<div class="card empty v2-empty"><img src="img/clipboard.webp" alt="" width="96" height="96"><p class="empty-t">${when || dept ? 'ไม่มีใบเบิกในช่วงที่เลือก' : 'ไม่พบรายการ'}</p></div>`;
    // แสดงทีละ 200 ใบ หน้าเว็บไม่หน่วงเมื่อมีใบเบิกหลายพันใบ
    if (rows.length > limit) $('#req-body').insertAdjacentHTML('beforeend', `<div class="more-row"><button type="button" class="btn" id="r-more">แสดงเพิ่ม (อีก ${fmtNum(rows.length - limit)} ใบ)</button></div>`);
    $('#r-more')?.addEventListener('click', () => { limit += PAGE; draw(); });
    bindRowClicks($('#req-body'));
  };
  redrawRequests = draw;
  $('#r-rcv').addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) { rcvf = b.dataset.v; limit = PAGE; draw(); } });
  $('#r-when').addEventListener('click', (e) => { const b = e.target.closest('[data-w]'); if (b) { when = b.dataset.w; limit = PAGE; draw(); } });
  $('#r-dept').addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (b) { dept = b.dataset.d; limit = PAGE; draw(); } });
  const PAGE = 200;
  let limit = PAGE;
  $('#r-month').addEventListener('change', (e) => { when = e.target.value; limit = PAGE; draw(); });
  let qFrame = 0;
  $('#r-q').addEventListener('input', () => { limit = PAGE; cancelAnimationFrame(qFrame); qFrame = requestAnimationFrame(draw); });
  $('#r-export').addEventListener('click', () => downloadCsv('requests' + (when ? '-' + when : ''),
    ['เลขที่', 'วันเวลาที่เบิก', 'ผู้เบิก', 'แผนก', 'หมายเหตุ', 'รหัสพัสดุ', 'พัสดุ', 'จำนวน', 'หน่วย', 'ราคาต่อหน่วย', 'รวมเงิน (บาท)', 'รับของ/เซ็นแล้ว'],
    filtered().flatMap((r) => r.items.map((l) => [r.request_no, r.created_at, r.borrower_name, r.department, r.note, l.code, l.name, l.qty, l.unit, l.price, l.value, r.received_at]))));
  draw();
}

function showRequest(id) {
  const raw = state.db.requests.find((r) => r.id === id);
  if (!raw) return;
  const r = requestView(raw);
  const body = openModal(`ใบเบิก ${r.request_no}`, `
    <dl class="info">
      <dt>ผู้เบิก</dt><dd>${esc(r.borrower_name)} ${r.phone ? `(โทร ${esc(r.phone)})` : ''}</dd>
      ${r.head_name ? `<dt>หัวหน้าแผนก</dt><dd>${esc(r.head_name)} <span class="muted small">(${esc(r.head_title)}) · พิมพ์เป็นผู้เบิกในใบเบิก</span></dd>` : ''}
      <dt>แผนก</dt><dd>${esc(r.department_full)}</dd>
      ${r.merged_from ? `<dt>รวมจากใบเดิม</dt><dd>${esc(r.merged_from)} <span class="muted small">(เลขเดิมของใบที่ถูกรวม · ระบบนำเลขเหล่านี้ไปใช้กับใบเบิกใหม่)</span></dd>` : ''}
      <dt>วันเวลาที่เบิก</dt><dd>${fmtDateTime(r.created_at)}</dd>
      ${r.purpose ? `<dt>วัตถุประสงค์</dt><dd>${esc(r.purpose)}</dd>` : ''}
      ${r.note ? `<dt>หมายเหตุ</dt><dd>${esc(r.note)}</dd>` : ''}
      ${r.recorded_by ? `<dt>บันทึกโดย</dt><dd>${byTag(r.recorded_by, 'เจ้าหน้าที่')}</dd>` : ''}
      ${r.edited_at ? `<dt>แก้ไขล่าสุด</dt><dd>${fmtDateTime(r.edited_at)}${r.edited_by ? ` · ${byTag(r.edited_by)}` : ''}</dd>` : ''}
      ${isAdmin() ? requestBudgetLine(raw) : ''}
    </dl>
    ${isAdmin() ? stageDetail(raw) + rcvDetail(raw) : ''}
    <div class="sub-card table-wrap"><table class="slip-table">
      <thead><tr><th>พัสดุ</th><th class="num">จำนวน</th><th class="num">ราคา/หน่วย</th><th class="num">รวม (บาท)</th></tr></thead>
      <tbody>${r.items.map((l) => `<tr>
        <td>${esc(l.name)}<div class="muted small">${esc(l.code)}${l.short ? ` · ${shortNote(l.short, l.unit)}` : ''}</div></td>
        <td class="num">${fmtNum(l.qty)} ${esc(l.unit)}${l.pcs ? `<div class="pcs-tag">= ${esc(l.pcs)}</div>` : ''}</td>
        <td class="num">${l.price > 0 ? fmtMoney(l.price) : '-'}</td>
        <td class="num">${l.price > 0 ? fmtMoney(l.value) : '-'}</td>
      </tr>`).join('')}</tbody>
      <tfoot><tr><th colspan="3">รวมเป็นเงิน</th><td class="num"><b>${fmtMoney(r.total)}</b></td></tr></tfoot>
    </table></div>
    <div class="actions">
      ${isAdmin() ? `<button class="btn danger-soft" id="rq-delete">${IC.trash} ลบใบเบิก</button><button class="btn" id="rq-edit">แก้ไขใบเบิก</button><button class="btn" id="rq-merge">รวมใบเบิก</button>` : ''}
      <span class="spacer"></span>
      ${canPrintDirect ? `<button class="btn" id="rq-print">${ICON.doc} พิมพ์</button>` : ''}
      <button class="btn primary" id="rq-pdf">${ICON.doc} ดาวน์โหลด PDF</button>
    </div>`);
  $('#rq-print', body)?.addEventListener('click', safe(() => printButton(r, $('#rq-print', body))));
  $('#rq-pdf', body).addEventListener('click', safe(() => downloadPdf(r, $('#rq-pdf', body))), { once: true });
  $('#rq-delete', body)?.addEventListener('click', () => confirmDeleteRequest(r));
  $('#rq-edit', body)?.addEventListener('click', () => editRequestForm(r));
  $('#rq-merge', body)?.addEventListener('click', () => mergeRequestsForm(r));
}

// รวมใบเบิก (เจ้าหน้าที่): เลือกใบอื่นของแผนกเดียวกัน (ปีงบเดียวกัน) มารวมในใบนี้ → ใบนี้คงเลขที่เดิม ใบที่ถูกรวมหายไป
// เลขที่ของใบที่ถูกรวมว่างลง ใบเบิกใหม่ได้เลขเหล่านั้นก่อน (เลขน้อยสุดก่อน) หมดแล้วจึงรันเลขถัดไป · สต็อกไม่เปลี่ยน
function mergeRequestsForm(r) {
  const fy = BorrowCore.fiscalYear(r.created_at);
  const cands = requestsView().filter((x) => x.id !== r.id && x.department === r.department && BorrowCore.fiscalYear(x.created_at) === fy);
  const body = openModal(`รวมใบเบิกเข้า ${r.request_no}`, `
    <form id="mg-form">
      <p class="muted small mg-lead">เลือกใบเบิกของแผนก <b>${esc(r.department)}</b> (ปีงบประมาณ ${esc(fy)}) ที่จะรวมเข้าใบ <b>${esc(r.request_no)}</b>
        · ใบนี้คงเลขที่และวันที่เดิม ใบที่เลือกจะถูกรวมแล้วหายไป · พัสดุที่ซ้ำกันเลือกใช้จำนวนจากใบเดียว
        · <b>เลขที่ของใบที่ถูกรวมจะถูกนำไปใช้กับใบเบิกใหม่ก่อน</b> แล้วจึงรันเลขถัดไป</p>
      ${cands.length ? `<div class="search">${ICON.search}<input type="search" id="mg-q" placeholder="ค้นหาเลขที่ ชื่อ หรือพัสดุ" autocomplete="off"></div>
      <ul class="mg-list" id="mg-list">${cands.map((x) => `<li data-q="${esc([x.request_no, x.borrower_name, x.item_summary].join(' ').toLowerCase())}">
        <label class="check wrap"><input type="checkbox" name="ids" value="${x.id}">
          <span><span><b>${esc(x.request_no)}</b> · ${esc(x.borrower_name)} <span class="muted small">· ${fmtDateTime(x.created_at)}${x.total ? ` · ${fmtMoney(x.total)} บาท` : ''}</span></span>
          <span class="muted small mg-items">${esc(x.item_summary)}</span></span></label></li>`).join('')}</ul>`
    : '<p class="empty">ไม่มีใบเบิกอื่นของแผนกนี้ในปีงบประมาณเดียวกัน</p>'}
      <div id="mg-dup"></div>
      <div class="er-sum" id="mg-sum"></div>
      <div class="actions"><button type="button" class="btn" data-close>ยกเลิก</button><span class="spacer"></span>
        <button class="btn primary lg" id="mg-save" ${cands.length ? '' : 'disabled'}>รวมใบเบิก</button></div>
    </form>`, { wide: true });
  const form = $('#mg-form', body);
  const picked = () => [...form.querySelectorAll('[name=ids]:checked')].map((c) => Number(c.value));
  // พัสดุซ้ำหลายใบ: เลือกใช้จำนวนจากใบเดียว (ค่าเริ่มต้น = ใบหลัก / ใบแรกที่มี) จำนวนในใบอื่นคืนเข้าสต็อก
  const keep = new Map();
  const slipsOf = () => [r, ...cands.filter((x) => picked().includes(x.id))];
  const groups = () => {
    const have = new Map();
    slipsOf().forEach((x) => x.items.forEach((l) => {
      if (!have.has(l.item_id)) have.set(l.item_id, []);
      have.get(l.item_id).push({ slip: x, line: l });
    }));
    have.forEach((list, id) => { if (!list.some((c) => c.slip.id === keep.get(id))) keep.set(id, list[0].slip.id); });
    return have;
  };
  const drawDup = () => {
    const dups = [...groups()].filter(([, list]) => list.length > 1);
    $('#mg-dup', body).innerHTML = dups.length ? `<div class="mg-dup">
      <h4>พัสดุซ้ำ ${fmtNum(dups.length)} รายการ — เลือกใช้จำนวนจากใบเดียว</h4>
      <p class="muted small">จำนวนของพัสดุนั้นในใบอื่นจะไม่นับ และคืนเข้าสต็อกให้อัตโนมัติ (บันทึกในประวัติสต็อก)</p>
      ${dups.map(([id, list]) => `<fieldset><legend>${esc(list[0].line.name)} <span class="muted small">${esc(list[0].line.code)}</span></legend>
        ${list.map((c) => `<label class="mg-opt"><input type="radio" name="keep-${id}" value="${c.slip.id}" ${keep.get(id) === c.slip.id ? 'checked' : ''}>
          <span><b>${fmtNum(c.line.qty)} ${esc(c.line.unit)}</b> <span class="muted small">จากใบ ${esc(c.slip.request_no)}${c.slip.id === r.id ? ' (ใบหลัก)' : ''}</span></span></label>`).join('')}
      </fieldset>`).join('')}</div>` : '';
  };
  const sum = () => {
    const xs = slipsOf().slice(1);
    let total = 0, back = 0;
    groups().forEach((list, id) => list.forEach((c) => {
      if (c.slip.id === keep.get(id)) total += c.line.value; else back += c.line.qty;
    }));
    $('#mg-sum', body).innerHTML = xs.length
      ? `<span>รวม ${fmtNum(xs.length + 1)} ใบ → ${esc(r.request_no)}</span><span>ราคารวม <b>${fmtMoney(round2(total))}</b> บาท</span><span class="er-removed">เลขที่ว่าง: ${xs.map((x) => esc(x.request_no)).join(', ')}${back ? ` · พัสดุซ้ำคืนเข้าสต็อก ${fmtNum(back)} หน่วย` : ''}</span>`
      : '<span class="muted">ยังไม่ได้เลือกใบเบิก</span>';
  };
  form.addEventListener('change', (e) => {
    const k = /^keep-(\d+)$/.exec(e.target.name || '');
    if (k) keep.set(Number(k[1]), Number(e.target.value)); else drawDup();
    sum();
  });
  $('#mg-q', body)?.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    form.querySelectorAll('#mg-list li').forEach((li) => { li.hidden = !!q && !li.dataset.q.includes(q); });
  });
  $('[data-close]', body).addEventListener('click', closeModal);
  form.addEventListener('submit', safe(async (e) => {
    e.preventDefault();
    const ids = picked();
    if (!ids.length) throw new Error('กรุณาเลือกใบเบิกที่จะรวมอย่างน้อย 1 ใบ');
    const dup = Object.fromEntries([...groups()].filter(([, list]) => list.length > 1).map(([item]) => [item, keep.get(item)]));
    const id = await store.act('mergeRequests', { id: r.id, ids, keep: dup }, { busy: ['กำลังรวมใบเบิก', 'กำลังบันทึกลง Google Sheet…'], done: false });
    refresh();
    showSuccess(id, { merged: true });
  }));
  sum();
}

// แก้ใบเบิก (เจ้าหน้าที่): เพิ่ม/ลดจำนวน เพิ่ม/ลบรายการ แก้ชื่อ แผนก หมายเหตุ → สต็อกปรับตาม แล้วได้ PDF ฉบับแก้ไข
function editRequestForm(r, { add = 0 } = {}) {
  // จำนวนในใบ: item_id → { qty, price } (รายการเดิมคงราคา ณ วันที่เบิก)
  const orig = new Map(r.items.map((l) => [l.item_id, l.qty]));
  const lines = new Map(r.items.map((l) => [l.item_id, { qty: l.qty, price: l.price }]));
  // มาจาก "เพิ่มลงใบเบิกเดิม" ของหน้าพัสดุ: ใส่พัสดุนั้นไว้ให้ 1 หน่วย
  if (add && !lines.has(add) && itemById(add)) lines.set(add, { qty: 1, price: itemById(add).price || 0 });
  const oldSlip = r.created_at.slice(0, 10) < today();
  const origShort = new Map(r.items.map((l) => [l.item_id, l.short || 0]));
  // ส่วนที่ติดลบหลังแก้ (เหมือน editRequest ใน BorrowCore): เพิ่มจำนวน = นับส่วนที่เกินยอดคงเหลือเพิ่ม · ลดจำนวน = หักส่วนที่ติดลบออกก่อน
  const shortAfter = (id, q) => {
    const s = origShort.get(id) || 0;
    const d = q - (orig.get(id) || 0);
    const i = itemById(id);
    return Math.min(q, d > 0 ? s + (i ? BorrowCore.shortOf(i.available_qty, d) : 0) : Math.max(0, s + d));
  };
  const body = openModal(`แก้ไขใบเบิก ${r.request_no}`, `
    <form id="er-form" class="fields">
      ${nameFields(...splitName(r.borrower_name), r.head_name || deptHead(r.department), r.department,
        r.head_name ? r.head_position : state.db.departments.find((d) => d.name === r.department)?.head_position || '')}
      <label class="field full">หมายเหตุ<input name="note" value="${esc(r.note)}"></label>
      <div class="full">
        <h4 class="er-h">รายการในใบเบิก</h4>
        <ul class="er-lines" id="er-lines"></ul>
        <div class="er-add">
          <div class="search">${ICON.search}<input type="search" id="er-q" placeholder="เพิ่มพัสดุ: ค้นหาชื่อหรือรหัส" autocomplete="off"></div>
          <ul class="er-results" id="er-results" hidden></ul>
        </div>
      </div>
      <div class="er-sum full" id="er-sum"></div>
      <p class="muted small full">บันทึกแล้วสต็อกปรับตามทันที: เพิ่มจำนวน = ตัดสต็อกเพิ่ม · ลดจำนวน/ลบรายการ = คืนเข้าสต็อก (บันทึกในประวัติสต็อก) แล้วได้ PDF ฉบับแก้ไข</p>
      ${oldSlip ? `<p class="hint warn-t full">ใบนี้เป็นของวันที่ ${thDate(r.created_at.slice(0, 10))}: ของที่เพิ่ม/ลดลงวันที่ของใบนี้ รายงานรายเดือนและยอดคงเหลือ ณ สิ้นเดือนนั้นนับให้เอง</p>` : ''}
      <div class="actions full"><button type="button" class="btn" data-close>ยกเลิก</button><span class="spacer"></span><button class="btn primary lg" id="er-save">บันทึกการแก้ไข</button></div>
    </form>`, { wide: true });
  const form = $('#er-form', body);
  const drawLines = () => {
    $('#er-lines', body).innerHTML = [...lines].map(([id, l]) => {
      const i = itemById(id) || { name: '(ลบแล้ว)', code: '', unit: '', price: 0 };
      const was = orig.get(id) || 0;
      const d = l.qty - was;
      const tag = !was ? '<span class="pill soon">ใหม่</span>' : d ? `<span class="pill ${d > 0 ? 'soon' : 'low'}">${d > 0 ? '+' : ''}${fmtNum(d)}</span>` : '';
      return `<li data-id="${id}">
        <div class="er-name"><b>${esc(i.name)}</b> ${tag}<span class="muted small">${esc(i.code)}${l.price > 0 ? ` · ${fmtMoney(l.price)} บาท/${esc(i.unit)}` : ''}${was ? ` · เดิม ${fmtNum(was)}` : ''}${shortAfter(id, l.qty) ? ` · ${shortNote(shortAfter(id, l.qty), i.unit)}` : ''}</span></div>
        <div class="stepper">
          <button type="button" data-dec="${id}" class="${l.qty === 1 ? 'rm' : ''}" aria-label="${l.qty === 1 ? 'ลบรายการ' : 'ลด'}">${l.qty === 1 ? IC.trash : IC.minus}</button>
          <input type="number" min="1" max="${MAX_QTY}" value="${l.qty}" data-qty="${id}" aria-label="จำนวน">
          <button type="button" data-inc="${id}" aria-label="เพิ่ม">${IC.plus}</button>
        </div>
        <span class="er-unit">${esc(i.unit)}</span>
      </li>`;
    }).join('') || '<li class="empty">ยังไม่มีรายการ — ค้นหาเพื่อเพิ่มพัสดุด้านล่าง</li>';
    const total = [...lines].reduce((s, [id, l]) => s + l.qty * (l.price || 0), 0);
    const qty = [...lines].reduce((s, [, l]) => s + l.qty, 0);
    const removed = [...orig.keys()].filter((id) => !lines.has(id)).map((id) => itemById(id)?.name || '(ลบแล้ว)');
    $('#er-sum', body).innerHTML = `<span>${fmtNum(lines.size)} รายการ · ${fmtNum(qty)} หน่วย</span><span>ราคารวม <b>${fmtMoney(total)}</b> บาท</span>
      ${removed.length ? `<span class="er-removed">ลบออก: ${removed.map(esc).join(', ')}</span>` : ''}`;
  };
  const setQty = (id, q) => {
    id = Number(id);
    q = Math.max(0, Math.min(MAX_QTY, Math.floor(Number(q) || 0)));
    if (!q) lines.delete(id); else lines.get(id).qty = q;
    drawLines();
  };
  $('#er-lines', body).addEventListener('click', (e) => {
    const inc = e.target.closest('[data-inc]'), dec = e.target.closest('[data-dec]');
    if (inc) setQty(inc.dataset.inc, lines.get(Number(inc.dataset.inc)).qty + 1);
    if (dec) setQty(dec.dataset.dec, lines.get(Number(dec.dataset.dec)).qty - 1);
  });
  $('#er-lines', body).addEventListener('change', (e) => { const i = e.target.closest('[data-qty]'); if (i) setQty(i.dataset.qty, i.value); });
  // ค้นหาเพื่อเพิ่มพัสดุ
  const norm = (v) => String(v).toLowerCase().replace(/[\s\-_.,()/*"]/g, '');
  const results = $('#er-results', body);
  $('#er-q', body).addEventListener('input', (e) => {
    const q = norm(e.target.value.trim());
    if (!q) { results.hidden = true; return; }
    const found = itemsView().filter((i) => i.active && norm(i.name + ' ' + i.code).includes(q)).slice(0, 8);
    results.hidden = false;
    results.innerHTML = found.map((i) => `<li><button type="button" data-add="${i.id}">
      <span><b>${esc(i.name)}</b><span class="muted small">${esc(i.code)} · เหลือ ${fmtNum(i.available_qty)} ${esc(i.unit)}${i.price > 0 ? ` · ${fmtMoney(i.price)} บาท` : ''}</span></span>
      <span class="er-plus">${lines.has(i.id) ? '+1' : '+ เพิ่ม'}</span></button></li>`).join('') || '<li class="empty">ไม่พบพัสดุ</li>';
  });
  // Enter ในช่องค้นหา = เพิ่มรายการแรก (ไม่ส่งฟอร์ม)
  $('#er-q', body).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('[data-add]', results)?.click(); } });
  results.addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]');
    if (!b) return;
    const id = Number(b.dataset.add);
    if (lines.has(id)) lines.get(id).qty += 1;
    else lines.set(id, { qty: 1, price: itemById(id).price || 0 });
    $('#er-q', body).value = '';
    results.hidden = true;
    drawLines();
    $(`#er-lines [data-qty="${id}"]`, body)?.focus();
  });
  $('[data-close]', body).addEventListener('click', closeModal);
  form.addEventListener('submit', safe(async (e) => {
    e.preventDefault();
    const data = formData(form);
    data.first_name = checkThai(form, 'first_name', 'ชื่อจริง');
    data.last_name = checkThai(form, 'last_name', 'นามสกุล');
    data.head_name = form.head_name.value.trim() ? checkThai(form, 'head_name', 'ชื่อหัวหน้าแผนก') : '';
    if (!lines.size) throw new Error('ใบเบิกต้องมีพัสดุอย่างน้อย 1 รายการ (ถ้าต้องการยกเลิกทั้งใบ ให้ลบใบเบิก)');
    const id = await store.act('editRequest', {
      id: r.id, borrower_name: `${data.first_name} ${data.last_name}`, first_name: data.first_name, last_name: data.last_name, head_name: data.head_name, head_position: (data.head_position || '').trim(),
      department: data.department, note: data.note,
      items: [...lines].map(([item_id, l]) => ({ item_id, qty: l.qty })),
    }, { busy: ['กำลังบันทึกการแก้ไข', 'กำลังปรับสต็อกและบันทึกลง Google Sheet…'], done: false });
    refresh();
    showSuccess(id, { edited: true });
  }));
  drawLines();
}

// ป๊อปอัปยืนยันก่อนลบใบเบิก: เลือกได้ว่าจะคืนจำนวนพัสดุเข้าสต็อกหรือไม่
function confirmDeleteRequest(r) {
  const qty = r.items.reduce((n, l) => n + l.qty, 0);
  confirmBox({
    title: `ลบใบเบิก ${r.request_no} ใช่ไหม?`,
    html: `<p>${esc(r.borrower_name)} · ${esc(r.department)} · ${fmtDateTime(r.created_at)}<br>${fmtNum(r.items.length)} รายการ รวม ${fmtNum(qty)} หน่วย</p>
      <label class="check confirm-check"><input type="checkbox" name="restock" checked> คืนจำนวนพัสดุในใบนี้เข้าสต็อก</label>
      <p class="muted small">ลบแล้วย้อนกลับไม่ได้ · เลขที่ ${esc(r.request_no)} จะไม่ถูกนำมาใช้ซ้ำ (ถ้าจะรวมกับใบอื่น ให้ใช้ปุ่ม "รวมใบเบิก" แทน)</p>`,
    ok: 'ลบใบเบิก',
    onOk: async (d) => {
      const restock = $('[name=restock]', d).checked;
      await store.act('deleteRequest', { id: r.id, restock }, { done: false });
      closeModal();
      refresh();
      donePopup({
        title: 'ลบใบเบิกเรียบร้อย',
        tag: 'WD', name: r.request_no,
        text: `${r.borrower_name} · ${r.department}<br>${restock ? `คืนพัสดุ ${fmtNum(qty)} หน่วยเข้าสต็อกแล้ว` : 'ไม่ได้คืนพัสดุเข้าสต็อก'}`,
        cls: 'deleted',
      });
    },
  });
}

// ป๊อปอัปยืนยันกลางจอ (danger = ปุ่มยืนยันสีแดง) onOk ทำงานเสร็จจึงปิด ถ้า error แสดงข้อความแล้วค้างไว้ให้ลองใหม่
function confirmBox({ title, html = '', ok = 'ยืนยัน', cancel = 'ยกเลิก', onOk, onCancel, tone = 'danger', icon = IC.trash, cls = '' }) {
  $('dialog.ask')?.remove();
  const d = document.createElement('dialog');
  d.className = `ask confirm ${cls}`.trim();
  d.setAttribute('aria-labelledby', 'confirm-t');
  d.innerHTML = `
    <span class="ask-ic ${tone}" aria-hidden="true">${icon}</span>
    <h3 id="confirm-t">${esc(title)}</h3>
    ${html}
    <div class="ask-actions">
      ${onOk ? `<button type="button" class="btn lg" data-c="no">${esc(cancel)}</button>` : ''}
      <button type="button" class="btn ${tone === 'danger' ? 'danger' : 'primary'} lg" data-c="ok">${esc(ok)}</button>
    </div>`;
  document.body.append(d);
  let okDone = false;
  const close = () => {
    if (!okDone) onCancel?.();
    if (!motionOK()) { d.close(); d.remove(); return; }
    d.classList.add('closing');
    setTimeout(() => { d.close(); d.remove(); }, 180);
  };
  $('[data-c="no"]', d)?.addEventListener('click', close);
  d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  const okBtn = $('[data-c="ok"]', d);
  okBtn.addEventListener('click', async () => {
    if (!onOk) { okDone = true; close(); return; }
    okBtn.disabled = true;
    try { await onOk(d); okDone = true; close(); } catch (e) { if (!e.shown) toast(e.message, true); okBtn.disabled = false; }
  });
  d.showModal();
  ($('[data-c="no"]', d) || okBtn).focus();
}

// ===================== สรุปรายงาน (เจ้าหน้าที่): รายเดือน / รายปี · ทุกแผนก / เฉพาะแผนก =====================
function showMonthlyReport(pick) {
  const thisMonth = today().slice(0, 7);
  const used = state.db.requests.map((r) => r.created_at.slice(0, 7));
  const months = [...new Set([thisMonth, ...(pick ? [pick] : []), ...used])].filter(Boolean).sort().reverse();
  const years = [...new Set(months.map((m) => m.slice(0, 4)))].sort().reverse();
  const depts = [...new Set([...state.db.departments.map((d) => d.name), ...state.db.requests.map((r) => r.department)])].filter(Boolean);
  const body = openModal('สรุปรายงาน (PDF)', `
    <div class="mr-form">
      <div class="segmented" id="mr-kind" role="group" aria-label="ช่วงเวลา">
        <button type="button" data-k="month" class="active">รายเดือน</button><button type="button" data-k="year">รายปี</button></div>
      <div class="fields">
        <label class="field" id="mr-period-l">เลือกเดือน<select id="mr-period"></select></label>
        <label class="field">แผนก<select id="mr-dept"><option value="">ทุกแผนก</option>
          ${depts.map((d) => `<option value="${esc(d)}">${esc(d)}${deptFull(d) !== d ? ' · ' + esc(deptFull(d)) : ''}</option>`).join('')}</select></label>
      </div>
    </div>
    <div id="mr-preview"></div>
    <div class="actions"><button class="btn primary lg" id="mr-pdf">${ICON.doc} สร้าง PDF</button></div>`);
  let kind = 'month';
  const periodSel = $('#mr-period', body);
  const fillPeriods = (keep) => {
    const list = kind === 'month' ? months : years;
    periodSel.innerHTML = list.map((m) => `<option value="${m}">${esc(kind === 'month' ? PdfDoc.monthName(m) : 'ปี พ.ศ. ' + (Number(m) + 543))}</option>`).join('');
    periodSel.value = list.includes(keep) ? keep : list[0];
    $('#mr-period-l', body).firstChild.textContent = kind === 'month' ? 'เลือกเดือน' : 'เลือกปี';
  };
  fillPeriods(pick || thisMonth);
  let sum;
  const preview = () => {
    sum = BorrowCore.monthlySummary(state.db, periodSel.value, $('#mr-dept', body).value);
    const t = sum.totals;
    const top = (rows, unit) => rows.slice(0, 5).map((x) => `<li>${esc(x.name)} <b>${fmtNum(unit ? x.qty : x.withdraw_qty)}</b> ${esc(unit ? x.unit : 'หน่วย')}${(unit ? x.value : x.withdraw_value) ? ` <span class="muted small">· ${fmtMoney(unit ? x.value : x.withdraw_value)} บาท</span>` : ''}</li>`).join('') || '<li class="muted">ไม่มี</li>';
    const parts = ['ยอดรวม', 'พัสดุที่ถูกเบิกพร้อมราคา', ...(sum.yearly ? ['สรุปรายเดือน'] : []), ...(sum.department ? [] : ['สรุปตามแผนก']), `รายการใบเบิก ${fmtNum(sum.requests.length)} ใบ`];
    $('#mr-preview', body).innerHTML = `
      <div class="stats">
        <div class="card stat"><span class="label">ใบเบิก</span><span class="value">${fmtNum(t.withdraw_docs)}</span><span class="sub">ใบ</span></div>
        <div class="card stat"><span class="label">จำนวนที่เบิก</span><span class="value">${fmtNum(t.withdraw_qty)}</span><span class="sub">หน่วย</span></div>
        <div class="card stat"><span class="label">มูลค่ารวม</span><span class="value money">${fmtMoney(t.withdraw_value)}</span><span class="sub">บาท</span></div>
      </div>
      <div class="grid-2" style="margin-top:14px">
        <div><h4>เบิกมากที่สุด</h4><ol class="top-list">${top(sum.withdrawn, true)}</ol></div>
        ${sum.department
          ? `<div><h4>${sum.yearly ? 'เดือนที่เบิกมากที่สุด' : 'รายการพัสดุ'}</h4><ol class="top-list">${sum.yearly
            ? sum.months.filter((m) => m.withdraw_docs).sort((a, b) => b.withdraw_qty - a.withdraw_qty).slice(0, 5).map((m) => `<li>${esc(PdfDoc.monthName(m.month))} <b>${fmtNum(m.withdraw_qty)}</b> หน่วย</li>`).join('') || '<li class="muted">ไม่มี</li>'
            : `<li>${fmtNum(sum.withdrawn.length)} รายการ</li>`}</ol></div>`
          : `<div><h4>แผนกที่เบิกมากที่สุด</h4><ol class="top-list">${top(sum.departments, false)}</ol></div>`}
      </div>
      <p class="muted small">PDF มี: ${parts.join(' · ')}</p>`;
    const btn = $('#mr-pdf', body);
    btn.innerHTML = `${ICON.doc} สร้าง PDF`;
    btn.onclick = safe(build);
  };
  // สร้างก่อน แล้วให้กดบันทึกอีกครั้ง (เบราว์เซอร์ต้องการการกดจากผู้ใช้ตอนเปิดหน้าต่างบันทึก)
  async function build() {
    const btn = $('#mr-pdf', body);
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> กำลังสร้าง PDF';
    const hud = progressHud('กำลังสร้างรายงาน PDF', 'กรุณารอสักครู่…');
    try {
      const blob = await PdfDoc.buildReport(sum, CONFIG.HOSPITAL_NAME, {
        generatedAt: nowStamp(),
        staff: CONFIG.STAFF_NAME,
        deptFull,
        lines: (r) => requestView(r).items,
      });
      const name = PdfDoc.reportFileName(sum, depts.indexOf(sum.department) + 1);
      hud.success('สร้างรายงานเรียบร้อย', `กดปุ่ม "บันทึก ${name}" เพื่อเก็บไฟล์`);
      btn.innerHTML = `${ICON.doc} บันทึก ${esc(name)}`;
      btn.onclick = safe(async () => { if (await PdfDoc.save(blob, name)) { closeModal(); savedPopup(name); } });
    } catch (e) {
      btn.innerHTML = `${ICON.doc} สร้าง PDF`;
      hud.fail(e.message);
      e.shown = true;
      throw e;
    } finally {
      btn.disabled = false;
    }
  }
  $$('#mr-kind button', body).forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.k === kind) return;
    const cur = periodSel.value;
    kind = b.dataset.k;
    $$('#mr-kind button', body).forEach((x) => x.classList.toggle('active', x === b));
    fillPeriods(kind === 'year' ? cur.slice(0, 4) : months.find((m) => m.startsWith(cur)) || thisMonth);
    preview();
  }));
  periodSel.addEventListener('change', preview);
  $('#mr-dept', body).addEventListener('change', preview);
  preview();
}
// ===================== รายงาน (เจ้าหน้าที่): รวมรายงานทั้งหมดไว้ที่เดียว =====================
function renderReports(page) {
  const card = (img, title, desc, attr) => `<button type="button" class="rp-card" ${attr}>
      <img src="img/${img}.webp" alt="" width="72" height="72"><h3>${title}</h3><p>${desc}</p><span class="rp-go">สร้างรายงาน <span aria-hidden="true">›</span></span></button>`;
  page.insertAdjacentHTML('beforeend', `
    <div class="page-head"><h1>รายงาน</h1><p class="lead">สร้าง PDF พร้อมช่องลงชื่อ และ CSV สำหรับผู้บริหารและกรรมการตรวจรับ</p></div>
    <div class="rp-grid">
      ${card('chart', 'สรุปรายปี', 'รายงานบัญชีวัสดุประจำปี PDF แนวนอน ยอดยกมา · รับ · จ่าย · คงเหลือ พร้อมช่องลงนามกรรมการ 7 ท่าน', 'data-ledger')}
      ${card('clipboard', 'สรุปการเบิก', 'รายเดือน / รายปี ทุกแผนกหรือเฉพาะแผนก พัสดุที่ถูกเบิก มูลค่า และรายการใบเบิก', 'data-monthly')}
      ${card('box', 'พัสดุคงเหลือ', 'จ่ายออกและยอดคงเหลือ ณ สิ้นงวด พร้อมมูลค่าทุกรายการ', 'data-stockreport')}
      ${card('capsule', 'มูลค่ารับเข้า–จ่ายออก', 'เลือกรับเข้า / จ่ายออก / ทั้งสองอย่าง พร้อมบริษัทและเลขใบส่งของ', 'data-flowreport')}
    </div>
    <section class="card card-pad csv-card">
      <h3>ส่งออกข้อมูล (CSV)</h3>
      <p class="muted small">เปิดต่อใน Excel หรือ Google Sheets</p>
      <div class="csv-actions">
        <button class="btn" data-csv="stock">${IC_DL}พัสดุคงเหลือ</button>
        <button class="btn" data-csv="requests">${IC_DL}ใบเบิกทั้งหมด</button>
        <button class="btn" data-csv="movements">${IC_DL}ประวัติสต็อก</button>
        <button class="btn" data-csv="suppliers">${IC_DL}บริษัทผู้จำหน่าย</button>
      </div>
    </section>`);
  const CSV = {
    stock: () => downloadCsv('stock', ['รหัส', 'ชื่อ', 'หมวดหมู่', 'หน่วย', 'คงเหลือ', 'จุดสั่งซื้อขั้นต่ำ', 'สถานที่เก็บ', 'ราคาต่อหน่วย (บาท)', 'มูลค่าคงเหลือ (บาท)'],
      itemsView().map((i) => [i.code, i.name, i.category, i.unit, i.available_qty, i.min_qty, i.location, i.price || 0, round2(i.available_qty * (i.price || 0))])),
    requests: () => downloadCsv('requests', ['เลขที่', 'วันเวลาที่เบิก', 'ผู้เบิก', 'แผนก', 'หมายเหตุ', 'รหัสพัสดุ', 'พัสดุ', 'จำนวน', 'หน่วย', 'ราคาต่อหน่วย', 'รวมเงิน (บาท)'],
      requestsView().flatMap((r) => r.items.map((l) => [r.request_no, r.created_at, r.borrower_name, r.department, r.note, l.code, l.name, l.qty, l.unit, l.price, l.value]))),
    movements: () => downloadCsv('stock-movements', ['วันเวลา', 'รหัส', 'พัสดุ', 'ประเภท', 'จำนวน', 'คงเหลือหลังทำรายการ', 'เลขที่เอกสาร', 'หมายเหตุ', 'บริษัท', 'วันหมดอายุ', 'เลขใบส่งของ', 'ราคาต่อหน่วย'],
      state.db.movements.slice().sort((a, b) => b.id - a.id).map((m) => [m.created_at, itemById(m.item_id)?.code, itemById(m.item_id)?.name, MOVE[m.type] || m.type, m.qty, m.available_after, m.request_no, m.note, m.supplier, m.expiry_date, m.delivery_no, m.price || ''])),
    suppliers: () => downloadCsv('suppliers', ['บริษัท', 'ผู้ติดต่อ', 'เบอร์โทร', 'อีเมล', 'หมายเหตุ'], (state.db.suppliers || []).map((s) => [s.name, s.contact, s.phone, s.email, s.note])),
  };
  $$('[data-csv]', page).forEach((b) => b.addEventListener('click', () => CSV[b.dataset.csv]()));
}

// ===================== รายงานบัญชีวัสดุประจำปี (แบบฟอร์มตรวจสอบพัสดุ) =====================
// ปีงบประมาณ พ.ศ. X = 1 ต.ค. (X−1) – 30 ก.ย. X · ข้อมูลหัวกระดาษและรายชื่อกรรมการจำไว้ในเครื่องนี้ (ไม่ต้องกรอกใหม่ทุกปี)
const LEDGER_KEY = 'ledger-form-v1';
const LEDGER_POSITIONS = ['พยาบาลวิชาชีพชำนาญการ', 'พยาบาลวิชาชีพชำนาญการพิเศษ', 'พยาบาลวิชาชีพปฏิบัติการ'];
function ledgerPeriod(be, fiscal) {
  const y = be - 543;
  return fiscal ? { start: `${y - 1}-10-01`, end: `${y}-09-30` } : { start: `${y}-01-01`, end: `${y}-12-31` };
}
// รายการที่ไม่ใช่การซื้อหรือการเบิก (ยอดยกมาที่ลงเป็นรับเข้า ของคืน ลงซ้ำ ตรวจนับ/ปรับยอด) นับรวมในยอดยกมา
function ledgerAdjNote(a) {
  const parts = [[a.carry, 'ยอดยกมาที่ลงเป็นรับเข้า'], [a.return, 'คืนของเข้าคลัง'], [a.void, 'ลงซ้ำ/ลงผิด'], [a.adjust, 'ตรวจนับ/ปรับยอด/ชำรุด']]
    .filter(([n]) => n).map(([n, t]) => `${t} ${fmtNum(n)} ครั้ง`);
  return parts.length ? ` · (1) ยกมา รวม ${parts.join(', ')} ไว้แล้ว (ดูได้ที่ประวัติสต็อก)` : '';
}
function showLedgerReport() {
  let saved = {};
  try { saved = JSON.parse(lsGet(LEDGER_KEY) || '{}'); } catch { /* ใช้ค่าตั้งต้น */ }
  const now = new Date();
  const curFiscal = now.getFullYear() + 543 + (now.getMonth() >= 9 ? 1 : 0);
  const years = [curFiscal, curFiscal - 1, curFiscal - 2, curFiscal - 3];
  // ตำแหน่งเลือกจากรายการ (ตำแหน่งอื่นเลือก "อื่น ๆ" แล้วพิมพ์เอง)
  const posSelect = (name, cur) => {
    const other = cur && !LEDGER_POSITIONS.includes(cur);
    return `<span class="lg-pos"><select name="${name}" data-pos>
        <option value="">- เลือกตำแหน่ง -</option>
        ${LEDGER_POSITIONS.map((x) => `<option ${x === cur ? 'selected' : ''}>${x}</option>`).join('')}
        <option value="__other__" ${other ? 'selected' : ''}>อื่น ๆ (พิมพ์เอง)</option>
      </select><input name="${name}_other" placeholder="พิมพ์ตำแหน่ง" value="${other ? esc(cur) : ''}" ${other ? '' : 'hidden'} autocomplete="off"></span>`;
  };
  const person = (k, label, i = '') => `
    <div class="lg-person">
      <span class="lg-role">${label}</span>
      <input name="${k}_name${i}" placeholder="ชื่อ-นามสกุล เช่น นางสาว..." value="${esc(i === '' ? saved.chair?.name : saved.members?.[i]?.name)}" autocomplete="off">
      ${posSelect(`${k}_pos${i}`, i === '' ? saved.chair?.pos : saved.members?.[i]?.pos)}
    </div>`;
  const body = openModal('รายงานบัญชีวัสดุประจำปี', `
    <form id="lg-form" class="fields">
      <div class="segmented full" id="lg-kind" role="group" aria-label="ประเภทปี">
        <button type="button" data-k="fiscal" class="${saved.fiscal === false ? '' : 'active'}">ปีงบประมาณ (ต.ค.–ก.ย.)</button><button type="button" data-k="calendar" class="${saved.fiscal === false ? 'active' : ''}">ปีปฏิทิน (ม.ค.–ธ.ค.)</button></div>
      <label class="field">ปี พ.ศ.<select name="year">${years.map((y) => `<option value="${y}">${y}</option>`).join('')}</select></label>
      <label class="field">รหัสหน่วยเบิกจ่าย<input name="payCode" value="${esc(saved.payCode)}" placeholder="กรอกรหัสหน่วยเบิกจ่าย" autocomplete="off"></label>
      <label class="field">ชื่อหน่วยงาน<input name="org" value="${esc(saved.org ?? 'กลุ่มงานการพยาบาล')}"></label>
      <label class="field">ประเภทวัสดุ<input name="type" value="${esc(saved.type ?? 'วัสดุการแพทย์สิ้นเปลือง')}"></label>
      <p class="muted small full" id="lg-period"></p>
      <div class="full lg-people">
        <h4>คณะกรรมการตรวจสอบพัสดุ <span class="muted small">(ชื่อจะพิมพ์ในช่องลงชื่อท้ายทุกหน้า · เว้นว่างได้ = เส้นประให้เขียนเอง)</span></h4>
        ${person('chair', 'ประธานกรรมการ')}
        ${[0, 1, 2, 3, 4, 5].map((i) => person('m', `กรรมการ ${i + 1}`, i)).join('')}
      </div>
      <div id="lg-preview" class="full"></div>
      <div class="actions full"><button type="button" class="btn" data-close>ยกเลิก</button><span class="spacer"></span><button class="btn primary lg" id="lg-go">${ICON.doc} ขอรายงาน</button></div>
    </form>`, { wide: true });
  const form = $('#lg-form', body);
  let fiscal = saved.fiscal !== false;
  if (saved.year && years.includes(saved.year)) form.year.value = saved.year;
  $$('[data-pos]', form).forEach((sel) => sel.addEventListener('change', () => {
    const other = form[sel.name + '_other'];
    other.hidden = sel.value !== '__other__';
    if (!other.hidden) other.focus();
  }));
  const read = () => {
    const d = formData(form);
    const pos = (n) => (d[n] === '__other__' ? (d[n + '_other'] || '').trim() : d[n]);
    return {
      fiscal, year: Number(d.year), payCode: d.payCode.trim(), org: d.org.trim(), type: d.type.trim(),
      chair: { name: d.chair_name.trim(), pos: pos('chair_pos') },
      members: [0, 1, 2, 3, 4, 5].map((i) => ({ name: d['m_name' + i].trim(), pos: pos('m_pos' + i) })),
    };
  };
  const preview = () => {
    const f = read();
    const p = ledgerPeriod(f.year, f.fiscal);
    const L = BorrowCore.ledgerSummary(state.db, p.start, p.end);
    $('#lg-period', body).textContent = `ช่วงข้อมูล: ${fmtDate(p.start)} – ${fmtDate(p.end)} · ยอดยกมา = ยอด ณ ${fmtDate(p.start)} (รวมการปรับยอดระหว่างปี) · ยอดคงเหลือ = ยอด ณ ${fmtDate(p.end)}`;
    $('#lg-preview', body).innerHTML = `<div class="stats lg-stats">
      <div class="card stat"><span class="label">(1) ยอดยกมา</span><span class="value money">${fmtMoney(L.totals.open_value)}</span><span class="sub">บาท</span></div>
      <div class="card stat"><span class="label">(2) รับ / จัดซื้อ</span><span class="value money">${fmtMoney(L.totals.in_value)}</span><span class="sub">บาท</span></div>
      <div class="card stat"><span class="label">(3) จ่าย / ใช้ไป</span><span class="value money">${fmtMoney(L.totals.out_value)}</span><span class="sub">บาท</span></div>
      <div class="card stat"><span class="label">(4) ยอดคงเหลือ</span><span class="value money">${fmtMoney(L.totals.close_value)}</span><span class="sub">บาท · ${fmtNum(L.items.length)} รายการ</span></div></div>
      <p class="muted small">(2) รับ = รับเข้าจากบริษัทตามใบส่งของเท่านั้น มูลค่าตามราคาในใบส่งของ · (3) จ่าย = ใบเบิก คิดเต็มจำนวนรวมส่วนที่เบิกตอนยอดติดลบ · ยอดติดลบแสดงมูลค่าติดลบ (จ่ายไปก่อนรับเข้า)${ledgerAdjNote(L.adjustments)}</p>`;
    return { f, L };
  };
  $$('#lg-kind button', body).forEach((b) => b.addEventListener('click', () => {
    fiscal = b.dataset.k === 'fiscal';
    $$('#lg-kind button', body).forEach((x) => x.classList.toggle('active', x === b));
    preview();
  }));
  form.year.addEventListener('change', preview);
  $('[data-close]', body).addEventListener('click', closeModal);
  // ยืนยันก่อนขอรายงาน: สรุปปี ช่วงวันที่ หัวกระดาษ และรายชื่อกรรมการ
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const { f, L } = preview();
    lsSet(LEDGER_KEY, JSON.stringify(f));
    const p = ledgerPeriod(f.year, f.fiscal);
    const who = [['ประธานกรรมการ', f.chair], ...f.members.map((m, i) => [`กรรมการ ${i + 1}`, m])]
      .map(([r, x]) => `<tr><td>${r}</td><td>${x.name ? esc(x.name) : '<span class="muted">— เว้นไว้เขียนเอง —</span>'}${x.pos ? `<div class="muted small">${esc(x.pos)}</div>` : ''}</td></tr>`).join('');
    confirmBox({
      title: 'ยืนยันขอรายงานบัญชีวัสดุประจำปี?',
      tone: 'primary',
      icon: ICON.doc,
      cls: 'wd-confirm',
      cancel: 'กลับไปแก้ไข',
      ok: 'ยืนยัน ขอรายงาน',
      html: `<p class="wd-who"><b>${f.fiscal ? 'ปีงบประมาณ' : 'ปี'} พ.ศ. ${f.year}</b> · ${fmtDate(p.start)} – ${fmtDate(p.end)}</p>
        <div class="wd-lines"><table><tbody>
          <tr><td>ชื่อหน่วยงาน</td><td>${esc(f.org) || '<span class="muted">— เว้นไว้ —</span>'}</td></tr>
          <tr><td>รหัสหน่วยเบิกจ่าย</td><td>${esc(f.payCode) || '<span class="muted">— เว้นไว้เขียนเอง —</span>'}</td></tr>
          <tr><td>ประเภทวัสดุ</td><td>${esc(f.type) || '<span class="muted">— เว้นไว้ —</span>'}</td></tr>
          ${who}
        </tbody></table></div>
        <div class="wd-total"><span>${fmtNum(L.items.length)} รายการ</span><span>ยอดคงเหลือ <b>${fmtMoney(L.totals.close_value)}</b> บาท</span></div>`,
      onOk: async () => {
        const hud = progressHud('กำลังสร้างรายงานบัญชีวัสดุ', `${fmtNum(L.items.length)} รายการ · A4 แนวนอน`);
        const btn = $('#lg-go', body);
        try {
          const blob = await PdfDoc.buildLedger(L, { ...f, year: String(f.year) });
          const name = PdfDoc.ledgerFileName(f);
          hud.success('สร้างรายงานเรียบร้อย', `กดปุ่ม "บันทึก ${name}" เพื่อเก็บไฟล์`);
          btn.innerHTML = `${ICON.doc} บันทึก ${esc(name)}`;
          btn.type = 'button';
          btn.onclick = safe(async () => { if (await PdfDoc.save(blob, name)) { closeModal(); savedPopup(name); } });
        } catch (err) {
          hud.fail(err.message);
          err.shown = true;
          throw err;
        }
      },
    });
  });
  // แก้ข้อมูลหลังสร้างแล้ว: ปุ่มกลับเป็น "ขอรายงาน"
  form.addEventListener('input', () => { const b = $('#lg-go', body); if (b.type === 'button') { b.type = 'submit'; b.onclick = null; b.innerHTML = `${ICON.doc} ขอรายงาน`; } });
  preview();
}

// ===================== สรุปมูลค่ารับเข้า / จ่ายออก (เจ้าหน้าที่) =====================
// start = { period, type } เปิดกลับมาที่งวดเดิมหลังใส่เลขใบส่งของจากในรายงาน
function showFlowReport(start = {}) {
  const thisMonth = today().slice(0, 7);
  const used = [...state.db.movements.filter((m) => m.type === 'receive'), ...state.db.requests].map((x) => x.created_at.slice(0, 7));
  const months = [...new Set([thisMonth, ...used])].filter(Boolean).sort().reverse();
  const years = [...new Set(months.map((m) => m.slice(0, 4)))].sort().reverse();
  const body = openModal('สรุปมูลค่ารับเข้า–จ่ายออก', `
    <div class="mr-form">
      <div class="segmented" id="fr-type" role="group" aria-label="ประเภท">
        <button type="button" data-k="both" class="active">ทั้งสองอย่าง</button><button type="button" data-k="in">รับเข้า</button><button type="button" data-k="out">จ่ายออก</button></div>
      <div class="segmented" id="fr-kind" role="group" aria-label="ช่วงเวลา">
        <button type="button" data-k="month" class="active">รายเดือน</button><button type="button" data-k="year">รายปี</button></div>
      <div class="fields"><label class="field full" id="fr-period-l">เลือกเดือน<select id="fr-period"></select></label></div>
    </div>
    <div id="fr-preview"></div>
    <div class="actions"><button class="btn" id="fr-csv">ส่งออก CSV</button><span class="spacer"></span><button class="btn primary lg" id="fr-pdf">${ICON.doc} สร้าง PDF</button></div>`);
  let span = start.period?.length === 4 ? 'year' : 'month';
  let type = start.type || 'both';
  let sum;
  const sel = $('#fr-period', body);
  const fill = (keep) => {
    const list = span === 'month' ? months : years;
    sel.innerHTML = list.map((m) => `<option value="${m}">${esc(span === 'month' ? PdfDoc.monthName(m) : 'ปี พ.ศ. ' + (Number(m) + 543))}</option>`).join('');
    sel.value = list.includes(keep) ? keep : list[0];
    $('#fr-period-l', body).firstChild.textContent = span === 'month' ? 'เลือกเดือน' : 'เลือกปี';
  };
  const preview = () => {
    sum = BorrowCore.flowSummary(state.db, sel.value);
    const t = sum.totals;
    const IN = type !== 'out', OUT = type !== 'in';
    const card = (label, value, sub, money) => `<div class="card stat"><span class="label">${label}</span><span class="value${money ? ' money' : ''}">${value}</span><span class="sub">${sub}</span></div>`;
    const top = (key) => sum.items.filter((x) => x[key + '_qty']).sort((a, b) => b[key + '_value'] - a[key + '_value'] || b[key + '_qty'] - a[key + '_qty']).slice(0, 5)
      .map((x) => `<li>${esc(x.name)} <b>${fmtNum(x[key + '_qty'])}</b> ${esc(x.unit)} <span class="muted small">· ${fmtMoney(x[key + '_value'])} บาท</span></li>`).join('') || '<li class="muted">ไม่มี</li>';
    $('#fr-preview', body).innerHTML = `
      <div class="stats flow-stats">
        ${IN ? card('รับเข้า', fmtNum(t.in_qty), `หน่วย · ${fmtNum(t.in_count)} ครั้ง`) + card('มูลค่ารับเข้า', fmtMoney(t.in_value), 'บาท', true)
          + `<div class="card stat flow-temp"><span class="label">มูลค่าใบส่งของชั่วคราว</span><span class="value money">${fmtMoney(sum.temp.value)}</span>
            <span class="sub">บาท · ${fmtNum(sum.temp.docs)} ใบ · ไม่รวมในมูลค่ารับเข้า จนกว่าจะใส่เลขจริง${sum.temp.count ? ' · <a href="#/tempdn">ดูใบชั่วคราว</a>' : ''}</span></div>` : ''}
        ${OUT ? card('จ่ายออก', fmtNum(t.out_qty), `หน่วย · ${fmtNum(t.out_count)} ใบเบิก`) + card('มูลค่าจ่ายออก', fmtMoney(t.out_value), 'บาท', true) : ''}
      </div>
      ${IN && sum.nodn.count ? `<section class="flow-nodn"><div class="flow-nodn-h"><span><b>ยังไม่มีเลขใบส่งของ ${fmtNum(sum.nodn.count)} รายการ</b>
        <span class="muted small">ไม่รวมในยอดรับเข้า · ใน PDF ไฮไลต์สีเหลืองไว้ · กดที่รายการเพื่อใส่เลข</span></span>
        <span class="flow-temp-v"><b>${fmtMoney(sum.nodn.value)}</b> บาท</span></div>
        <ul>${sum.receipts.filter((x) => x.no_dn).map((x) => `<li><button type="button" data-nodn="${x.id}"><span class="flow-nodn-n"><b>${esc(x.name)}</b>
          <span class="muted small">${fmtDate(x.created_at)} · ${fmtNum(x.qty)} ${esc(x.unit)}${x.supplier ? ' · ' + esc(x.supplier) : ''}</span></span>
          <span class="flow-nodn-v">${fmtMoney(x.value)}</span></button></li>`).join('')}</ul></section>` : ''}
      <div class="grid-2" style="margin-top:14px">
        ${IN ? `<div><h4>รับเข้ามูลค่ามากที่สุด</h4><ol class="top-list">${top('in')}</ol></div>` : ''}
        ${OUT ? `<div><h4>จ่ายออกมูลค่ามากที่สุด</h4><ol class="top-list">${top('out')}</ol></div>` : ''}
      </div>
      <p class="muted small">PDF มี: ยอดรวม${sum.yearly ? ' · สรุปรายเดือน' : ''} · สรุปตามรายการพัสดุ${IN ? ' · รายการรับเข้าทั้งหมด (บริษัท เลขใบส่งของ)' : ''}</p>`;
    const btn = $('#fr-pdf', body);
    btn.innerHTML = `${ICON.doc} สร้าง PDF`;
    btn.onclick = safe(build);
  };
  async function build() {
    const btn = $('#fr-pdf', body);
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> กำลังสร้าง PDF';
    const hud = progressHud('กำลังสร้างรายงาน PDF', 'กรุณารอสักครู่…');
    try {
      const blob = await PdfDoc.buildFlowReport(sum, type, CONFIG.HOSPITAL_NAME, { generatedAt: nowStamp(), staff: CONFIG.STAFF_NAME });
      const name = PdfDoc.flowFileName(sum.period, type);
      hud.success('สร้างรายงานเรียบร้อย', `กดปุ่ม "บันทึก ${name}" เพื่อเก็บไฟล์`);
      btn.innerHTML = `${ICON.doc} บันทึก ${esc(name)}`;
      btn.onclick = safe(async () => { if (await PdfDoc.save(blob, name)) { closeModal(); savedPopup(name); } });
    } catch (e) {
      btn.innerHTML = `${ICON.doc} สร้าง PDF`;
      hud.fail(e.message);
      e.shown = true;
      throw e;
    } finally {
      btn.disabled = false;
    }
  }
  $('#fr-csv', body).addEventListener('click', () => {
    const IN = type !== 'out', OUT = type !== 'in';
    downloadCsv(PdfDoc.flowFileName(sum.period, type).replace('.pdf', ''),
      ['รหัส', 'ชื่อ', 'หน่วย', ...(IN ? ['รับเข้า', 'มูลค่ารับเข้า'] : []), ...(OUT ? ['จ่ายออก', 'มูลค่าจ่ายออก'] : [])],
      sum.items.filter((x) => (IN && x.in_qty) || (OUT && x.out_qty))
        .map((x) => [x.code, x.name, x.unit, ...(IN ? [x.in_qty, x.in_value] : []), ...(OUT ? [x.out_qty, x.out_value] : [])]));
  });
  $$('#fr-type button', body).forEach((b) => b.addEventListener('click', () => {
    type = b.dataset.k;
    $$('#fr-type button', body).forEach((x) => x.classList.toggle('active', x === b));
    preview();
  }));
  $$('#fr-kind button', body).forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.k === span) return;
    const cur = sel.value;
    span = b.dataset.k;
    $$('#fr-kind button', body).forEach((x) => x.classList.toggle('active', x === b));
    fill(span === 'year' ? cur.slice(0, 4) : months.find((m) => m.startsWith(cur)) || thisMonth);
    preview();
  }));
  sel.addEventListener('change', preview);
  $('#fr-preview', body).addEventListener('click', (e) => {
    const b = e.target.closest('[data-nodn]');
    if (b) { const at = { period: sel.value, type }; receiptForm(Number(b.dataset.nodn), () => showFlowReport(at)); }
  });
  $$('#fr-type button', body).forEach((x) => x.classList.toggle('active', x.dataset.k === type));
  $$('#fr-kind button', body).forEach((x) => x.classList.toggle('active', x.dataset.k === span));
  fill(start.period || thisMonth);
  preview();
}

// ===================== รายงานพัสดุคงเหลือ (เจ้าหน้าที่): รายเดือน / รายปี =====================
function showStockReport() {
  const thisMonth = today().slice(0, 7);
  const used = [...state.db.movements, ...state.db.requests].map((x) => x.created_at.slice(0, 7));
  const months = [...new Set([thisMonth, ...used])].filter(Boolean).sort().reverse();
  const years = [...new Set(months.map((m) => m.slice(0, 4)))].sort().reverse();
  const body = openModal('รายงานพัสดุคงเหลือ', `
    <div class="mr-form">
      <div class="segmented" id="sr-kind" role="group" aria-label="ช่วงเวลา">
        <button type="button" data-k="month" class="active">รายเดือน</button><button type="button" data-k="year">รายปี</button></div>
      <div class="fields"><label class="field full" id="sr-period-l">เลือกเดือน<select id="sr-period"></select></label></div>
    </div>
    <div id="sr-preview"></div>
    <div class="actions"><button class="btn" id="sr-csv">ส่งออก CSV</button><span class="spacer"></span><button class="btn primary lg" id="sr-pdf">${ICON.doc} สร้าง PDF</button></div>`);
  let kind = 'month';
  let sum;
  const sel = $('#sr-period', body);
  const fill = (keep) => {
    const list = kind === 'month' ? months : years;
    sel.innerHTML = list.map((m) => `<option value="${m}">${esc(kind === 'month' ? PdfDoc.monthName(m) : 'ปี พ.ศ. ' + (Number(m) + 543))}</option>`).join('');
    sel.value = list.includes(keep) ? keep : list[0];
    $('#sr-period-l', body).firstChild.textContent = kind === 'month' ? 'เลือกเดือน' : 'เลือกปี';
  };
  // ยอด ณ วันที่: สิ้นเดือน/สิ้นปีที่เลือก (งวดปัจจุบัน = วันนี้)
  const asOf = (p) => {
    const end = p.length === 4 ? `${p}-12-31` : BorrowCore.ymd(new Date(Number(p.slice(0, 4)), Number(p.slice(5, 7)), 0));
    return end < today() ? end : today();
  };
  const preview = () => {
    sum = BorrowCore.stockSummary(state.db, sel.value);
    const t = sum.totals;
    $('#sr-preview', body).innerHTML = `
      <div class="stats stock-stats">
        <div class="card stat"><span class="label">จ่ายออก</span><span class="value">${fmtNum(t.issued_qty)}</span><span class="sub">หน่วย · ${fmtNum(t.issued_items)} รายการ</span></div>
        <div class="card stat"><span class="label">มูลค่าที่จ่ายออก</span><span class="value money">${fmtMoney(t.issued_value)}</span><span class="sub">บาท</span></div>
        <div class="card stat"><span class="label">คงเหลือ ณ ${esc(fmtDate(asOf(sel.value)))}</span><span class="value">${fmtNum(t.balance_qty)}</span><span class="sub">หน่วย · ${fmtNum(t.items)} รายการ</span></div>
        <div class="card stat"><span class="label">มูลค่าคงเหลือ</span><span class="value money">${fmtMoney(t.balance_value)}</span><span class="sub">บาท</span></div>
      </div>
      <h4 style="margin-top:14px">จ่ายออกมากที่สุด</h4>
      <ol class="top-list">${sum.issued.slice(0, 5).map((x) => `<li>${esc(x.name)} <b>${fmtNum(x.issued)}</b> ${esc(x.unit)}${x.issued_value ? ` <span class="muted small">· ${fmtMoney(x.issued_value)} บาท</span>` : ''}</li>`).join('') || '<li class="muted">ไม่มีการจ่ายออก</li>'}</ol>
      <p class="muted small">PDF มี: ยอดรวม · พัสดุที่จ่ายออกพร้อมมูลค่า · ยอดคงเหลือทุกรายการ (รับเข้า จ่ายออก คงเหลือ มูลค่าคงเหลือ)</p>`;
    const btn = $('#sr-pdf', body);
    btn.innerHTML = `${ICON.doc} สร้าง PDF`;
    btn.onclick = safe(build);
  };
  async function build() {
    const btn = $('#sr-pdf', body);
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> กำลังสร้าง PDF';
    const hud = progressHud('กำลังสร้างรายงานคงเหลือ', 'กรุณารอสักครู่…');
    try {
      const blob = await PdfDoc.buildStockReport(sum, CONFIG.HOSPITAL_NAME, { generatedAt: nowStamp(), asOf: asOf(sum.period), staff: CONFIG.STAFF_NAME });
      const name = PdfDoc.stockFileName(sum.period);
      hud.success('สร้างรายงานเรียบร้อย', `กดปุ่ม "บันทึก ${name}" เพื่อเก็บไฟล์`);
      btn.innerHTML = `${ICON.doc} บันทึก ${esc(name)}`;
      btn.onclick = safe(async () => { if (await PdfDoc.save(blob, name)) { closeModal(); savedPopup(name); } });
    } catch (e) {
      btn.innerHTML = `${ICON.doc} สร้าง PDF`;
      hud.fail(e.message);
      e.shown = true;
      throw e;
    } finally {
      btn.disabled = false;
    }
  }
  $('#sr-csv', body).addEventListener('click', () => downloadCsv('stock-' + sum.period,
    ['รหัส', 'ชื่อ', 'หน่วย', 'ราคาต่อหน่วย', 'รับเข้า', 'จ่ายออก', 'มูลค่าจ่ายออก', 'คงเหลือ', 'มูลค่าคงเหลือ'],
    sum.items.map((x) => [x.code, x.name, x.unit, x.price, x.received, x.issued, x.issued_value, x.balance, x.balance_value])));
  $$('#sr-kind button', body).forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.k === kind) return;
    const cur = sel.value;
    kind = b.dataset.k;
    $$('#sr-kind button', body).forEach((x) => x.classList.toggle('active', x === b));
    fill(kind === 'year' ? cur.slice(0, 4) : months.find((m) => m.startsWith(cur)) || thisMonth);
    preview();
  }));
  sel.addEventListener('change', preview);
  fill(thisMonth);
  preview();
}
// เวลาปัจจุบันแบบที่บันทึกในระบบ เช่น 2026-10-24 09:15:42
function nowStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${today()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

// ===================== Dashboard (เจ้าหน้าที่) =====================
// มูลค่าคงคลังรวมตอนนี้ (จำนวนคงเหลือ × ราคาต่อหน่วย) — คำนวณใหม่ทุกครั้งที่ข้อมูลจาก Google Sheet อัปเดต
function stockValueView() {
  let value = 0, qty = 0, priced = 0, noPrice = 0, count = 0;
  const cats = {};
  for (const i of state.db.items) {
    if (!i.active && !i.available_qty) continue;
    count++;
    const q = Math.max(0, i.available_qty);
    // ยอดติดลบ = มูลค่าติดลบ (จ่ายไปก่อนรับเข้า) ให้ตรงกับช่อง (4) ของรายงานบัญชีวัสดุ
    const v = i.available_qty * (i.price || 0);
    qty += q;
    value += v;
    if (i.price > 0) priced++; else if (q) noPrice++;
    const c = i.category || 'ไม่ระบุหมวด';
    cats[c] = (cats[c] || 0) + v;
  }
  return { value: round2(value), qty, count, priced, noPrice, cats: Object.entries(cats).sort((a, b) => b[1] - a[1]) };
}
function stockValueCard() {
  const s = stockValueView();
  return `<section class="card value-card" aria-live="polite">
      <div class="vc-main">
        <span class="vc-label"><span class="live-dot" aria-hidden="true"></span> มูลค่าพัสดุในคลังตอนนี้</span>
        <b class="vc-value">${fmtMoney(s.value)} <small>บาท</small></b>
        <span class="vc-sub">${fmtNum(s.count)} รายการ · ${fmtNum(s.qty)} หน่วย · ${state.syncedAt ? 'อัปเดต ' + state.syncedAt.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' น.' : 'ข้อมูลล่าสุด'}</span>
      </div>
      <div class="vc-side">
        ${s.cats.slice(0, 3).map(([c, v]) => `<span><em>${esc(c)}</em><b>${fmtMoney(v)}</b></span>`).join('')}
        ${s.noPrice ? `<a href="#/items" class="vc-warn">${fmtNum(s.noPrice)} รายการมีของแต่ยังไม่ใส่ราคา</a>` : ''}
      </div>
    </section>`;
}

// ===================== งานวันนี้ (หน้าแรกของเจ้าหน้าที่) =====================
// คนที่มารอที่เคาน์เตอร์ · ใบที่ต้องจัด · ใบที่จัดเสร็จรอรับ · เรื่องด่วน (หมดอายุ ≤ 30 วัน, ใบส่งของชั่วคราว) · ทางลัด
function minutesAgo(at) {
  const m = Math.max(0, Math.round((Date.now() - new Date(at.replace(' ', 'T'))) / 60e3));
  return m < 1 ? 'เพิ่งมาถึง' : m < 60 ? `รอ ${m} นาที` : `รอ ${Math.floor(m / 60)} ชม. ${m % 60} นาที`;
}
function todayRow(r, extra) {
  const v = requestView(r);
  return `<li><div class="row today-row" data-request="${r.id}">
    <div class="row-body">
      <div class="row-title">${esc(r.request_no)} <span class="muted small" style="font-weight:400">· ${esc(r.department)} · ${esc(r.borrower_name)}</span> ${stagePill(r)}</div>
      <div class="row-sub">${fmtNum(v.items.length)} รายการ · ส่งเมื่อ ${fmtDateTime(r.created_at)}${extra ? ` · <b class="today-wait">${extra}</b>` : ''}</div>
      ${itemLines(v.items, 3)}
    </div>
    <div class="today-act">${r.received_at ? '' : `${stageButtons(r)}${r.arrived_at || r.prep === 'ready' ? `<button type="button" class="btn sm primary" data-stop data-rcv="${r.id}">รับของแล้ว</button>` : ''}`}</div>
  </div></li>`;
}
function renderToday(page) {
  page.insertAdjacentHTML('beforeend', `
    <div class="page-head-row">
      <div class="page-head"><h1>งานวันนี้</h1><p class="lead">${esc(new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</p></div>
      <div class="head-actions"><a class="btn" href="#/request">${ICON.withdraw} เบิกแทนผู้เบิก</a><button class="btn primary" id="td-recv">${ICON.truck} รับพัสดุเข้า</button></div>
    </div>
    ${oldServerNote()}
    <div id="td-body"></div>`);
  $('#td-recv').addEventListener('click', () => receiveBatchForm(''));
  const draw = () => {
    const body = $('#td-body');
    if (!body) return;
    const w = BorrowCore.todayWork(state.db, today());
    const todayN = state.db.requests.filter((r) => r.created_at.startsWith(today())).length;
    const { low, exp, temp } = alertsView();
    const urgent = exp.filter((x) => x.expired || x.days <= 30);
    const sec = (id, title, sub, rows, empty) => `<section class="card today-sec" id="${id}">
      <div class="card-head"><h3>${title} <span class="today-n">${fmtNum(rows.length)}</span></h3>${sub ? `<span class="muted small">${sub}</span>` : ''}</div>
      <ul class="rows">${rows.join('') || `<li class="empty">${empty}</li>`}</ul></section>`;
    body.innerHTML = `
      <div class="stats">
        <a class="card stat" href="#/requests?tab=today"><span class="label">ใบเบิกวันนี้</span><span class="value">${fmtNum(todayN)}</span><span class="sub">ใบ</span></a>
        <button type="button" class="card stat${w.arrived.length ? ' warn' : ''}" data-scroll="td-arrived"><span class="label">มารอที่เคาน์เตอร์</span><span class="value">${fmtNum(w.arrived.length)}</span><span class="sub">คน</span></button>
        <button type="button" class="card stat" data-scroll="td-prep"><span class="label">ต้องจัด</span><span class="value">${fmtNum(w.toPrep.length)}</span><span class="sub">ใบ (7 วันล่าสุด)</span></button>
        <button type="button" class="card stat" data-scroll="td-ready"><span class="label">พร้อมรับ</span><span class="value">${fmtNum(w.ready.length)}</span><span class="sub">ใบ รอผู้เบิกมารับ</span></button>
      </div>
      ${w.arrived.length ? sec('td-arrived', 'มารอที่เคาน์เตอร์', 'ผู้เบิกสแกนตั๋วแล้ว', w.arrived.map((r) => todayRow(r, minutesAgo(r.arrived_at))), '') : ''}
      ${sec('td-prep', 'ต้องจัด', 'กด "เริ่มจัด" แล้ว "พร้อมรับ" ผู้เบิกเห็นในหน้าเช็คตั๋ว', w.toPrep.map((r) => todayRow(r)), 'ไม่มีใบเบิกที่ต้องจัด')}
      ${sec('td-ready', 'รอผู้เบิกมารับ', '', w.ready.map((r) => todayRow(r)), 'ไม่มีใบที่จัดเสร็จค้างอยู่')}
      <section class="card today-sec today-urgent">
        <div class="card-head"><h3>เรื่องด่วน</h3></div>
        <ul class="rows">
          ${urgent.length ? `<li><button type="button" class="row today-alert out" data-alerts="exp"><span>${ICON.warn}</span><span><b>หมดอายุ / ใกล้หมดอายุภายใน 30 วัน ${fmtNum(urgent.length)} ล็อต</b></span><span class="chev">${ICON.chev}</span></button></li>` : ''}
          ${temp.length ? `<li><button type="button" class="row today-alert low" data-alerts="temp"><span>${ICON.truck}</span><span><b>ใบส่งของชั่วคราว ${fmtNum(temp.length)} ใบ</b> ยังไม่ได้ใส่เลขที่จริง</span><span class="chev">${ICON.chev}</span></button></li>` : ''}
          <li><button type="button" class="row today-alert" data-alerts="low"><span>${ICON.box}</span><span>ของใกล้หมด / ถึงจุดสั่งซื้อ <b>${fmtNum(low.length)}</b> รายการ</span><span class="chev">${ICON.chev}</span></button></li>
        </ul>
      </section>
      <div class="shortcuts">
        <a class="card shortcut" href="#/scan"><span class="sc-ic">${SCAN_ICON.qr}</span><span><b>สแกนตั๋ว · พิมพ์ใบเบิก</b><small>ยิง QR แล้วใบเบิกพิมพ์ออกทันที</small></span></a>
        <a class="card shortcut" href="#/board"><span class="sc-ic tv">${ICON.tv}</span><span><b>Live board</b><small>เปิดบนจอทีวีห้องพัสดุ</small></span></a>
        <a class="card shortcut" href="#/dashboard"><span class="sc-ic">${ICON.withdraw}</span><span><b>ภาพรวม</b><small>สต็อก มูลค่า และกราฟ</small></span></a>
      </div>`;
    bindRowClicks(body);
    $$('[data-alerts]', body).forEach((b) => b.addEventListener('click', () => showAlerts(b.dataset.alerts)));
    $$('[data-scroll]', body).forEach((b) => b.addEventListener('click', () => document.getElementById(b.dataset.scroll)?.scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'start' })));
  };
  redrawToday = draw;
  draw();
  // ดึงข้อมูลใหม่ทุก 1 นาที ให้เห็นคนที่เพิ่งสแกนตั๋วที่เคาน์เตอร์
  pageTimer = setInterval(() => { if (document.visibilityState === 'visible') syncFromSheet(); }, 60e3);
}

function renderDashboard(page) {
  const items = itemsView().filter((i) => i.active);
  const reqs = requestsView();
  const day = today();
  const month = day.slice(0, 7);
  const todayReqs = reqs.filter((r) => r.created_at.startsWith(day));
  const waiting = reqs.filter((r) => !r.received_at);
  const waitToday = todayReqs.filter((r) => !r.received_at).sort((x, y) => x.created_at.localeCompare(y.created_at));
  const oldest = waiting.slice().sort((x, y) => x.created_at.localeCompare(y.created_at))[0];
  const gotToday = todayReqs.length - waitToday.length;
  const out = items.filter((i) => i.available_qty <= 0);
  const al = alertsView();
  const fy = BorrowCore.fiscalYear(day);
  const risk = budgetView(fy).departments.filter((d) => ['warn', 'over'].includes(budgetTone(d)));
  const tasks = [
    ['clipboard', waiting.length, 'ใบเบิกยังไม่รับของ', oldest ? `เก่าสุดรอ ${waitText(oldest.created_at)}` : 'รับครบทุกใบแล้ว', '#/requests?rcv=no'],
    ['bottle', out.length, 'ของหมด ต้องสั่ง', out.slice(0, 2).map((i) => i.name).join(', ') || 'ไม่มีรายการที่หมด', '#/items?show=out'],
    ['box', al.temp.length, 'ใบส่งของรอเลขจริง', al.temp.slice(0, 2).map((t) => t.ref || t.delivery_no || '').filter(Boolean).join(', ') || 'ไม่มีใบชั่วคราวค้าง', '#/tempdn'],
    ['capsule', al.exp.length, 'ล็อตใกล้หมดอายุ', `ภายใน ${fmtNum(EXPIRY_MONTHS)} เดือน`, 'alerts'],
    ['chart', risk.length, 'แผนกเสี่ยงใช้เกินงบ', risk.slice(0, 3).map((d) => d.name).join(', ') || `ปีงบ ${fy} อยู่ในงบทุกแผนก`, '#/budget'],
  ];
  const pending = tasks.filter((t) => t[1] > 0).length;
  // ใบเบิกรายเดือน 6 เดือนล่าสุด
  const months = [];
  for (let k = 5; k >= 0; k--) { const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 - k, 1); months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }
  const perMonth = months.map((m) => reqs.filter((r) => r.created_at.startsWith(m)).length);
  const maxM = Math.max(1, ...perMonth);
  const mShort = (m) => new Date(m + '-01T00:00:00').toLocaleDateString('th-TH', { month: 'short' });
  // สัดส่วนใบเบิกตามหน่วยงาน (เดือนนี้)
  const monthReqs = reqs.filter((r) => r.created_at.startsWith(month));
  const dc = {};
  monthReqs.forEach((r) => { dc[r.department] = (dc[r.department] || 0) + 1; });
  const share = Object.entries(dc).sort((x, y) => y[1] - x[1]);
  const shareRows = share.length > 4 ? [...share.slice(0, 3), ['อื่น ๆ', share.slice(3).reduce((t, x) => t + x[1], 0)]] : share;
  const lowList = al.low.slice(0, 7);
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'สวัสดีตอนเช้า' : hour < 17 ? 'สวัสดี' : 'สวัสดีตอนเย็น';
  const nowTh = new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const pct = todayReqs.length ? gotToday / todayReqs.length : 0;
  const reqRow = (r) => `<li class="row v2-row" data-request="${r.id}">
      ${deptBadge(r.department)}
      <div class="row-body"><div class="row-title">${esc(r.borrower_name)}</div>
        <div class="row-sub">${esc(r.request_no)} · ${fmtTime(r.created_at)} · ${fmtNum(r.items.length)} รายการ${r.total ? ` · ฿${fmtMoney(r.total)}` : ''}</div></div>
      <div class="row-end">${r.received_at ? tag('good', 'รับแล้ว') : tag(Date.now() - parseStamp(r.created_at).getTime() > 30 * 60e3 ? 'warn' : 'info', `รอ ${waitText(r.created_at)}`)}</div>
    </li>`;
  page.insertAdjacentHTML('beforeend', `
    <p class="dash-date muted">${esc(nowTh)} · ${new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.</p>
    <section class="dash-hero">
      <div class="dh-text">
        <p class="eyebrow">ภาพรวมวันนี้</p>
        <h1>${hello} <span class="dh-name">${esc(state.me?.name || 'เจ้าหน้าที่พัสดุ')}</span></h1>
        <p class="lead">มีใบเบิกยังไม่รับของ <b>${fmtNum(waiting.length)} ใบ</b> · งานค้างทั้งหมด ${fmtNum(pending)} เรื่อง</p>
        <div class="dh-acts">
          <a class="btn primary" href="#/requests?rcv=no">ดูใบเบิกที่ยังไม่รับ</a>
          <button type="button" class="btn" id="dash-recv">${ICON.truck} รับพัสดุเข้า</button>
          <a class="btn" href="#/scan">${SCAN_ICON.qr} สแกนตั๋ว</a>
        </div>
      </div>
      <img class="dh-art" src="img/hero.webp" alt="" width="1099" height="878">
      <div class="dh-ring">
        <div class="ring" style="--p:${pct}" role="img" aria-label="รับของแล้ว ${gotToday} จาก ${todayReqs.length} ใบวันนี้"><b>${fmtNum(gotToday)}<small>/${fmtNum(todayReqs.length)}</small></b><span>รับแล้ววันนี้</span></div>
        <div class="dh-old">${waitToday[0]
          ? `<small>เก่าสุดรอ</small><b>${esc(waitText(waitToday[0].created_at))}</b><span>${esc(waitToday[0].department)} · ${esc(waitToday[0].borrower_name)}</span>`
          : `<small>ใบเบิกวันนี้</small><b>${todayReqs.length ? 'รับครบแล้ว' : 'ยังไม่มี'}</b><span>${fmtNum(todayReqs.length)} ใบ</span>`}</div>
      </div>
    </section>
    <div class="dash-sec-h"><h2>งานวันนี้</h2>${pending ? tag('warn', `ค้าง ${fmtNum(pending)} เรื่อง`) : tag('good', 'ไม่มีงานค้าง')}</div>
    <div class="task-row">${tasks.map(([img, n, t, sub, href]) => `<${href === 'alerts' ? 'button type="button" data-alerts' : `a href="${href}"`} class="task${n ? '' : ' zero'}">
        <img src="img/${img}.webp" alt="" width="56" height="56"><b class="task-n">${fmtNum(n)}</b>
        <span class="task-t">${esc(t)}</span><span class="task-s">${esc(sub)}</span></${href === 'alerts' ? 'button' : 'a'}>`).join('')}</div>
    <div class="dash-grid">
      <section class="card dash-card">
        <div class="card-head"><h3>ใบเบิกรายเดือน</h3><span class="muted small">6 เดือนล่าสุด · หน่วย: ใบ</span></div>
        <div class="mbars" role="img" aria-label="${esc(months.map((m, k) => `${mShort(m)} ${perMonth[k]} ใบ`).join(', '))}">${months.map((m, k) => `<a class="mbar${k === 5 ? ' now' : ''}" href="#/requests?m=${m}"><b>${fmtNum(perMonth[k])}</b><span style="--h:${perMonth[k] / maxM}"></span><small>${esc(mShort(m))}</small></a>`).join('')}</div>
      </section>
      <section class="card dash-card">
        <div class="card-head"><h3>เบิกตามหน่วยงาน</h3><span class="muted small">${esc(PdfDoc.monthName(month))}</span></div>
        <div class="share">${shareRows.map(([d, n]) => `<div class="share-row"><span>${esc(d)}</span><i><em style="width:${Math.round((n / monthReqs.length) * 100)}%;--dc:${d === 'อื่น ๆ' ? '#9fb7da' : deptColor(d)}"></em></i><b>${Math.round((n / monthReqs.length) * 100)}%</b></div>`).join('') || '<p class="muted small">ยังไม่มีใบเบิกเดือนนี้</p>'}</div>
      </section>
    </div>
    <div class="dash-grid even">
      <section class="card">
        <div class="card-head"><h3>ใบเบิกวันนี้</h3><a href="#/requests?tab=today" class="link">ทั้งหมด ›</a></div>
        <ul class="rows">${todayReqs.slice(0, 6).map(reqRow).join('') || (reqs.length ? `<li class="v2-empty small-empty"><span class="muted">ยังไม่มีใบเบิกวันนี้ · ล่าสุด</span></li>${reqs.slice(0, 3).map(reqRow).join('')}` : '<li class="v2-empty small-empty"><img src="img/clipboard.webp" alt="" width="72" height="72"><span class="muted">ยังไม่มีใบเบิก</span></li>')}</ul>
      </section>
      <section class="card">
        <div class="card-head"><h3>ใกล้หมด · ต้องสั่ง</h3><a href="#/reports" class="link">รายงานคงเหลือ ›</a></div>
        <ul class="rows">${lowList.map((i) => `<li class="row v2-row" data-item="${i.id}">${artImg(i, 'item-art')}
          <div class="row-body"><div class="row-title">${esc(i.name)}</div><div class="row-sub">${esc(i.code)} · จุดสั่งซื้อ ${fmtNum(i.min_qty)}</div></div>
          <div class="row-end">${tag(i.available_qty <= 0 ? 'bad' : 'warn', `${fmtNum(i.available_qty)} / ${fmtNum(i.min_qty)}`)}</div></li>`).join('') ||
          '<li class="v2-empty small-empty"><img src="img/box.webp" alt="" width="72" height="72"><span class="muted">สต็อกทุกรายการอยู่ในระดับปกติ</span></li>'}</ul>
      </section>
    </div>`);
  $('#dash-recv').addEventListener('click', () => receiveBatchForm(''));
  $('[data-alerts]', page)?.addEventListener('click', () => showAlerts());
  bindRowClicks(page);
}

// ===================== สถิติผู้ใช้งาน (เจ้าหน้าที่) =====================
// คิดจากใบเบิก: ผู้ใช้งาน = ชื่อผู้เบิก (ชื่อ-นามสกุล) ไม่ซ้ำกัน · เลือกช่วงเวลาและแผนกได้
const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const monLabel = (ym) => `${TH_MON[Number(ym.slice(5, 7)) - 1]} ${String(Number(ym.slice(0, 4)) + 543).slice(2)}`;
const monShort = (ym) => TH_MON[Number(ym.slice(5, 7)) - 1];
const personKey = (name) => String(name || '').trim().replace(/\s+/g, ' ');
const WEEKDAYS = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];
// คอลัมน์แท่ง 1 ชุดข้อมูล (สีเดียว) · rows = [{ label, value, tip }]
function columnChart(rows, unit) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return `<div class="uc-cols" role="img" aria-label="${esc(rows.map((r) => `${r.label} ${r.value} ${unit}`).join(', '))}">
    <span class="uc-max">${fmtNum(max)}</span>
    ${rows.map((r) => `<div class="uc-col" data-tip="${esc(r.tip || `${r.label}: ${fmtNum(r.value)} ${unit}`)}">
      <span class="uc-bar" style="height:${r.value ? Math.max(2, (r.value / max) * 100) : 0}%"></span>
      <span class="uc-x">${esc(r.label)}</span></div>`).join('')}
  </div>`;
}
function renderUsers(page) {
  const params = hashParams();
  const fy = BorrowCore.fiscalYear(today());
  const ranges = { 30: '30 วัน', 90: '3 เดือน', fy: `ปีงบ ${fy}`, all: 'ทั้งหมด' };
  let range = ranges[params.get('r')] ? params.get('r') : '90';
  let dept = params.get('d') || '';
  const depts = [...new Set(state.db.requests.map((r) => r.department))].filter(Boolean).sort();
  page.insertAdjacentHTML('beforeend', `
    <div class="page-head"><h1>สถิติผู้ใช้งาน</h1><p class="lead">ใครเบิกบ่อย แผนกไหนใช้งานมาก และช่วงเวลาที่มีคนเบิก (คิดจากใบเบิก · ผู้ใช้ 1 คน = ชื่อ-นามสกุลผู้เบิก)</p></div>
    <div class="toolbar">
      <div class="segmented" id="u-range" role="group" aria-label="ช่วงเวลา">${Object.entries(ranges).map(([k, v]) => `<button type="button" data-v="${k}">${v}</button>`).join('')}</div>
      <select id="u-dept" aria-label="แผนก" style="width:auto"><option value="">ทุกแผนก</option>${depts.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}</select>
      <span class="spacer"></span>
      <button class="btn" id="u-export">ส่งออก CSV</button>
    </div>
    <div class="stats" id="u-stats"></div>
    <div class="grid-2">
      <section class="card"><div class="card-head"><h3>ใบเบิกรายเดือน</h3><span class="muted small u-span"></span></div><div class="uc-wrap" id="u-docs"></div></section>
      <section class="card"><div class="card-head"><h3>ผู้ใช้งานรายเดือน</h3><span class="muted small u-span"></span></div><div class="uc-wrap" id="u-people"></div></section>
    </div>
    <section class="card"><div class="card-head"><h3>ช่วงเวลาที่มีคนเบิก</h3><span class="muted small" id="u-heat-sub"></span></div><div class="uc-wrap" id="u-heat"></div></section>
    <section class="card">
      <div class="card-head"><h3>ผู้ใช้งาน</h3><div class="search u-search">${ICON.search}<input type="search" id="u-q" placeholder="ค้นหาชื่อหรือแผนก"></div></div>
      <div class="table-wrap"><table class="u-table">
        <thead><tr><th class="num">#</th><th>ผู้เบิก</th><th>แผนก</th><th>ใบเบิก</th><th class="num">รายการ</th><th class="num">มูลค่า (บาท)</th><th>ใช้ล่าสุด</th></tr></thead>
        <tbody id="u-body"></tbody></table></div>
    </section>
    <section class="card">
      <div class="card-head"><h3>แผนก</h3></div>
      <div class="table-wrap"><table class="u-table">
        <thead><tr><th>แผนก</th><th class="num">ผู้ใช้ (คน)</th><th>ใบเบิก</th><th class="num">มูลค่า (บาท)</th></tr></thead>
        <tbody id="u-dept-body"></tbody></table></div>
    </section>`);

  const inDept = (r) => !dept || r.department === dept;
  const since = () => {
    if (range === 'all') return '';
    if (range === 'fy') return BorrowCore.fiscalRange(fy).start;
    const d = new Date();
    d.setDate(d.getDate() - Number(range) + 1);
    return BorrowCore.ymd(d);
  };
  let people = [];
  const draw = () => {
    const qs = new URLSearchParams();
    if (range !== '90') qs.set('r', range);
    if (dept) qs.set('d', dept);
    history.replaceState(null, '', `#/users${qs.toString() ? '?' + qs : ''}`);
    $$('#u-range button').forEach((b) => b.classList.toggle('active', b.dataset.v === range));
    const from = since();
    const all = requestsView().filter(inDept);
    const reqs = all.filter((r) => !from || r.created_at.slice(0, 10) >= from);
    // ใช้ครั้งแรกเมื่อไร (ทุกช่วงเวลา) → นับผู้ใช้ใหม่ในช่วงที่เลือก
    const first = new Map();
    all.forEach((r) => { const k = personKey(r.borrower_name); if (!first.has(k) || r.created_at < first.get(k)) first.set(k, r.created_at); });
    const map = new Map();
    reqs.forEach((r) => {
      const k = personKey(r.borrower_name);
      const p = map.get(k) || { name: k, depts: new Map(), docs: 0, lines: 0, value: 0, last: '' };
      p.docs += 1;
      p.lines += r.items.length;
      p.value += r.total;
      p.depts.set(r.department, (p.depts.get(r.department) || 0) + 1);
      if (r.created_at > p.last) p.last = r.created_at;
      map.set(k, p);
    });
    people = [...map.values()].sort((a, b) => b.docs - a.docs || b.value - a.value || a.name.localeCompare(b.name, 'th'));
    const fresh = people.filter((p) => (first.get(p.name) || '').slice(0, 10) >= (from || '0000')).length;
    const activeDepts = new Set(reqs.map((r) => r.department)).size;
    const tile = (label, value, sub) => `<div class="card stat"><span class="label">${label}</span><span class="value">${value}</span><span class="sub">${sub}</span></div>`;
    $('#u-stats').innerHTML = tile('ผู้ใช้งาน', fmtNum(people.length), 'คน') + tile('ใบเบิก', fmtNum(reqs.length), 'ใบ') +
      tile('เฉลี่ยต่อคน', people.length ? (reqs.length / people.length).toLocaleString('th-TH', { maximumFractionDigits: 1 }) : '0', 'ใบ / คน') +
      tile('ผู้ใช้ใหม่', fmtNum(range === 'all' ? people.length : fresh), range === 'all' ? 'คน (ทั้งหมด)' : 'คน (เบิกครั้งแรกในช่วงนี้)') +
      (dept ? '' : tile('แผนกที่ใช้งาน', fmtNum(activeDepts), 'แผนก'));

    // 12 เดือนล่าสุด (ตามแผนกที่เลือก ไม่ขึ้นกับช่วงเวลา)
    const months = [];
    const d = new Date();
    d.setDate(1);
    for (let i = 11; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); months.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`); }
    const byMonth = months.map((m) => {
      const rs = all.filter((r) => r.created_at.startsWith(m));
      return { m, docs: rs.length, people: new Set(rs.map((r) => personKey(r.borrower_name))).size };
    });
    page.querySelectorAll('.u-span').forEach((el) => { el.textContent = `${monLabel(months[0])} – ${monLabel(months[11])}`; });
    $('#u-docs').innerHTML = columnChart(byMonth.map((x) => ({ label: monShort(x.m), value: x.docs, tip: `${PdfDoc.monthName(x.m)}: ${fmtNum(x.docs)} ใบ` })), 'ใบ');
    $('#u-people').innerHTML = columnChart(byMonth.map((x) => ({ label: monShort(x.m), value: x.people, tip: `${PdfDoc.monthName(x.m)}: ${fmtNum(x.people)} คน` })), 'คน');

    // ตารางความร้อน วัน × ชั่วโมง (สีเดียว เข้มขึ้นตามจำนวน)
    const grid = WEEKDAYS.map(() => Array(24).fill(0));
    reqs.forEach((r) => {
      const t = new Date(r.created_at.replace(' ', 'T'));
      if (!isNaN(t)) grid[(t.getDay() + 6) % 7][t.getHours()] += 1;
    });
    const hmax = Math.max(1, ...grid.flat());
    const used = grid.flat().filter(Boolean).length;
    let peak = null;
    grid.forEach((row, w) => row.forEach((n, h) => { if (n && (!peak || n > peak.n)) peak = { n, w, h }; }));
    $('#u-heat-sub').textContent = peak ? `เบิกมากที่สุด: วัน${['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'][peak.w]} ${String(peak.h).padStart(2, '0')}:00–${String(peak.h + 1).padStart(2, '0')}:00 น. (${fmtNum(peak.n)} ใบ)` : '';
    const step = (n) => (n ? Math.min(5, Math.ceil((n / hmax) * 5)) : 0);
    $('#u-heat').innerHTML = used ? `<div class="uh" role="img" aria-label="จำนวนใบเบิกแยกตามวันและชั่วโมง">
      <span></span>${Array.from({ length: 24 }, (_, h) => `<span class="uh-h">${h % 3 ? '' : String(h).padStart(2, '0')}</span>`).join('')}
      ${grid.map((row, w) => `<span class="uh-d">${WEEKDAYS[w]}</span>${row.map((n, h) => `<span class="uh-c s${step(n)}" data-tip="${WEEKDAYS[w]} ${String(h).padStart(2, '0')}:00–${String(h + 1).padStart(2, '0')}:00 น. · ${fmtNum(n)} ใบ"></span>`).join('')}`).join('')}
    </div>
    <div class="uh-legend"><span>น้อย</span>${[1, 2, 3, 4, 5].map((s) => `<i class="uh-c s${s}"></i>`).join('')}<span>มาก</span></div>` : '<p class="empty">ยังไม่มีใบเบิกในช่วงนี้</p>';

    drawPeople();

    const dmap = new Map();
    reqs.forEach((r) => {
      const x = dmap.get(r.department) || { name: r.department, people: new Set(), docs: 0, value: 0 };
      x.people.add(personKey(r.borrower_name));
      x.docs += 1;
      x.value += r.total;
      dmap.set(r.department, x);
    });
    const drows = [...dmap.values()].sort((a, b) => b.docs - a.docs);
    const dmax = Math.max(1, ...drows.map((x) => x.docs));
    $('#u-dept-body').innerHTML = drows.map((x) => `<tr><td><b>${esc(x.name)}</b><div class="muted small">${esc(state.db.departments.find((d) => d.name === x.name)?.full_name || '')}</div></td>
      <td class="num">${fmtNum(x.people.size)}</td><td>${meter(x.docs, dmax, 'ใบ')}</td><td class="num">${x.value ? fmtMoney(x.value) : '-'}</td></tr>`).join('') ||
      '<tr><td colspan="4" class="empty">ยังไม่มีใบเบิกในช่วงนี้</td></tr>';
  };
  const meter = (n, max, unit) => `<div class="u-meter"><span class="u-meter-bar"><i style="width:${(n / max) * 100}%"></i></span><span class="u-meter-n">${fmtNum(n)} ${unit}</span></div>`;
  const drawPeople = () => {
    const q = $('#u-q').value.trim().toLowerCase();
    const max = Math.max(1, ...people.map((p) => p.docs));
    const rows = people.map((p, i) => ({ ...p, rank: i + 1 })).filter((p) => !q || (p.name + ' ' + [...p.depts.keys()].join(' ')).toLowerCase().includes(q));
    $('#u-body').innerHTML = rows.slice(0, 300).map((p) => `<tr class="clickable" data-person="${esc(p.name)}">
      <td class="num muted">${p.rank}</td><td><b>${esc(p.name)}</b></td>
      <td>${[...p.depts.keys()].map(esc).join(', ')}</td>
      <td>${meter(p.docs, max, 'ใบ')}</td><td class="num">${fmtNum(p.lines)}</td><td class="num">${p.value ? fmtMoney(p.value) : '-'}</td>
      <td>${fmtDateTime(p.last)}</td></tr>`).join('') || `<tr><td colspan="7" class="empty">${q ? 'ไม่พบผู้ใช้' : 'ยังไม่มีใบเบิกในช่วงนี้'}</td></tr>`;
  };
  // แตะชื่อ → ดูใบเบิกของคนนั้นในหน้าประวัติเบิก
  $('#u-body').addEventListener('click', (e) => {
    const tr = e.target.closest('[data-person]');
    if (tr) location.hash = `#/requests?q=${encodeURIComponent(tr.dataset.person)}`;
  });
  $('#u-q').addEventListener('input', drawPeople);
  $('#u-range').addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) { range = b.dataset.v; draw(); } });
  $('#u-dept').value = dept;
  $('#u-dept').addEventListener('change', (e) => { dept = e.target.value; draw(); });
  $('#u-export').addEventListener('click', () => downloadCsv(`users-${range}${dept ? '-' + dept : ''}`,
    ['ผู้เบิก', 'แผนก', 'ใบเบิก', 'รายการ', 'มูลค่า (บาท)', 'ใช้ล่าสุด'],
    people.map((p) => [p.name, [...p.depts.keys()].join(', '), p.docs, p.lines, round2(p.value), p.last])));
  bindChartTips(page);
  draw();
}
// ป้ายข้อมูลเมื่อชี้/แตะแท่งกราฟหรือช่องตาราง ([data-tip])
function bindChartTips(root) {
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  root.append(tip);
  const show = (e) => {
    const t = e.target.closest('[data-tip]');
    if (!t || !root.contains(t)) { tip.hidden = true; return; }
    tip.textContent = t.dataset.tip;
    tip.hidden = false;
    const r = t.getBoundingClientRect();
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    tip.style.top = `${Math.max(8, r.top - tip.offsetHeight - 8)}px`;
  };
  root.addEventListener('pointerover', show);
  root.addEventListener('pointerdown', show);
  root.addEventListener('pointerleave', () => { tip.hidden = true; });
}
window.addEventListener('scroll', () => { document.querySelectorAll('.chart-tip').forEach((t) => { t.hidden = true; }); }, { passive: true });

// ===================== Movements =====================
const MOVE_TONE = { receive: 'good', withdraw: 'info', adjust: 'warn', lost: 'bad', cancel: 'plain' };
const moveTag = (m) => tag(MOVE_TONE[m.type] || 'plain', esc(MOVE[m.type] || m.type));
function renderMovements(page) {
  page.insertAdjacentHTML('beforeend', `
    <div class="page-head-row">
      <div class="page-head"><h1>ความเคลื่อนไหวสต็อก</h1><p class="lead">ทุกการรับเข้า จ่ายออก ตรวจนับ และตัดชำรุด พร้อมยอดคงเหลือหลังทำรายการ</p></div>
      <div class="head-actions"><button class="btn" id="m-export">${IC_DL}ส่งออก CSV</button></div>
    </div>
    <div class="v2-bar">
      <div class="search">${ICON.search}<input type="search" id="m-q" placeholder="ค้นหาพัสดุ รหัส เลขที่เอกสาร หรือบริษัท"></div>
      <div class="segmented" id="m-type" role="group" aria-label="ประเภท">
        <button type="button" data-v="">ทั้งหมด</button>${['receive', 'withdraw', 'adjust', 'lost'].map((k) => `<button type="button" data-v="${k}">${k === 'adjust' ? 'ปรับยอด' : k === 'lost' ? 'ชำรุด/สูญหาย' : MOVE[k]}</button>`).join('')}
      </div>
    </div>
    <div class="v2-bar chips-bar m-dates">
      <label class="check">ตั้งแต่ ${dateInput('', '', { id: 'm-from', cls: 'date-sm' })}</label>
      <label class="check">ถึง ${dateInput('', '', { id: 'm-to', cls: 'date-sm' })}</label>
      <span class="muted small" id="m-sum"></span>
    </div>
    <div class="m-stats" id="m-stats"></div>
    <section class="card"><div class="table-wrap"><table class="m-table">
      <thead><tr><th>เวลา</th><th>ประเภท</th><th>พัสดุ</th><th class="num">จำนวน</th><th class="num">คงเหลือ</th><th>อ้างอิง / หมายเหตุ</th></tr></thead>
      <tbody id="m-body"></tbody>
    </table></div></section>`);
  let type = '';
  const filtered = () => {
    const q = $('#m-q').value.trim().toLowerCase(), from = parseThDate($('#m-from').value) || '', to = parseThDate($('#m-to').value) || '';
    return state.db.movements.filter((m) => {
      if ((type && m.type !== type) || (from && m.created_at.slice(0, 10) < from) || (to && m.created_at.slice(0, 10) > to)) return false;
      if (!q) return true;
      const i = itemById(m.item_id);
      return [i?.name, i?.code, m.request_no, m.supplier, m.delivery_no, m.note].some((v) => String(v || '').toLowerCase().includes(q));
    }).sort((a, b) => b.id - a.id);
  };
  const PAGE = 300;
  let limit = PAGE;
  const draw = () => {
    $$('#m-type button').forEach((b) => b.classList.toggle('active', b.dataset.v === type));
    const all = filtered();
    const sum = {};
    all.forEach((m) => { const x = sum[m.type] || (sum[m.type] = { qty: 0, n: 0 }); x.qty += m.qty; x.n++; });
    $('#m-stats').innerHTML = ['receive', 'withdraw', 'adjust', 'lost'].map((k) => `<button type="button" class="m-stat${type === k ? ' on' : ''}" data-v="${k}">
      ${tag(MOVE_TONE[k], esc(MOVE[k]))}<b>${(sum[k]?.qty || 0) > 0 ? '+' : ''}${fmtNum(sum[k]?.qty || 0)}</b><small>${fmtNum(sum[k]?.n || 0)} รายการ</small></button>`).join('');
    $('#m-sum').textContent = `${fmtNum(all.length)} รายการ`;
    let day = '';
    $('#m-body').innerHTML = all.slice(0, limit).map((m) => {
      const i = itemById(m.item_id);
      const d = m.created_at.slice(0, 10);
      const h = d !== day ? `<tr class="day-row"><td colspan="6">${esc(dayLabel(d))}</td></tr>` : '';
      day = d;
      return `${h}<tr><td class="m-time">${fmtTime(m.created_at)}</td><td>${moveTag(m)}</td><td>${esc(i?.name)}<div class="muted small">${esc(i?.code)}</div></td>
        <td class="num m-qty ${m.qty > 0 ? 'pos' : 'neg'}">${m.qty > 0 ? '+' : ''}${fmtNum(m.qty)}</td>
        <td class="num">${fmtNum(m.available_after)}</td>
        <td>${esc(m.request_no)} ${m.note ? `<div class="muted small">${esc(m.note)}</div>` : ''}${lotInfo(m)}${byLine(m)}${receiptEdit(m)}</td></tr>`;
    }).join('') || '<tr><td colspan="6" class="empty">ไม่พบรายการ</td></tr>';
    if (all.length > limit) $('#m-body').insertAdjacentHTML('beforeend', `<tr class="more-row"><td colspan="6"><button type="button" class="btn" id="m-more">แสดงเพิ่ม (อีก ${fmtNum(all.length - limit)} รายการ)</button></td></tr>`);
    $('#m-more')?.addEventListener('click', () => { limit += PAGE; draw(); });
  };
  const setType = (e) => { const b = e.target.closest('[data-v]'); if (b) { type = type === b.dataset.v && b.classList.contains('m-stat') ? '' : b.dataset.v; limit = PAGE; draw(); } };
  $('#m-type').addEventListener('click', setType);
  $('#m-stats').addEventListener('click', setType);
  $('#m-q').addEventListener('input', () => { limit = PAGE; draw(); });
  ['#m-from', '#m-to'].forEach((s) => $(s).addEventListener('change', () => { limit = PAGE; draw(); }));
  ['#m-from', '#m-to'].forEach((s) => $(s).addEventListener('input', (e) => { if (e.target.value.length === 10 || !e.target.value) { limit = PAGE; draw(); } }));
  $('#m-body').addEventListener('click', (e) => { const b = e.target.closest('[data-receipt]'); if (b) receiptForm(Number(b.dataset.receipt)); });
  $('#m-export').addEventListener('click', () => downloadCsv('stock-movements',
    ['วันเวลา', 'รหัส', 'พัสดุ', 'ประเภท', 'จำนวน', 'คงเหลือหลังทำรายการ', 'เลขที่เอกสาร', 'หมายเหตุ', 'บริษัท', 'วันหมดอายุ', 'เลขใบส่งของ', 'ผู้บันทึก'],
    filtered().map((m) => [m.created_at, itemById(m.item_id)?.code, itemById(m.item_id)?.name, MOVE[m.type] || m.type, m.qty, m.available_after, m.request_no, m.note, m.supplier, m.expiry_date, m.delivery_no, m.by])));
  draw();
}

// ===================== Live board: จอทีวีในห้องพัสดุ (เจ้าหน้าที่) =====================
// เต็มจอ ตัวใหญ่ อ่านได้จากไกล · ดึงข้อมูลใหม่ทุก 60 วินาที · ใบเบิกใหม่เด้งเรืองแสง + เสียงเตือน (ถ้าเปิดเสียง) · หน้าจอไม่ดับเอง
const BOARD_POLL = 60e3;
const board = { timers: [], seen: null, fresh: {}, sound: lsGet('board-sound') === '1', wake: null };
function leaveBoard() {
  board.timers.forEach(clearInterval);
  board.timers = [];
  document.body.classList.remove('board-mode');
  board.wake?.release?.().catch(() => {});
  board.wake = null;
}
async function keepAwake() {
  if (currentRoute() !== 'board' || board.wake || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try { board.wake = await navigator.wakeLock.request('screen'); board.wake.addEventListener('release', () => { board.wake = null; }); } catch { /* ไม่รองรับ */ }
}
document.addEventListener('visibilitychange', keepAwake);
setInterval(() => { if (currentRoute() === 'board' && document.visibilityState === 'visible') syncFromSheet(); }, BOARD_POLL);

function renderBoard(page) {
  board.timers.forEach(clearInterval);
  board.timers = [];
  document.body.classList.add('board-mode');
  keepAwake();
  const day = today();
  const reqs = requestsView().filter((r) => r.created_at.startsWith(day));
  // ใบเบิกที่เพิ่งเข้ามาหลังเปิดจอ: เรืองแสง 10 นาที + เสียงเตือน
  const ids = reqs.map((r) => r.id);
  const arrived = board.seen ? ids.filter((id) => !board.seen.has(id)) : [];
  board.seen = new Set([...(board.seen || []), ...ids]);
  const now = Date.now();
  arrived.forEach((id) => { board.fresh[id] = now; });
  if (arrived.length && board.sound) alertSignal();
  const isNew = (r) => board.fresh[r.id] && now - board.fresh[r.id] < 10 * 60e3;
  const { low, exp } = alertsView();
  const qty = reqs.reduce((s, r) => s + r.items.reduce((n, l) => n + l.qty, 0), 0);
  const money = reqs.reduce((s, r) => s + r.total, 0);
  const urgent = exp.filter((x) => x.days <= 30).length;
  const depts = {};
  reqs.forEach((r) => { depts[r.department] = (depts[r.department] || 0) + r.items.reduce((n, l) => n + l.qty, 0); });
  const deptRows = Object.entries(depts).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxDept = Math.max(1, ...deptRows.map((d) => d[1]));
  const tile = (label, value, sub, tone = '') => `<div class="bd-tile ${tone}"><span class="bd-label">${label}</span><b class="bd-value">${value}</b><span class="bd-sub">${sub}</span></div>`;
  page.insertAdjacentHTML('beforeend', `
    <div class="bd">
      <header class="bd-top">
        <div class="bd-brand"><span class="bd-mark">${ICON.box}</span><div><b>Live board · งานพัสดุ</b><span>${esc(CONFIG.HOSPITAL_NAME || '')}</span></div></div>
        <div class="bd-clock"><b id="bd-time"></b><span id="bd-date"></span></div>
        <div class="bd-tools">
          <span class="bd-live"><i></i><span id="bd-sync">${state.syncedAt ? 'อัปเดต ' + state.syncedAt.toLocaleTimeString('th-TH') : 'กำลังเชื่อมต่อ…'}</span></span>
          <button type="button" class="bd-btn" id="bd-sound" aria-pressed="${board.sound}">${board.sound ? '🔔 เสียงเปิด' : '🔕 เปิดเสียง'}</button>
          <button type="button" class="bd-btn" id="bd-full">${ICON.full} เต็มจอ</button>
          <a class="bd-btn" href="#/dashboard">ออก</a>
        </div>
      </header>
      <section class="bd-tiles">
        ${tile('มูลค่าคงคลัง', fmtMoney(stockValueView().value), 'บาท · ตอนนี้', 'value')}
        ${tile('ใบเบิกวันนี้', fmtNum(reqs.length), 'ใบ')}
        ${tile('จ่ายออกวันนี้', fmtNum(qty), 'หน่วย')}
        ${tile('มูลค่าวันนี้', fmtMoney(money), 'บาท')}
        ${tile('ใกล้หมดสต็อก', fmtNum(low.length), 'รายการ', low.length ? 'warn' : '')}
        ${tile('ใกล้หมดอายุ', fmtNum(exp.length), urgent ? `ล็อต · ด่วน ${fmtNum(urgent)}` : `ล็อต · ภายใน ${EXPIRY_MONTHS} เดือน`, urgent ? 'danger' : exp.length ? 'warn' : '')}
      </section>
      <section class="bd-main">
        <div class="bd-panel bd-reqs">
          <h2>ใบเบิกวันนี้ <span>${reqs.length > 6 ? `ล่าสุด 6 จาก ${fmtNum(reqs.length)} ใบ` : ''}</span></h2>
          ${reqs.slice(0, 6).map((r) => `
            <article class="bd-req${isNew(r) ? ' new' : ''}${arrived.includes(r.id) ? ' arrive' : ''}">
              <div class="bd-req-head">
                <b class="bd-req-time">${esc((r.created_at.split(' ')[1] || '').slice(0, 5))}</b>
                <div class="bd-req-who"><b>${esc(r.borrower_name)}</b><span>${esc(r.department)} · ${esc(r.request_no)}</span></div>
                ${isNew(r) ? '<span class="bd-new">ใหม่</span>' : ''}
              </div>
              ${itemLines(r.items, 4)}
            </article>`).join('') || '<p class="bd-empty">ยังไม่มีใบเบิกวันนี้</p>'}
        </div>
        <div class="bd-side">
          <div class="bd-panel">
            <h2>ใกล้หมดสต็อก <span>${low.length > 7 ? `7 จาก ${fmtNum(low.length)}` : ''}</span></h2>
            <ul class="bd-list">${low.slice(0, 7).map((i) => `<li><span>${esc(i.name)}</span><b class="${i.available_qty <= 0 ? 'neg' : 'low'}">${i.available_qty <= 0 ? (i.available_qty < 0 ? 'ติดลบ ' + fmtNum(-i.available_qty) : 'หมด') : 'เหลือ ' + fmtNum(i.available_qty)} ${esc(i.unit)}</b></li>`).join('') || '<li class="bd-empty">สต็อกปกติทุกรายการ</li>'}</ul>
          </div>
          <div class="bd-panel">
            <h2>ใกล้หมดอายุ <span>${exp.length > 5 ? `5 จาก ${fmtNum(exp.length)}` : ''}</span></h2>
            <ul class="bd-list">${exp.slice(0, 5).map((x) => `<li><span>${esc(x.name)}<small>หมดอายุ ${fmtDate(x.expiry_date)} · ~${fmtNum(x.qty)} ${esc(x.unit)}</small></span><b class="${x.expired || x.days <= 30 ? 'neg' : x.days <= 90 ? 'low' : 'soon'}">${x.expired ? 'หมดแล้ว' : 'อีก ' + fmtNum(x.days) + ' วัน'}</b></li>`).join('') || '<li class="bd-empty">ไม่มีของใกล้หมดอายุ</li>'}</ul>
          </div>
          <div class="bd-panel">
            <h2>แผนกที่เบิกวันนี้</h2>
            <ul class="bd-bars">${deptRows.map(([d, n]) => `<li><span>${esc(d)}</span><i style="--w:${Math.round((n / maxDept) * 100)}%"></i><b>${fmtNum(n)}</b></li>`).join('') || '<li class="bd-empty">-</li>'}</ul>
          </div>
        </div>
      </section>
    </div>`);
  const tick = () => {
    const d = new Date();
    const t = $('#bd-time');
    if (!t) return;
    t.textContent = d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    $('#bd-date').textContent = d.toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    // ข้ามวัน: เริ่มนับของวันใหม่
    if (BorrowCore.ymd(d) !== day) render();
  };
  tick();
  board.timers.push(setInterval(tick, 1000));
  $('#bd-sound').addEventListener('click', () => {
    board.sound = !board.sound;
    lsSet('board-sound', board.sound ? '1' : '');
    if (board.sound) { primeSound(); alertSignal(); }
    render();
  });
  $('#bd-full').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => toast('เบราว์เซอร์นี้เต็มจอไม่ได้ ลองกด F11', true));
  });
}

// ===================== บริษัทผู้จำหน่าย (เจ้าหน้าที่) =====================
// ข้อมูลติดต่อ · ส่งของกี่ครั้ง · ยอดซื้อรวม / รายปี · พัสดุที่ส่ง · ประวัติแยกตามใบส่งของ
let supCache = { db: null };
function suppliersView(year) {
  if (supCache.db !== state.db || supCache.year !== year) supCache = { db: state.db, year, list: BorrowCore.supplierSummary(state.db, year) };
  return supCache.list;
}
const telLink = (p) => (p ? `<a class="tel" href="tel:${esc(p.replace(/[^\d+]/g, ''))}">${ICON.phone}${esc(p)}</a>` : '');
function renderSuppliers(page) {
  const params = hashParams();
  const thisYear = today().slice(0, 4);
  const years = [...new Set([thisYear, ...state.db.movements.filter((m) => m.type === 'receive').map((m) => m.created_at.slice(0, 4))])].sort().reverse();
  let year = years.includes(params.get('y')) ? params.get('y') : thisYear;
  page.insertAdjacentHTML('beforeend', `
    <div class="page-head-row">
      <div class="page-head"><h1>บริษัทผู้จำหน่าย</h1><p class="lead">รับพัสดุเข้าตามใบส่งของ ดูยอดซื้อ และข้อมูลติดต่อ</p></div>
      <div class="head-actions">
        <button class="btn" id="sup-csv">${IC_DL}ส่งออก CSV</button>
        <button class="btn" id="sup-add">${IC.plus} เพิ่มบริษัท</button>
        <button class="btn" id="sup-recv-temp">${ICON.truck} รับเข้าแบบใบชั่วคราว</button>
        <button class="btn primary" id="sup-recv">${ICON.truck} รับพัสดุเข้า</button>
      </div>
    </div>
    ${oldServerNote()}
    ${tempDeliveryBanner()}
    <div class="v2-bar">
      <div class="search">${ICON.search}<input type="search" id="sup-q" placeholder="ค้นหาชื่อบริษัท ผู้ติดต่อ หรือเบอร์โทร" value="${esc(params.get('q') || '')}"></div>
      <label class="chip-select bg-year">${ICON.cal}<select id="sup-year" aria-label="ยอดซื้อของปี">${years.map((y) => `<option value="${y}">ยอดซื้อปี ${Number(y) + 543}</option>`).join('')}</select></label>
      <label class="check" id="sup-hidden-w"><input type="checkbox" id="sup-hidden"> แสดงที่ซ่อน</label>
    </div>
    <p class="muted small" id="sup-stats"></p>
    <div class="sup-grid" id="sup-list"></div>`);
  $('#sup-year').value = year;
  const draw = () => {
    const q = $('#sup-q').value.trim().toLowerCase();
    history.replaceState(null, '', `#/suppliers?y=${year}${q ? '&q=' + encodeURIComponent(q) : ''}`);
    const every = suppliersView(year);
    const hidden = every.filter((s) => !s.active).length;
    $('#sup-hidden-w').hidden = !hidden;
    $('#sup-hidden-w').lastChild.textContent = ` แสดงที่ซ่อน (${fmtNum(hidden)})`;
    const all = every.filter((s) => s.active || $('#sup-hidden').checked);
    const list = all.filter((s) => !q || [s.name, s.contact, s.phone, s.email].some((v) => (v || '').toLowerCase().includes(q)));
    const yv = all.reduce((t, s) => t + s.year_value, 0);
    const yd = all.reduce((t, s) => t + s.docs.filter((d) => d.date.startsWith(year)).length, 0);
    const by = Number(year) + 543;
    $('#sup-stats').textContent = `${fmtNum(all.length)} บริษัท · ส่งของปี ${by} ${fmtNum(yd)} ครั้ง · ยอดซื้อปี ${by} ${fmtMoney(yv)} บาท`;
    const temps = new Set(tempDeliveriesView().map((t) => t.supplier));
    $('#sup-list').innerHTML = list.map((s) => {
      const yDocs = s.docs.filter((d) => d.date.startsWith(year)).length;
      return `
      <div class="sup-card2" data-sup="${esc(s.name)}">
        <div class="sup-top"><img src="img/box.webp" alt="" width="52" height="52">
          <div class="sup-body"><b class="sup-name">${esc(s.name)}${!s.active ? ' <span class="pill low">ซ่อนอยู่</span>' : s.listed ? '' : ' <span class="pill">ไม่อยู่ในรายชื่อ</span>'}</b>
          <span class="sup-contact">${[s.contact && esc(s.contact), s.phone && esc(s.phone)].filter(Boolean).join(' · ') || 'ยังไม่มีข้อมูลติดต่อ'}</span></div></div>
        <div class="sup-nums"><span><small>ส่งของปี ${by}</small><b>${fmtNum(yDocs)} ครั้ง</b></span><span><small>ยอดซื้อปี ${by}</small><b>฿${fmtMoney(s.year_value).replace(/\.00$/, '')}</b></span></div>
        <p class="sup-foot">${s.last_date ? `ส่งล่าสุด ${fmtDate(s.last_date)}` : 'ยังไม่มีการส่งของ'}${temps.has(s.name) ? ' · <b class="warn-t">มีใบชั่วคราวรอเลขจริง</b>' : s.deliveries ? ` · รวมทั้งหมด ฿${fmtMoney(s.value).replace(/\.00$/, '')}` : ''}</p>
        <div class="sup-acts"><button type="button" class="btn sm primary" data-sup-recv="${esc(s.name)}">รับพัสดุเข้า</button><button type="button" class="btn sm" data-sup-open="${esc(s.name)}">รายละเอียด</button></div>
      </div>`;
    }).join('') || `<div class="card v2-empty"><img src="img/box.webp" alt="" width="96" height="96"><b>${q ? 'ไม่พบบริษัทที่ค้นหา' : 'ยังไม่มีบริษัท'}</b><span class="muted small">${q ? 'ลองค้นด้วยชื่ออื่น' : 'กด "เพิ่มบริษัท" หรือเลือกบริษัทตอนรับเข้าพัสดุ'}</span></div>`;
  };
  $('#sup-list').addEventListener('click', (e) => {
    const r = e.target.closest('[data-sup-recv]');
    if (r) { receiveBatchForm(r.dataset.supRecv); return; }
    const c = e.target.closest('[data-sup]');
    if (c) showSupplier(c.dataset.sup, year);
  });
  $('#sup-q').addEventListener('input', draw);
  $('#sup-hidden').addEventListener('change', draw);
  $('#sup-year').addEventListener('change', (e) => { year = e.target.value; draw(); });
  $('#sup-add').addEventListener('click', () => supplierForm(null));
  $('#sup-recv').addEventListener('click', () => receiveBatchForm(''));
  $('#sup-recv-temp').addEventListener('click', () => receiveBatchForm('', { temp: true }));
  bindTempBanner(page);
  $('#sup-csv').addEventListener('click', () => downloadCsv('suppliers-' + (Number(year) + 543),
    ['บริษัท', 'ผู้ติดต่อ', 'เบอร์โทร', 'อีเมล', 'หมายเหตุ', 'ส่งของ (ครั้ง)', `ยอดซื้อปี ${Number(year) + 543}`, 'ยอดซื้อรวม', 'ส่งล่าสุด'],
    suppliersView(year).map((s) => [s.name, s.contact, s.phone, s.email, s.note, s.deliveries, s.year_value, s.value, s.last_date.slice(0, 10)])));
  draw();
}

function showSupplier(name, year = today().slice(0, 4)) {
  const s = suppliersView(year).find((x) => x.name === name);
  if (!s) return;
  const body = openModal(s.name, `
    <dl class="info">
      <dt>ผู้ติดต่อ</dt><dd>${esc(s.contact || '-')}</dd>
      <dt>เบอร์โทร</dt><dd>${telLink(s.phone) || '-'}</dd>
      <dt>อีเมล</dt><dd>${s.email ? `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : '-'}</dd>
      ${s.note ? `<dt>หมายเหตุ</dt><dd>${esc(s.note)}</dd>` : ''}
    </dl>
    <div class="stats sup-stats">
      <div class="card stat"><span class="label">ส่งของ</span><span class="value">${fmtNum(s.deliveries)}</span><span class="sub">ครั้ง · ${fmtNum(s.qty)} หน่วย</span></div>
      <div class="card stat"><span class="label">ยอดซื้อปี ${Number(year) + 543}</span><span class="value money">${fmtMoney(s.year_value)}</span><span class="sub">บาท</span></div>
      <div class="card stat"><span class="label">ยอดซื้อรวม</span><span class="value money">${fmtMoney(s.value)}</span><span class="sub">บาท</span></div>
    </div>
    <div class="toolbar"><button class="btn primary" id="sup-recv1">${ICON.truck} รับพัสดุเข้าจากบริษัทนี้</button><button class="btn" id="sup-recv1t">รับเข้าแบบใบชั่วคราว</button><button class="btn" id="sup-edit">แก้ไขข้อมูลบริษัท</button><span class="spacer"></span>${s.active ? '' : '<button class="btn" id="sup-show">แสดงในรายชื่ออีกครั้ง</button>'}<button class="btn danger-soft" id="sup-del">${IC.trash} ลบบริษัท</button></div>
    ${s.active ? '' : '<p class="banner">บริษัทนี้ถูกลบ (ซ่อน) แล้ว — ไม่แสดงในรายชื่อและตัวเลือกตอนรับเข้า · ประวัติการส่งของด้านล่างยังอยู่ครบ</p>'}
    <h4>พัสดุที่ส่ง</h4>
    <div class="sub-card table-wrap"><table>
      <thead><tr><th>พัสดุ</th><th class="num">จำนวนรวม</th><th class="num">ราคาล่าสุด</th><th class="num">มูลค่ารวม</th></tr></thead>
      <tbody>${s.items.map((i) => `<tr class="clickable" data-item="${i.item_id}"><td>${esc(i.name)}<div class="muted small">${esc(i.code)} · ส่ง ${fmtNum(i.times)} ครั้ง</div></td>
        <td class="num">${fmtNum(i.qty)} ${esc(i.unit)}</td><td class="num">${i.last_price ? fmtMoney(i.last_price) : '-'}</td><td class="num">${fmtMoney(i.value)}</td></tr>`).join('') ||
        '<tr><td colspan="4" class="empty">ยังไม่มีการรับเข้าจากบริษัทนี้</td></tr>'}</tbody>
    </table></div>
    <h4>ประวัติการส่งของ <span class="muted small">(แยกตามใบส่งของ ล่าสุดอยู่บน · แตะรายการเพื่อแก้ราคา/วันที่)</span></h4>
    <div class="sup-docs">${s.docs.map((d, k) => `
      <details class="sub-card sup-doc"${k ? '' : ' open'}><summary>
        <span><b>${d.delivery_no ? 'ใบส่งของ ' + esc(d.delivery_no) : 'ไม่ระบุเลขใบส่งของ'}</b>${BorrowCore.isTempDelivery(d.delivery_no) ? ' <span class="pill low">ยังไม่ใส่เลขจริง</span>' : ''}<span class="muted small"> · ${fmtDate(d.date)} · ${fmtNum(d.lines.length)} รายการ</span>${d.by?.length ? `<span class="muted small"> · ${byTag(d.by.join(', '), 'รับเข้าโดย')}</span>` : ''}</span>
        <b class="num">${fmtMoney(d.value)} บาท</b></summary>
        ${BorrowCore.isTempDelivery(d.delivery_no) ? `<div class="temp-dn-act"><span class="muted small">ใบชั่วคราว · ได้ใบส่งของจริงแล้วกดใส่เลข จะกลายเป็นใบจริงทันที</span><button type="button" class="btn primary sm" data-finalize="${esc(d.delivery_no)}">ใส่เลขใบส่งของจริง</button></div>` : ''}
        <ul class="item-lines lot-lines">${d.lines.map((l) => `<li><button type="button" class="lot-line" data-receipt="${l.id}" title="แก้ราคา / วันที่ของล็อตนี้">
          <span>${esc(l.name)}<span class="muted small"> ${fmtMoney(l.price)} บาท/${esc(l.unit)}${l.expiry_date ? ` · หมดอายุ ${fmtDate(l.expiry_date)}` : ''}</span></span>
          <b>×${fmtNum(l.qty)} ${esc(l.unit)} · ${fmtMoney(l.value)}</b><span class="lot-edit">แก้ไข</span></button></li>`).join('')}</ul>
      </details>`).join('') || '<p class="muted">ยังไม่มีประวัติ</p>'}</div>`, { wide: true });
  bindRowClicks(body);
  $('#sup-edit', body).addEventListener('click', () => supplierForm(s));
  $('#sup-recv1', body).addEventListener('click', () => receiveBatchForm(s.name));
  $('#sup-recv1t', body).addEventListener('click', () => receiveBatchForm(s.name, { temp: true }));
  body.addEventListener('click', (e) => { const b = e.target.closest('[data-finalize]'); if (b) finalizeDeliveryForm(b.dataset.finalize, () => showSupplier(name, year)); });
  body.addEventListener('click', (e) => { const b = e.target.closest('[data-receipt]'); if (b) receiptForm(Number(b.dataset.receipt), () => showSupplier(name, year)); });
  $('#sup-del', body).addEventListener('click', () => deleteSupplierAsk(s, year));
  $('#sup-show', body)?.addEventListener('click', safe(async () => {
    await store.act('saveSupplier', { old_name: s.name, name: s.name, contact: s.contact, phone: s.phone, email: s.email, note: s.note },
      { done: () => ['แสดงบริษัทในรายชื่อแล้ว', s.name] });
    refresh();
    showSupplier(s.name, year);
  }));
}

// ลบบริษัท: ไม่มีประวัติรับเข้า = ลบถาวร · มีประวัติ = ซ่อน (ประวัติ ยอดซื้อ และรายงานยังใช้ได้) หรือย้ายประวัติไปบริษัทอื่นแล้วลบชื่อนี้
function deleteSupplierAsk(s, year) {
  const others = (state.db.suppliers || []).filter((x) => x.name !== s.name && x.active !== 0).map((x) => x.name);
  const has = s.receipts > 0;
  confirmBox({
    title: `ลบบริษัท "${s.name}" ใช่ไหม?`,
    ok: 'ลบบริษัท',
    html: has ? `<p>บริษัทนี้มีประวัติรับเข้า <b>${fmtNum(s.receipts)}</b> รายการ (${fmtNum(s.deliveries)} ใบส่งของ · ${fmtMoney(s.value)} บาท) จึงลบถาวรไม่ได้ เพราะยอดซื้อและรายงานยังต้องใช้</p>
      <div class="del-opts">
        <label class="check wrap"><input type="radio" name="sd-mode" value="hide" checked> <span><b>ซ่อนออกจากรายชื่อ</b><span class="muted small"> · ไม่แสดงในรายชื่อและตัวเลือกตอนรับเข้า ประวัติอยู่ครบ (ดูได้ที่ "แสดงที่ซ่อน")</span></span></label>
        ${others.length ? `<label class="check wrap"><input type="radio" name="sd-mode" value="move"> <span><b>ย้ายประวัติไปเป็นของบริษัทอื่น แล้วลบชื่อนี้ทิ้ง</b><span class="muted small"> · ใช้เมื่อชื่อซ้ำ/พิมพ์ผิด</span></span></label>
        <select name="sd-to" aria-label="ย้ายประวัติไปบริษัท" disabled><option value="">- เลือกบริษัทที่ถูกต้อง -</option>${others.map((n) => `<option>${esc(n)}</option>`).join('')}</select>` : ''}
      </div>`
      : '<p class="muted small">ยังไม่มีประวัติรับเข้าจากบริษัทนี้ · ลบออกจากรายชื่อถาวร</p>',
    onOk: async (d) => {
      const mode = $('[name="sd-mode"]:checked', d)?.value;
      const to = mode === 'move' ? $('[name="sd-to"]', d).value : '';
      if (mode === 'move' && !to) { $('[name="sd-to"]', d).focus(); throw new Error('กรุณาเลือกบริษัทที่จะย้ายประวัติไป'); }
      const res = await store.act('deleteSupplier', { name: s.name, move_to: to }, {
        busy: ['กำลังลบบริษัท', s.name],
        done: (r) => (r?.moved !== undefined ? ['ย้ายประวัติและลบบริษัทเรียบร้อย', `${fmtNum(r.moved)} รายการ → ${r.to}`]
          : r?.hidden ? ['ซ่อนบริษัทเรียบร้อย', `${s.name} · ประวัติรับเข้ายังอยู่ครบ`] : ['ลบบริษัทเรียบร้อย', s.name]),
      });
      refresh();
      if (res?.moved !== undefined) showSupplier(res.to, year); else closeModal();
    },
  });
  const d = $('dialog.ask');
  d?.addEventListener('change', () => { const sel = $('[name="sd-to"]', d); if (sel) sel.disabled = $('[name="sd-mode"]:checked', d)?.value !== 'move'; });
}

// ปุ่ม "แก้ไข" ของรายการรับเข้า (ราคา วันที่ วันหมดอายุ บริษัท เลขใบส่งของ)
const receiptEdit = (m) => (m.type === 'receive' && m.note !== BorrowCore.OPENING ? `<button type="button" class="link small" data-receipt="${m.id}">แก้ไขล็อตนี้</button>` : '');

// แก้ล็อตที่รับเข้าแล้ว · back = เปิดหน้าต่างเดิมกลับหลังบันทึก
function receiptForm(id, back) {
  const m = state.db.movements.find((x) => x.id === id);
  if (!m) return;
  const i = itemById(m.item_id) || { name: '(ลบแล้ว)', code: '', unit: '', price: 0 };
  const body = openModal('แก้ไขล็อตที่รับเข้า', `
    <form id="rc-form" class="fields">
      <div class="full sub-card rc-head"><b>${esc(i.name)}</b><span class="muted small">${esc(i.code)} · รับเข้า ${fmtNum(m.qty)} ${esc(i.unit)} · บันทึกเมื่อ ${fmtDateTime(m.created_at)}${m.by ? ` · รับเข้าโดย ${esc(m.by)}` : ''}</span></div>
      <label class="field">ราคาต่อหน่วยของล็อตนี้ (บาท)<input name="price" type="number" min="0" step="0.01" inputmode="decimal" value="${m.price > 0 ? m.price : ''}" placeholder="${i.price > 0 ? i.price : '0.00'}"></label>
      <label class="field">วันที่รับเข้า <span class="hint">(วว/ดด/ปปปป)</span>${dateInput('date', m.created_at.slice(0, 10))}</label>
      ${masterField('suppliers', 'supplier', { label: 'บริษัท / ผู้จำหน่าย', selected: m.supplier, blank: '- ไม่ระบุ -' })}
      <label class="field">เลขใบส่งของ<input name="delivery_no" value="${esc(m.delivery_no)}" autocomplete="off">${BorrowCore.isTempDelivery(m.delivery_no) ? '<span class="hint warn-t">ใบชั่วคราว · พิมพ์เลขจริงแทน = เป็นใบจริง (ล็อตนี้ล็อตเดียว · ทั้งใบใช้ปุ่ม "ใส่เลขใบส่งของจริง")</span>' : ''}</label>
      <label class="field">วันหมดอายุ <span class="hint">(วว/ดด/ปปปป · ไม่มีเว้นว่าง)</span>${dateInput('expiry_date', m.expiry_date)}</label>
      <label class="field">หมายเหตุ<input name="note" value="${esc(m.note)}"></label>
      <label class="field full">ประเภทการรับเข้า<select name="receive_kind">${Object.entries(BorrowCore.RECEIVE_KIND).map(([k, v]) => `<option value="${k}" ${BorrowCore.receiveKind(m) === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <span class="hint">นับในรายงานรับเข้า หน้าบริษัท และช่อง "รับ" ของรายงานบัญชีวัสดุ เฉพาะ "รับจากบริษัท" · ประเภทอื่นนับรวมในยอดยกมา</span></label>
      <label class="check wrap full"><input type="checkbox" name="set_price"> ตั้งเป็นราคาต่อหน่วยปัจจุบันของพัสดุด้วย <span class="muted small">(ตอนนี้ ${i.price > 0 ? fmtMoney(i.price) : '0.00'} บาท/${esc(i.unit)} ใช้คิดมูลค่าใบเบิกใหม่และรายงาน)</span></label>
      <p class="muted small full">แก้จำนวน: ใช้ปุ่ม "แก้ยอด / ตรวจนับ" ที่หน้าพัสดุ · มูลค่ารับเข้าในรายงานและหน้าบริษัทคำนวณใหม่ตามราคาและวันที่ที่แก้</p>
      <div class="actions full"><button type="button" class="btn" data-close>ยกเลิก</button><span class="spacer"></span><button class="btn primary lg">บันทึก</button></div>
    </form>`);
  const form = $('#rc-form', body);
  bindMasterFields(form);
  $('[data-close]', body).addEventListener('click', () => (back ? back() : closeModal()));
  form.addEventListener('submit', safe(async (e) => {
    e.preventDefault();
    const date = dateValue(form.date, 'วันที่รับเข้า');
    if (!date) { flag(form.date); throw new Error('กรุณาใส่วันที่รับเข้า'); }
    if (date > today()) { flag(form.date); throw new Error('วันที่รับเข้าต้องไม่เกินวันนี้'); }
    const v = formValues(form);
    await store.act('editReceipt', { id: m.id, price: form.price.value, date, supplier: v.supplier || '', delivery_no: form.delivery_no.value.trim(),
      expiry_date: dateValue(form.expiry_date, 'วันหมดอายุ'), note: form.note.value, set_price: form.set_price.checked, receive_kind: form.receive_kind.value },
      { done: () => ['แก้ไขล็อตเรียบร้อย', `${i.name} · ${thDate(date)}`] });
    refresh();
    if (back) back(); else closeModal();
  }));
}

// รับพัสดุเข้าหลายรายการตามใบส่งของ 1 ใบ: บริษัท เลขใบส่งของ วันที่รับ · แต่ละรายการมี จำนวน ราคาต่อหน่วยของล็อต วันหมดอายุ
// temp = ใบส่งของชั่วคราว (ของมาแล้วแต่ยังไม่มีเลขใบส่งของ): ระบบตั้งเลข "ชั่วคราว-N" ให้ แล้วเตือนให้ใส่เลขจริงภายหลัง
function receiveBatchForm(supplier, { temp = false } = {}) {
  const lines = new Map(); // item_id → { qty, price, expiry }
  const title = temp ? 'รับพัสดุเข้า · ใบส่งของชั่วคราว' : supplier ? `รับพัสดุเข้า · ${supplier}` : 'รับพัสดุเข้าตามใบส่งของ';
  const body = openModal(title, `
    <form id="rb-form" class="fields">
      ${oldServerNote()}
      ${temp ? `<div class="full temp-dn-note"><b>ใบส่งของชั่วคราว</b> ใช้ตอนของมาถึงแล้วแต่ยังไม่ได้ใบส่งของ / ยังไม่รู้เลข · ระบบตั้งเลข <b>${esc(BorrowCore.TEMP_DN)}…</b> ให้ และยอดเข้าสต็อกทันที
        <br>ได้ใบส่งของจริงแล้ว กด <b>"ใส่เลขใบส่งของจริง"</b> (เตือนอยู่ที่หน้าบริษัท ภาพรวม และกระดิ่ง) ใบนี้จะกลายเป็นใบจริงเลย</div>` : ''}
      ${masterField('suppliers', 'supplier', { label: 'บริษัท / ผู้จำหน่าย', selected: supplier || lsGet('last-supplier'), blank: '- ไม่ระบุ -', cls: '' })}
      ${temp ? '<label class="field">เลขใบส่งของ<input value="ระบบตั้งเลขชั่วคราวให้" disabled></label>' : '<label class="field">เลขใบส่งของ<input name="delivery_no" placeholder="เช่น IV-2569/0012" autocomplete="off"></label>'}
      <label class="field">วันที่รับเข้า <span class="req">*</span> <span class="hint">(วว/ดด/ปปปป)</span>${dateInput('date', today())}</label>
      <label class="field">หมายเหตุ<input name="note" placeholder="ไม่บังคับ"></label>
      <div class="full">
        <h4 class="er-h">พัสดุที่รับเข้า</h4>
        <div class="er-add">
          <div class="search">${ICON.search}<input type="search" id="rb-q" placeholder="ค้นหาชื่อหรือรหัสพัสดุ แล้วกด Enter เพื่อเพิ่ม" autocomplete="off"></div>
          <ul class="er-results" id="rb-results" hidden></ul>
        </div>
        <button type="button" class="link rb-new-link" data-new-item>+ เพิ่มพัสดุใหม่ที่ยังไม่มีในระบบ</button>
        <div class="sub-card rb-new" id="rb-new" hidden>
          <div class="rb-new-head"><b>เพิ่มพัสดุใหม่</b><span class="muted small">ระบบตั้งรหัสให้เอง (<span id="rb-n-code"></span>) · บันทึกลงรายการพัสดุ แล้วใส่ในใบรับเข้านี้</span></div>
          <div class="fields">
            <label class="field full">ชื่อพัสดุ <span class="req">*</span><input id="rb-n-name" autocomplete="off" placeholder="เช่น ถุงมือไนไตรล์ M (100 ชิ้น/กล่อง)"></label>
            ${masterField('units', 'rb_unit', { label: 'หน่วยนับ', selected: 'ชิ้น', cls: '' })}
            <label class="field">หมวดหมู่<select id="rb-n-cat">${options(state.db.categories, '', '- ไม่ระบุ -')}</select></label>
            <label class="field">ราคาต่อหน่วย (บาท)<input id="rb-n-price" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00"></label>
            <label class="field">จุดสั่งซื้อขั้นต่ำ <span class="hint">(เตือนเมื่อคงเหลือ ≤)</span><input id="rb-n-min" type="number" min="0" inputmode="numeric" value="0"></label>
            ${masterField('locations', 'rb_loc', { label: 'สถานที่เก็บ', blank: '- ไม่ระบุ -' })}
          </div>
          <div class="actions"><button type="button" class="btn" data-new-cancel>ยกเลิก</button><span class="spacer"></span><button type="button" class="btn primary" data-new-save>เพิ่มพัสดุและใส่ในรายการ</button></div>
        </div>
        <ul class="rb-lines" id="rb-lines"></ul>
      </div>
      <div class="er-sum full" id="rb-sum"></div>
      <label class="check wrap full"><input type="checkbox" name="set_price"> ตั้งราคาต่อหน่วยปัจจุบันของพัสดุเป็นราคาล็อตนี้ด้วย <span class="muted small">(ใช้คิดมูลค่าใบเบิกใหม่และรายงาน)</span></label>
      <div class="actions full"><button type="button" class="btn" data-close>ยกเลิก</button><span class="spacer"></span><button class="btn primary lg">บันทึกรับเข้า</button></div>
    </form>`, { wide: true });
  const form = $('#rb-form', body);
  bindMasterFields(form);
  $('[data-close]', body).addEventListener('click', () => (supplier ? showSupplier(supplier) : closeModal()));
  $('#rb-form button.primary.lg', body).textContent = temp ? 'บันทึกรับเข้า (ใบชั่วคราว)' : 'บันทึกรับเข้า';
  const sum = () => {
    let qty = 0, value = 0;
    lines.forEach((l, id) => { const q = Number(l.qty) || 0; qty += q; value += q * (l.price === '' ? itemById(id)?.price || 0 : Number(l.price) || 0); });
    $('#rb-sum', body).innerHTML = `<span>${fmtNum(lines.size)} รายการ · ${fmtNum(qty)} หน่วย</span><span>มูลค่ารับเข้า <b>${fmtMoney(round2(value))}</b> บาท</span>`;
  };
  const draw = () => {
    $('#rb-lines', body).innerHTML = [...lines].map(([id, l]) => {
      const i = itemById(id);
      return `<li data-id="${id}">
        <div class="rb-name"><b>${esc(i.name)}</b><span class="muted small">${esc(i.code)} · คงเหลือ ${fmtNum(i.available_qty)} ${esc(i.unit)}${i.price > 0 ? ` · ราคาปัจจุบัน ${fmtMoney(i.price)}` : ''}</span></div>
        <label class="rb-f">จำนวน (${esc(i.unit)})<input data-k="qty" type="number" min="1" inputmode="numeric" value="${l.qty}"></label>
        <label class="rb-f">ราคา/หน่วย (บาท)<input data-k="price" type="number" min="0" step="0.01" inputmode="decimal" value="${l.price}" placeholder="${i.price > 0 ? i.price : '0.00'}"></label>
        <label class="rb-f">วันหมดอายุ${dateInput('', '', { cls: 'rb-exp', attrs: 'data-k="expiry"', text: l.expiry })}</label>
        <button type="button" class="icon-btn rb-rm" data-rm="${id}" aria-label="ลบ ${esc(i.name)}">${IC.trash}</button>
      </li>`;
    }).join('') || '<li class="empty">ยังไม่มีรายการ — ค้นหาพัสดุด้านบนเพื่อเพิ่ม</li>';
    sum();
  };
  $('#rb-lines', body).addEventListener('input', (e) => {
    const inp = e.target.closest('[data-k]');
    const li = inp?.closest('li[data-id]');
    if (!li) return;
    lines.get(Number(li.dataset.id))[inp.dataset.k] = inp.value;
    sum();
  });
  $('#rb-lines', body).addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) { lines.delete(Number(b.dataset.rm)); draw(); } });
  const norm = (v) => String(v).toLowerCase().replace(/[\s\-_.,()/*"]/g, '');
  const results = $('#rb-results', body);
  $('#rb-q', body).addEventListener('input', (e) => {
    const q = norm(e.target.value.trim());
    if (!q) { results.hidden = true; return; }
    const found = itemsView().filter((i) => norm(i.name + ' ' + i.code).includes(q)).slice(0, 8);
    results.hidden = false;
    results.innerHTML = found.map((i) => `<li><button type="button" data-add="${i.id}">
      <span><b>${esc(i.name)}</b><span class="muted small">${esc(i.code)} · คงเหลือ ${fmtNum(i.available_qty)} ${esc(i.unit)}${i.price > 0 ? ` · ${fmtMoney(i.price)} บาท` : ''}</span></span>
      <span class="er-plus">${lines.has(i.id) ? 'มีแล้ว' : '+ เพิ่ม'}</span></button></li>`).join('') +
      `<li><button type="button" class="rb-new-opt" data-new-item><span><b>+ เพิ่มพัสดุใหม่ "${esc(e.target.value.trim())}"</b><span class="muted small">${found.length ? 'ไม่มีในรายการด้านบน?' : 'ไม่พบพัสดุนี้ในระบบ'} สร้างรายการใหม่แล้วรับเข้าเลย</span></span></button></li>`;
  });
  // เพิ่มพัสดุใหม่ระหว่างรับเข้า (รายการที่กรอกไว้ไม่หาย)
  const panel = $('#rb-new', body);
  const openNew = () => {
    const q = $('#rb-q', body).value.trim();
    $('#rb-n-code', body).textContent = BorrowCore.nextItemCode(state.db.items);
    if (q && !/^[A-Z]{2,}-?\d+$/i.test(q)) $('#rb-n-name', body).value = q; // พิมพ์ชื่อค้างไว้ = ใช้เป็นชื่อพัสดุใหม่
    results.hidden = true;
    panel.hidden = false;
    $('.rb-new-link', body).hidden = true;
    $('#rb-n-name', body).focus();
  };
  const closeNew = () => {
    panel.hidden = true;
    $('.rb-new-link', body).hidden = false;
    ['#rb-n-name', '#rb-n-price'].forEach((x) => { $(x, body).value = ''; });
    $('#rb-n-min', body).value = '0';
  };
  body.addEventListener('click', (e) => { if (e.target.closest('[data-new-item]')) openNew(); });
  $('[data-new-cancel]', body).addEventListener('click', closeNew);
  $('#rb-n-name', body).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('[data-new-save]', body).click(); } });
  $('[data-new-save]', body).addEventListener('click', safe(async () => {
    const name = $('#rb-n-name', body).value.trim();
    if (!name) { flag($('#rb-n-name', body)); throw new Error('กรุณาใส่ชื่อพัสดุ'); }
    // ชื่อคล้ายของเดิม: ใช้อันเดิมใส่ในรายการรับเข้าแทน หรือเพิ่มใหม่
    const pick = await askSimilar(name);
    if (pick === null) return;
    if (pick !== 'new') {
      if (!lines.has(pick)) lines.set(pick, { qty: '', price: $('#rb-n-price', body).value || '', expiry: '' });
      $('#rb-q', body).value = '';
      closeNew();
      draw();
      $(`#rb-lines li[data-id="${pick}"] [data-k="qty"]`, body)?.focus();
      return;
    }
    const v = formValues(form);
    const price = $('#rb-n-price', body).value;
    const id = await store.act('saveItem', { name, unit: v.rb_unit || 'ชิ้น', category: $('#rb-n-cat', body).value, location: v.rb_loc || '',
      min_qty: $('#rb-n-min', body).value || 0, price, active: true },
      { busy: ['กำลังเพิ่มพัสดุใหม่', name], done: (nid) => ['เพิ่มพัสดุใหม่เรียบร้อย', `${itemById(nid)?.code || ''} ${name} · ใส่จำนวนที่รับเข้าได้เลย`] });
    lines.set(Number(id), { qty: '', price: price || '', expiry: '' });
    $('#rb-q', body).value = '';
    closeNew();
    draw();
    $(`#rb-lines li[data-id="${id}"] [data-k="qty"]`, body)?.focus();
  }));
  $('#rb-q', body).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ($('[data-add]', results) || $('[data-new-item]', results))?.click(); } });
  results.addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]');
    if (!b) return;
    const id = Number(b.dataset.add);
    if (!lines.has(id)) lines.set(id, { qty: '', price: '', expiry: '' });
    $('#rb-q', body).value = '';
    results.hidden = true;
    draw();
    $(`#rb-lines li[data-id="${id}"] [data-k="qty"]`, body)?.focus();
  });
  draw();
  form.addEventListener('submit', safe(async (e) => {
    e.preventDefault();
    if (!lines.size) { $('#rb-q', body).focus(); throw new Error('กรุณาเพิ่มพัสดุอย่างน้อย 1 รายการ'); }
    const date = dateValue(form.date, 'วันที่รับเข้า');
    if (!date) { flag(form.date); throw new Error('กรุณาใส่วันที่รับเข้า'); }
    if (date > today()) { flag(form.date); throw new Error('วันที่รับเข้าต้องไม่เกินวันนี้'); }
    const items = [...lines].map(([id, l]) => {
      const li = $(`#rb-lines li[data-id="${id}"]`, body);
      const name = itemById(id).name;
      if (!(Number(l.qty) >= 1) || Number(l.qty) % 1) { $('[data-k="qty"]', li).focus(); throw new Error(`กรุณาใส่จำนวนของ "${name}" (จำนวนเต็มตั้งแต่ 1)`); }
      const exp = parseThDate(l.expiry);
      if (exp === null) { $('[data-k="expiry"]', li).focus(); throw new Error(`วันหมดอายุของ "${name}" ไม่ถูกต้อง — พิมพ์เป็น วว/ดด/ปปปป`); }
      return { item_id: id, qty: Number(l.qty), price: l.price, expiry_date: exp };
    });
    const v = formValues(form);
    const no = temp ? '' : form.delivery_no.value.trim();
    if (!(await askNearReceipts(items.map((x) => ({ item: itemById(x.item_id), qty: x.qty, date, delivery_no: no }))))) return;
    if (v.supplier) lsSet('last-supplier', v.supplier);
    const n = await store.act('receiveBatch', { supplier: v.supplier || '', delivery_no: no, temp, date, note: form.note.value, set_price: form.set_price.checked, items },
      { done: (c) => (temp ? ['บันทึกใบส่งของชั่วคราวแล้ว', `${c?.count ?? ''} รายการ · ${c?.delivery_no || ''} · อย่าลืมใส่เลขใบส่งของจริงภายหลัง`]
        : ['รับพัสดุเข้าเรียบร้อย', `${c} รายการ${no ? ' · ใบส่งของ ' + no : ''} · ${thDate(date)}`]) });
    refresh();
    if (v.supplier) showSupplier(v.supplier); else closeModal();
    return n;
  }));
}

// ===================== ใบส่งของชั่วคราว: เตือนให้ใส่เลขจริง =====================
const tempAge = (d) => Math.max(0, Math.round((new Date(today()) - new Date(d.date.slice(0, 10))) / 864e5));
function tempDeliveryBanner() {
  const list = tempDeliveriesView();
  if (!list.length) return '';
  return `<section class="card temp-dn-banner" role="alert">
    <div class="temp-dn-head">${ICON.bell}<span><b>มีใบส่งของชั่วคราว ${fmtNum(list.length)} ใบ ที่ยังไม่ได้ใส่เลขใบส่งของจริง</b>
      <span class="muted small">ได้ใบส่งของจากบริษัทแล้ว กด "ใส่เลขจริง" ใบจะกลายเป็นใบจริงทันที · <a href="#/tempdn">ดูทะเบียนใบชั่วคราวทั้งหมด</a></span></span></div>
    <ul class="temp-dn-list">${list.map((d) => `<li><span><b>${esc(d.delivery_no)}</b><span class="muted small"> · ${esc(d.supplier || 'ไม่ระบุบริษัท')} · รับ ${fmtDate(d.date)}${tempAge(d) ? ` (${fmtNum(tempAge(d))} วันแล้ว)` : ''} · ${fmtNum(d.lines.length)} รายการ · ${fmtMoney(d.value)} บาท</span></span>
      <button type="button" class="btn primary sm" data-finalize="${esc(d.delivery_no)}">ใส่เลขจริง</button></li>`).join('')}</ul>
  </section>`;
}
function bindTempBanner(root) {
  $('.temp-dn-banner', root)?.addEventListener('click', (e) => { const b = e.target.closest('[data-finalize]'); if (b) finalizeDeliveryForm(b.dataset.finalize); });
}
// ===================== ทะเบียนใบส่งของชั่วคราว: ทุกใบที่เคยลงแบบชั่วคราว + สถานะว่ากรอกเลขจริงแล้วหรือยัง =====================
const TEMP_STATUS = {
  pending: { label: 'ยังไม่ได้กรอก', icon: '!', hint: 'ยังไม่ได้ใส่เลขใบส่งของจริง' },
  partial: { label: 'กรอกบางรายการ', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.5" fill="none" stroke="#fff" stroke-width="2.4"/><path d="M12 4.5a7.5 7.5 0 0 1 0 15Z" fill="#fff"/></svg>', hint: 'ใส่เลขจริงแล้วบางรายการ' },
  done: { label: 'กรอกแล้ว', icon: '✓', hint: 'ใส่เลขใบส่งของจริงครบแล้ว' },
};
let tempLogCache = { db: null };
function tempLogView() {
  if (tempLogCache.db !== state.db) tempLogCache = { db: state.db, list: BorrowCore.tempDeliveryLog(state.db) };
  return tempLogCache.list;
}
const tempMark = (st) => `<span class="tdn-mark ${st}" title="${esc(TEMP_STATUS[st].hint)}" aria-label="${esc(TEMP_STATUS[st].hint)}">${TEMP_STATUS[st].icon}</span>`;
function renderTempNotes(page) {
  const params = hashParams();
  let show = ['open', 'done', 'all'].includes(params.get('show')) ? params.get('show') : 'open';
  page.insertAdjacentHTML('beforeend', `
    <div class="page-head-row">
      <div class="page-head"><h1>ใบส่งของชั่วคราว</h1><p class="lead">ทุกใบที่รับของเข้ามาก่อนได้ใบส่งของ · ดูได้ว่าใบไหนยังไม่ได้กรอกเลขใบส่งของจริง</p></div>
      <div class="head-actions"><button class="btn primary" id="tdn-new">${ICON.truck} รับเข้าแบบใบชั่วคราว</button></div>
    </div>
    <div class="stats tdn-stats" id="tdn-stats"></div>
    <div class="toolbar">
      <div class="segmented" id="tdn-show" role="group" aria-label="สถานะ">
        <button type="button" data-s="open">ยังไม่ได้กรอก</button><button type="button" data-s="done">กรอกแล้ว</button><button type="button" data-s="all">ทั้งหมด</button>
      </div>
      <div class="search">${ICON.search}<input type="search" id="tdn-q" placeholder="ค้นหาเลขใบ บริษัท หรือชื่อพัสดุ" value="${esc(params.get('q') || '')}"></div>
    </div>
    <p class="tdn-legend muted small">${['pending', 'partial', 'done'].map((st) => `${tempMark(st)} ${TEMP_STATUS[st].label}`).join('<span class="sep">·</span>')}</p>
    <div class="tdn-list" id="tdn-list"></div>`);
  const draw = () => {
    const all = tempLogView();
    const q = $('#tdn-q').value.trim().toLowerCase();
    history.replaceState(null, '', `#/tempdn?show=${show}${q ? '&q=' + encodeURIComponent(q) : ''}`);
    $$('#tdn-show button').forEach((b) => b.classList.toggle('active', b.dataset.s === show));
    const n = (st) => all.filter((d) => d.status === st);
    const pendVal = round2(all.filter((d) => d.status !== 'done').reduce((t, d) => t + d.lines.filter((l) => !l.filled).reduce((x, l) => x + l.value, 0), 0));
    $('#tdn-stats').innerHTML = `
      <div class="card stat tdn-st pending"><span class="label">${tempMark('pending')} ยังไม่ได้กรอก</span><span class="value">${fmtNum(n('pending').length)}</span><span class="sub">ใบ</span></div>
      <div class="card stat tdn-st partial"><span class="label">${tempMark('partial')} กรอกบางรายการ</span><span class="value">${fmtNum(n('partial').length)}</span><span class="sub">ใบ</span></div>
      <div class="card stat tdn-st done"><span class="label">${tempMark('done')} กรอกแล้ว</span><span class="value">${fmtNum(n('done').length)}</span><span class="sub">ใบ</span></div>
      <div class="card stat"><span class="label">มูลค่าที่ยังไม่มีเลขจริง</span><span class="value money">${fmtMoney(pendVal)}</span><span class="sub">บาท</span></div>`;
    const list = all.filter((d) => (show === 'all' || (show === 'done') === (d.status === 'done')) &&
      (!q || [d.temp_no, d.supplier, ...d.real_nos, ...d.lines.map((l) => l.name + ' ' + l.code)].some((v) => String(v || '').toLowerCase().includes(q))));
    $('#tdn-list').innerHTML = list.map((d) => {
      const age = tempAge(d);
      return `<details class="card tdn-doc ${d.status}"${d.status !== 'done' && list.length <= 6 ? ' open' : ''}>
        <summary>
          ${tempMark(d.status)}
          <span class="tdn-main">
            <b>${esc(d.temp_no)}</b>${d.real_nos.length ? ` <span class="tdn-arrow">→</span> <b class="tdn-real">${d.real_nos.map(esc).join(', ')}</b>` : ''}
            <span class="pill ${d.status === 'done' ? 'ok' : 'low'}">${TEMP_STATUS[d.status].label}${d.status === 'partial' ? ` ${fmtNum(d.filled)}/${fmtNum(d.lines.length)}` : ''}</span>
            <span class="muted small tdn-meta">${esc(d.supplier || 'ไม่ระบุบริษัท')} · รับ ${fmtDate(d.date)}${d.status !== 'done' && age ? ` <em class="${age > 14 ? 'neg' : ''}">(ค้าง ${fmtNum(age)} วัน)</em>` : ''} · ${fmtNum(d.lines.length)} รายการ · ${fmtMoney(d.value)} บาท
              ${d.by ? ` · ${byTag(d.by, 'รับเข้าโดย')}` : ''}${d.status === 'done' && d.filled_at ? ` · กรอกเลขจริง ${fmtDate(d.filled_at)}${d.filled_by ? ` ${byTag(d.filled_by, 'โดย')}` : ''}` : ''}</span>
          </span>
          ${d.open_no ? `<button type="button" class="btn primary sm" data-finalize="${esc(d.open_no)}">ใส่เลขจริง</button>` : ''}
        </summary>
        <ul class="tdn-lines">${d.lines.map((l) => `<li class="${l.filled ? 'filled' : 'open'}">
          <span class="tdn-lmark" aria-label="${l.filled ? 'กรอกแล้ว' : 'ยังไม่ได้กรอก'}">${l.filled ? '✓' : '●'}</span>
          <span class="tdn-lname">${esc(l.name)}<span class="muted small"> ${esc(l.code)} · ${fmtMoney(l.price)} บาท/${esc(l.unit)}</span></span>
          <span class="tdn-lno">${l.filled ? `เลขจริง <b>${esc(l.delivery_no)}</b>` : '<span class="warn-t">ยังไม่มีเลขจริง</span>'}</span>
          <b class="num">×${fmtNum(l.qty)} ${esc(l.unit)}</b>
          <button type="button" class="link small" data-receipt="${l.id}">แก้ไข</button></li>`).join('')}</ul>
      </details>`;
    }).join('') || `<div class="card empty">${!all.length ? 'ยังไม่มีใบส่งของชั่วคราว · กด "รับเข้าแบบใบชั่วคราว" เมื่อของมาถึงแต่ยังไม่ได้ใบส่งของ'
      : show === 'open' ? '✓ ไม่มีใบที่ค้างกรอก — ใส่เลขใบส่งของจริงครบทุกใบแล้ว' : 'ไม่พบใบที่ค้นหา'}</div>`;
  };
  $('#tdn-show').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b) { show = b.dataset.s; draw(); } });
  $('#tdn-q').addEventListener('input', draw);
  $('#tdn-new').addEventListener('click', () => receiveBatchForm('', { temp: true }));
  $('#tdn-list').addEventListener('click', (e) => {
    const f = e.target.closest('[data-finalize]');
    if (f) { e.preventDefault(); finalizeDeliveryForm(f.dataset.finalize); return; }
    const r = e.target.closest('[data-receipt]');
    if (r) receiptForm(Number(r.dataset.receipt));
  });
  draw();
}

// ใส่เลขใบส่งของจริงให้ใบชั่วคราวทั้งใบ · back = เปิดหน้าต่างเดิมกลับหลังบันทึก
function finalizeDeliveryForm(from, back) {
  const d = tempDeliveriesView().find((x) => x.delivery_no === from);
  if (!d) { toast('ใบนี้ใส่เลขจริงไปแล้ว', true); return; }
  const body = openModal(`ใส่เลขใบส่งของจริง · ${from}`, `
    <form id="fd-form" class="fields">
      <div class="full sub-card rc-head"><b>${esc(from)}</b><span class="muted small">รับเข้า ${fmtDate(d.date)} · ${fmtNum(d.lines.length)} รายการ · ${fmtMoney(d.value)} บาท</span>
        <ul class="item-lines">${d.lines.map((l) => `<li><span>${esc(l.name)}<span class="muted small"> ${fmtMoney(l.price)} บาท/${esc(l.unit)}</span></span><b>×${fmtNum(l.qty)} ${esc(l.unit)}</b></li>`).join('')}</ul></div>
      <label class="field">เลขใบส่งของจริง <span class="req">*</span><input name="delivery_no" required autocomplete="off" placeholder="เช่น IV-2569/0012"></label>
      ${masterField('suppliers', 'supplier', { label: 'บริษัท / ผู้จำหน่าย', selected: d.supplier, blank: '- ไม่ระบุ -', cls: '' })}
      <p class="muted small full">ทุกรายการในใบนี้จะใช้เลขนี้ และนับเป็นใบส่งของจริงทันที · ราคา/จำนวนไม่ตรงกับใบจริง แก้ทีละรายการได้ที่หน้าบริษัท (แตะรายการในประวัติการส่งของ)</p>
      <div class="actions full"><button type="button" class="btn" data-close>ยกเลิก</button><span class="spacer"></span><button class="btn primary lg">บันทึกเป็นใบจริง</button></div>
    </form>`);
  const form = $('#fd-form', body);
  bindMasterFields(form);
  form.delivery_no.focus();
  $('[data-close]', body).addEventListener('click', () => (back ? back() : closeModal()));
  form.addEventListener('submit', safe(async (e) => {
    e.preventDefault();
    const no = form.delivery_no.value.trim();
    if (!no) { flag(form.delivery_no); throw new Error('กรุณาใส่เลขใบส่งของจริง'); }
    if (BorrowCore.isTempDelivery(no)) { flag(form.delivery_no); throw new Error('กรุณาใส่เลขตามใบส่งของของบริษัท'); }
    const v = formValues(form);
    await store.act('finalizeDelivery', { from, delivery_no: no, supplier: v.supplier || '' },
      { done: () => ['เปลี่ยนเป็นใบส่งของจริงแล้ว', `${from} → ${no}`] });
    refresh();
    if (back) back(); else closeModal();
  }));
}

function supplierForm(s) {
  const body = openModal(s ? 'แก้ไขข้อมูลบริษัท' : 'เพิ่มบริษัทผู้จำหน่าย', `
    <form id="sup-form" class="fields">
      ${oldServerNote()}
      <label class="field full">ชื่อบริษัท <span class="req">*</span><input name="name" required value="${esc(s?.name)}" placeholder="เช่น บริษัท เอ บี ซี จำกัด"></label>
      <label class="field">ผู้ติดต่อ<input name="contact" value="${esc(s?.contact)}" placeholder="เช่น คุณสมศรี (ฝ่ายขาย)"></label>
      <label class="field">เบอร์โทร<input name="phone" type="tel" inputmode="tel" value="${esc(s?.phone)}" placeholder="เช่น 081-234-5678"></label>
      <label class="field full">อีเมล / LINE<input name="email" value="${esc(s?.email)}" placeholder="เช่น sale@abc.co.th"></label>
      <label class="field full">หมายเหตุ<input name="note" value="${esc(s?.note)}" placeholder="เช่น ส่งของทุกวันอังคาร · เครดิต 30 วัน"></label>
      ${s && s.name !== '' ? '<p class="muted small full">เปลี่ยนชื่อบริษัทแล้ว ประวัติการรับเข้าเดิมจะเปลี่ยนเป็นชื่อใหม่ด้วย</p>' : ''}
      <div class="actions full"><button class="btn primary lg">บันทึก</button></div>
    </form>`);
  $('#sup-form', body).addEventListener('submit', safe(async (e) => {
    e.preventDefault();
    const data = formData(e.target);
    if (s) data.old_name = s.name;
    const name = await store.act('saveSupplier', data, { done: (n) => ['บันทึกข้อมูลบริษัทเรียบร้อย', n] });
    refresh();
    showSupplier(name);
  }));
}

// ===================== งบประมาณแผนก (เจ้าหน้าที่): ปีงบประมาณ ต.ค.–ก.ย. · ใบเบิกตัดงบของแผนกอัตโนมัติ =====================
const NO_BUDGET_MSG = 'Apps Script ยังเป็นเวอร์ชันเก่า: วาง AllInOne.gs ล่าสุด แล้ว Deploy → Manage deployments → New version ก่อน จึงจะบันทึกงบประมาณได้';
const thisFiscal = () => BorrowCore.fiscalYear(today());
// คำนวณครั้งเดียวต่อข้อมูลชุดนั้น (เปิดหลายหน้าต่างไม่คำนวณซ้ำ)
const budgetCache = new WeakMap();
function budgetView(fy) {
  let c = budgetCache.get(state.db);
  if (!c) budgetCache.set(state.db, (c = {}));
  return c[fy] || (c[fy] = BorrowCore.budgetSummary(state.db, fy));
}
function budgetYears() {
  const ys = new Set([thisFiscal(), String(Number(thisFiscal()) + 1)]);
  (state.db.budgets || []).forEach((b) => ys.add(b.fiscal_year));
  state.db.requests.forEach((r) => ys.add(BorrowCore.fiscalYear(r.created_at.slice(0, 10))));
  return [...ys].sort().reverse();
}
const budgetTone = (d) => (!d.budget ? 'none' : d.remaining < 0 ? 'over' : d.percent >= 80 ? 'warn' : 'ok');
const signMoney = (v) => `${v < 0 ? '−' : '+'}${fmtMoney(Math.abs(v))}`;
// บรรทัดในใบเบิก: ตัดจากงบแผนกไหน และคงเหลือหลังใบนี้
function requestBudgetLine(raw) {
  const fy = BorrowCore.fiscalYear(raw.created_at.slice(0, 10));
  const d = budgetView(fy).departments.find((x) => x.name === raw.department);
  if (!d || !d.budget) return '';
  const h = d.history.find((x) => x.kind === 'cut' && x.request_id === raw.id);
  return `<dt>ตัดงบประมาณ</dt><dd>งบแผนก ${esc(raw.department)} ปีงบ ${fy}${h ? ` · คงเหลือหลังใบนี้ <b class="${h.balance < 0 ? 'neg' : ''}">${fmtMoney(h.balance)}</b> บาท` : ''}</dd>`;
}

function renderBudget(page) {
  const years = budgetYears();
  const params = hashParams();
  let fy = years.includes(params.get('fy')) ? params.get('fy') : thisFiscal();
  let dept = params.get('d') || '';
  page.insertAdjacentHTML('beforeend', `
    <div class="page-head-row">
      <div class="page-head"><h1>งบประมาณแผนก</h1><p class="lead" id="bg-range"></p></div>
      <div class="head-actions">
        <label class="chip-select bg-year">${ICON.cal}<select id="bg-year" aria-label="ปีงบประมาณ">${years.map((y) => `<option value="${y}">ปีงบ ${y}</option>`).join('')}</select></label>
        <button class="btn" id="bg-csv">${IC_DL}ส่งออก CSV</button>
        <button class="btn primary" id="bg-set">${IC.plus} ตั้งงบ</button>
      </div>
    </div>
    ${state.noBudget ? `<p class="banner full">${NO_BUDGET_MSG}</p>` : ''}
    <section class="card bg-sum" id="bg-stats"></section>
    <div class="bg-grid" id="bg-list"></div>
    <section class="card bg-log">
      <div class="card-head"><h3>ประวัติการตัดงบ <span class="muted small">(ทุกรอบ ล่าสุดอยู่บน)</span></h3>
        <select id="bg-dept" aria-label="เลือกแผนก"></select></div>
      <ul class="rows" id="bg-hist"></ul>
    </section>`);
  $('#bg-year').value = fy;
  const draw = () => {
    history.replaceState(null, '', `#/budget?fy=${fy}${dept ? '&d=' + encodeURIComponent(dept) : ''}`);
    const B = budgetView(fy);
    const t = B.totals;
    // ผ่านปีงบไปแล้วกี่ส่วน (เส้นตั้งบนแถบ) · คาดการณ์ = ยอดตัดงบ ÷ ส่วนที่ผ่านไป
    const t0 = new Date(B.start + 'T00:00:00').getTime(), t1 = new Date(B.end + 'T23:59:59').getTime();
    const elapsed = Math.min(1, Math.max(0, (Date.now() - t0) / (t1 - t0)));
    const project = (used) => (elapsed > 0.02 ? used / elapsed : used);
    const months = Math.round(elapsed * 120) / 10;
    const baht = (v) => `${v < 0 ? '−' : ''}฿${fmtMoney(Math.abs(v)).replace(/\.00$/, '')}`;
    const risky = B.departments.filter((d) => d.budget && (d.remaining < 0 || project(d.used) > d.budget));
    $('#bg-range').textContent = `ปีงบ ${fy} (${fmtDate(B.start)} – ${fmtDate(B.end)})${elapsed > 0 && elapsed < 1 ? ` · ผ่านมา ${fmtNum(months)} จาก 12 เดือน` : ''} · ตัดงบอัตโนมัติเมื่อเบิกของ ตามมูลค่า ณ วันที่เบิก`;
    const usedPct = t.budget ? (t.used / t.budget) * 100 : 0;
    $('#bg-stats').innerHTML = `
      <div class="bg-sum-nums">
        <div><small>งบรวม</small><b>${baht(t.budget)}</b><span>${fmtNum(t.departments)} แผนกที่ตั้งงบ</span></div>
        <div><small>ตัดไปแล้ว</small><b>${baht(t.used)}${t.budget ? ` <em>${fmtNum(Math.round(usedPct))}%</em>` : ''}</b><span>คงเหลือ ${baht(t.remaining)}</span></div>
        <div><small>คาดว่าใช้ทั้งปี</small><b>${baht(Math.round(project(t.used)))}</b><span>${elapsed >= 1 ? 'ปีงบนี้สิ้นสุดแล้ว' : 'จากอัตราการใช้ถึงวันนี้'}</span></div>
        <div class="${risky.length ? 'warn' : ''}"><small>แผนกเสี่ยงเกินงบ</small><b>${fmtNum(risky.length)} แผนก</b><span>${esc(risky.slice(0, 3).map((d) => d.name).join(', ')) || 'อยู่ในงบทุกแผนก'}</span></div>
      </div>
      <div class="bg-meter" style="--u:${Math.min(100, usedPct)}%;--t:${elapsed * 100}%"><i></i><b></b></div>
      <p class="muted small">เส้นตั้ง = ช่วงเวลาที่ผ่านไปของปีงบ · ถ้าแถบยาวกว่าเส้น แปลว่าใช้เร็วกว่ากำหนด</p>`;
    const shown = B.departments.filter((d) => d.budget || d.used);
    $('#bg-list').innerHTML = shown.map((d) => {
      const tone = budgetTone(d);
      const pct = d.budget ? (d.used / d.budget) * 100 : 0;
      const proj = project(d.used);
      const foot = !d.budget ? `<span class="bg-foot">ยังไม่ตั้งงบ · ${fmtNum(d.docs)} ใบเบิก</span>`
        : d.remaining < 0 ? `<span class="bg-foot bad">เกินงบ ${baht(-d.remaining)}</span>`
        : proj > d.budget ? `<span class="bg-foot warn">คาดว่าเกินงบ ${baht(Math.round(proj - d.budget))}</span>`
        : `<span class="bg-foot good">คงเหลือ ${baht(d.remaining)}</span>`;
      return `<button type="button" class="bg-card2 ${tone}" data-dept="${esc(d.name)}" title="${esc(d.full_name || d.name)}">
        <span class="bg-top2">${deptBadge(d.name)}<b class="bg-pct">${d.budget ? `${fmtNum(Math.round(pct))}%` : '–'}</b></span>
        <span class="bg-meter sm${pct > elapsed * 100 + 5 ? ' fast' : ''}${d.remaining < 0 ? ' over' : ''}" style="--u:${Math.min(100, pct)}%;--t:${elapsed * 100}%"><i></i><b></b></span>
        <span class="bg-line"><span>ตัดไป ${baht(d.used)}</span><span>งบ ${d.budget ? baht(d.budget) : '-'}</span></span>
        ${foot}
      </button>`;
    }).join('') || `<div class="card v2-empty"><img src="img/chart.webp" alt="" width="96" height="96"><b>ยังไม่ได้ตั้งงบประมาณปีงบ ${fy}</b><span class="muted small">กด "ตั้งงบ" เพื่อกำหนดงบให้แต่ละแผนก</span></div>`;
    const names = B.departments.filter((d) => d.history.length).map((d) => d.name);
    if (dept && !names.includes(dept)) dept = '';
    $('#bg-dept').innerHTML = `<option value="">ทุกแผนก</option>${names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}`;
    $('#bg-dept').value = dept;
    const rows = B.departments.filter((d) => !dept || d.name === dept)
      .flatMap((d) => d.history.map((h) => ({ ...h, dept: d.name, hasBudget: !!d.budget })))
      .sort((a, b) => b.date.localeCompare(a.date));
    $('#bg-hist').innerHTML = rows.slice(0, 300).map((h) => budgetRow(h, !dept)).join('') ||
      '<li class="empty">ยังไม่มีการตั้งงบหรือใบเบิกในปีงบนี้</li>';
    if (rows.length > 300) $('#bg-hist').insertAdjacentHTML('beforeend', `<li class="empty">แสดง 300 รายการล่าสุด จากทั้งหมด ${fmtNum(rows.length)} · ส่งออก CSV เพื่อดูทั้งหมด</li>`);
    bindRowClicks($('#bg-hist'));
  };
  draw();
  $('#bg-year').addEventListener('change', (e) => { fy = e.target.value; draw(); });
  $('#bg-dept').addEventListener('change', (e) => { dept = e.target.value; draw(); });
  $('#bg-list').addEventListener('click', (e) => { const c = e.target.closest('[data-dept]'); if (c) showBudget(c.dataset.dept, fy); });
  $('#bg-set').addEventListener('click', () => budgetForm(fy));
  bindBudgetDelete($('#bg-hist'), null);
  $('#bg-csv').addEventListener('click', () => {
    const B = budgetView(fy);
    downloadCsv(`budget-${fy}`, ['ปีงบประมาณ', 'แผนก', 'วันเวลา', 'รายการ', 'เลขที่ใบเบิก', 'ผู้เบิก', 'ตัดจากหมวดหมู่', 'จำนวนเงิน (บาท)', 'งบคงเหลือหลังรายการ (บาท)', 'หมายเหตุ'],
      B.departments.flatMap((d) => d.history.map((h) => [fy, d.name, h.date, h.kind === 'cut' ? 'ตัดงบ (ใบเบิก)' : h.amount < 0 ? 'ลดงบ' : 'ตั้ง/เพิ่มงบ', h.request_no || '', h.borrower_name || '',
        (h.categories || []).map((c) => `${c.name} ${fmtMoney(c.value)}`).join(' / '), h.amount, h.balance, h.note || ''])));
  });
}

// 1 แถวในประวัติ: ใบเบิก (ตัดงบ) หรือการตั้ง/ปรับงบ พร้อมยอดคงเหลือหลังรอบนั้น
function budgetRow(h, showDept) {
  if (h.kind === 'cut') {
    return `<li class="row clickable bg-row" data-request="${h.request_id}">
      <span class="bg-ic cut" aria-hidden="true">${ICON.withdraw}</span>
      <div class="row-body"><div class="row-title">ใบเบิก ${esc(h.request_no)}${showDept ? ` · ตัดจากงบแผนก <b>${esc(h.dept)}</b>` : ''}${h.edited_at ? ' <span class="pill">แก้ไขแล้ว</span>' : ''}</div>
        <div class="row-sub">${fmtDateTime(h.date)} · ${esc(h.borrower_name)} · ${fmtNum(h.lines)} รายการ</div>
        ${h.categories.length ? `<div class="bg-cats">${h.categories.map((c) => `<span>${esc(c.name)} <b>${fmtMoney(c.value)}</b></span>`).join('')}</div>` : ''}</div>
      <div class="row-end bg-amt"><b class="neg">${signMoney(h.amount)}</b>${h.hasBudget ? `<small>คงเหลือ <span class="${h.balance < 0 ? 'neg' : ''}">${fmtMoney(h.balance)}</span></small>` : '<small>ยังไม่ตั้งงบ</small>'}</div>
    </li>`;
  }
  return `<li class="row bg-row">
    <span class="bg-ic ${h.amount < 0 ? 'down' : 'up'}" aria-hidden="true">${h.amount < 0 ? IC.minus : IC.plus}</span>
    <div class="row-body"><div class="row-title">${h.amount < 0 ? 'ลดงบประมาณ' : 'ตั้ง/เพิ่มงบประมาณ'}${showDept ? ` · แผนก <b>${esc(h.dept)}</b>` : ''}</div>
      <div class="row-sub">${fmtDateTime(h.date)}${h.note ? ` · ${esc(h.note)}` : ''}</div></div>
    <div class="row-end bg-amt"><b class="${h.amount < 0 ? 'neg' : 'pos'}">${signMoney(h.amount)}</b><small>งบทั้งปีรวม ${fmtMoney(h.total)}</small>
      ${h.id ? `<button type="button" class="link small" data-bg-del="${h.id}">ลบ</button>` : ''}</div>
  </li>`;
}

function showBudget(name, fy) {
  const d = budgetView(fy).departments.find((x) => x.name === name);
  if (!d) return;
  const tone = budgetTone(d);
  const top = d.categories.length ? d.categories[0].value : 0;
  const body = openModal(`งบประมาณ ${d.name} · ปีงบ ${fy}`, `
    ${d.full_name ? `<p class="muted">${esc(d.full_name)}</p>` : ''}
    <div class="stats bg-stats">
      <div class="card stat"><span class="label">งบประมาณ</span><span class="value money">${d.budget ? fmtMoney(d.budget) : '-'}</span><span class="sub">บาท</span></div>
      <div class="card stat"><span class="label">ตัดไปแล้ว</span><span class="value money">${fmtMoney(d.used)}</span><span class="sub">บาท · ${fmtNum(d.docs)} ใบเบิก</span></div>
      <div class="card stat ${tone === 'over' ? 'warn' : ''}"><span class="label">คงเหลือ</span><span class="value money ${d.remaining < 0 ? 'neg' : ''}">${d.budget ? fmtMoney(d.remaining) : '-'}</span><span class="sub">${d.budget ? `ใช้ไป ${fmtNum(d.percent)}%` : 'ยังไม่ตั้งงบ'}</span></div>
    </div>
    ${d.budget ? `<div class="bg-bar lg ${tone}"><span style="width:${Math.min(100, (d.used / d.budget) * 100)}%"></span></div>` : ''}
    <div class="toolbar"><button class="btn primary" id="bg-add">+ เพิ่ม / ลดงบ</button></div>
    ${d.categories.length ? `<h4>ตัดงบจากหมวดหมู่ไหนบ้าง</h4>
    <ul class="bg-catbars">${d.categories.map((c) => `<li><span class="bg-cat-name">${esc(c.name)}</span>
      <span class="bg-cat-bar"><span style="width:${top ? (c.value / top) * 100 : 0}%"></span></span><b>${fmtMoney(c.value)}</b></li>`).join('')}</ul>` : ''}
    <h4>ประวัติการตัดงบ <span class="muted small">(ทุกรอบ ล่าสุดอยู่บน)</span></h4>
    <ul class="rows sub-card">${d.history.slice().reverse().map((h) => budgetRow({ ...h, dept: d.name, hasBudget: !!d.budget }, false)).join('') || '<li class="empty">ยังไม่มีรายการ</li>'}</ul>`, { wide: true });
  bindRowClicks(body);
  $('#bg-add', body).addEventListener('click', () => budgetAdjustForm(d.name, fy));
  bindBudgetDelete(body, () => showBudget(name, fy));
}

function bindBudgetDelete(root, after) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bg-del]');
    if (!b) return;
    e.stopPropagation();
    const row = (state.db.budgets || []).find((x) => x.id === Number(b.dataset.bgDel));
    if (!row) return;
    confirmBox({
      title: 'ลบรายการงบนี้?',
      html: `<p class="muted">${esc(row.department)} · ${signMoney(row.amount)} บาท${row.note ? ` · ${esc(row.note)}` : ''}<br>งบของแผนกจะคำนวณใหม่ (ใบเบิกไม่เปลี่ยน)</p>`,
      ok: 'ลบ',
      onOk: async () => {
        if (state.noBudget) throw new Error(NO_BUDGET_MSG);
        await store.act('removeBudget', { id: row.id }, { done: () => ['ลบรายการงบเรียบร้อย', row.department] });
        refresh();
        after?.();
      },
    });
  });
}

// ตั้งงบทั้งปีหลายแผนกในตารางเดียว (บันทึกเฉพาะแผนกที่ตัวเลขเปลี่ยน เป็นส่วนต่างจากงบเดิม)
function budgetForm(fy) {
  const B = budgetView(fy);
  const body = openModal(`ตั้งงบประมาณ ปีงบ ${fy}`, `
    <form id="bg-form" class="fields">
      <p class="muted small full">ใส่งบทั้งปีของแต่ละแผนก (บาท) เว้นว่าง = ไม่ตั้งงบ · ระบบบันทึกส่วนต่างจากงบเดิมไว้ในประวัติ · ใบเบิกตั้งแต่ ${fmtDate(B.start)} ถึง ${fmtDate(B.end)} ตัดจากงบนี้</p>
      <div class="full table-wrap sub-card"><table class="bg-set">
        <thead><tr><th>แผนก</th><th class="num">ตัดไปแล้ว</th><th class="num">งบทั้งปี (บาท)</th></tr></thead>
        <tbody>${B.departments.filter((d) => state.db.departments.some((x) => x.name === d.name)).map((d) => `<tr>
          <td><b>${esc(d.name)}</b>${d.full_name ? `<div class="muted small">${esc(d.full_name)}</div>` : ''}</td>
          <td class="num">${fmtMoney(d.used)}</td>
          <td class="num"><input name="amt" data-dept="${esc(d.name)}" inputmode="decimal" placeholder="0.00" value="${d.budget ? d.budget : ''}" data-was="${d.budget}"></td></tr>`).join('')}</tbody>
      </table></div>
      <label class="field full">หมายเหตุ <span class="hint">(ไม่บังคับ)</span><input name="note" placeholder="เช่น งบตามแผนปี ${fy} / ได้รับจัดสรรเพิ่ม"></label>
      <div class="actions full"><button class="btn primary lg">บันทึกงบประมาณ</button></div>
    </form>`, { wide: true });
  const inputs = $$('input[name="amt"]', body);
  inputs.forEach((inp, i) => inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); (inputs[i + 1] || inp).focus(); } }));
  $('#bg-form', body).addEventListener('submit', safe(async (e) => {
    e.preventDefault();
    const items = inputs.map((inp) => ({ department: inp.dataset.dept, amount: inp.value.replace(/[,\s]/g, '') || '0', was: Number(inp.dataset.was) }))
      .filter((x) => round2(Number(x.amount)) !== round2(x.was));
    if (!items.length) throw new Error('ยังไม่ได้เปลี่ยนงบของแผนกใด');
    if (items.some((x) => !(Number(x.amount) >= 0))) throw new Error('งบประมาณต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
    if (state.noBudget) throw new Error(NO_BUDGET_MSG);
    const n = await store.act('setBudgets', { fiscal_year: fy, note: e.target.note.value, items: items.map(({ department, amount }) => ({ department, amount })) },
      { done: (c) => ['บันทึกงบประมาณเรียบร้อย', `ปรับงบ ${c} แผนก · ปีงบ ${fy}`] });
    closeModal();
    refresh();
    return n;
  }));
}

// เพิ่ม / ลดงบของแผนกเดียว (เช่น ได้รับจัดสรรเพิ่มกลางปี)
function budgetAdjustForm(name, fy) {
  const body = openModal(`เพิ่ม / ลดงบ ${name} · ปีงบ ${fy}`, `
    <form id="bga-form" class="fields">
      <div class="segmented full" id="bga-kind"><button type="button" data-k="1" class="active">เพิ่มงบ</button><button type="button" data-k="-1">ลดงบ</button></div>
      <label class="field full">จำนวนเงิน (บาท) <span class="req">*</span><input name="amount" inputmode="decimal" required placeholder="เช่น 5,000"></label>
      <label class="field full">หมายเหตุ<input name="note" placeholder="เช่น ได้รับจัดสรรเพิ่ม / โอนงบให้แผนกอื่น"></label>
      <div class="actions full"><button class="btn primary lg">บันทึก</button></div>
    </form>`);
  let sign = 1;
  $('#bga-kind', body).addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    sign = Number(b.dataset.k);
    $$('#bga-kind button', body).forEach((x) => x.classList.toggle('active', x === b));
  });
  $('#bga-form', body).addEventListener('submit', safe(async (e) => {
    e.preventDefault();
    const v = Number(e.target.amount.value.replace(/[,\s฿]/g, ''));
    if (!(v > 0)) throw new Error('กรุณาใส่จำนวนเงินมากกว่า 0');
    if (state.noBudget) throw new Error(NO_BUDGET_MSG);
    await store.act('addBudget', { department: name, fiscal_year: fy, amount: sign * v, note: e.target.note.value },
      { done: () => [sign > 0 ? 'เพิ่มงบเรียบร้อย' : 'ลดงบเรียบร้อย', `${name} ${signMoney(sign * v)} บาท`] });
    refresh();
    showBudget(name, fy);
  }));
}

// ===================== Settings =====================
function renderSettings(page) {
  const isDept = (table) => table === 'departments';
  const addForm = (table) => `<form class="set-add" data-add="${table}" hidden>
        <input name="name" placeholder="${isDept(table) ? 'ชื่อย่อ เช่น ICU' : MASTER_UI[table]?.placeholder || 'เพิ่มใหม่...'}" required>
        ${isDept(table) ? '<input name="full_name" placeholder="ชื่อเต็ม (ถ้ามี)"><input name="head_name" placeholder="ชื่อหัวหน้าแผนก (ถ้ามี)" lang="th" data-thai>' : ''}
        <button class="btn primary sm">บันทึก</button><button type="button" class="btn sm plain" data-add-cancel>ยกเลิก</button></form>`;
  const head = (table, title) => `<div class="card-head"><h3>${title}</h3><button type="button" class="btn sm" data-add-open="${table}">${IC.plus} เพิ่ม</button></div>`;
  const deptCard = `
    <section class="card set-card">
      ${head('departments', 'หน่วยงาน')}
      ${addForm('departments')}
      <ul class="rows">${(state.db.departments || []).map((x) => `<li class="row v2-row set-dept">
          ${deptBadge(x.name)}
          <div class="row-body"><div class="row-title">${esc(x.full_name || x.name)}</div>
            <div class="row-sub">${x.full_name ? `${esc(x.name)} · ` : ''}ผู้อนุมัติ: <span class="${x.head_name ? '' : 'warn-t'}">${x.head_name ? esc(x.head_name) : 'ยังไม่ได้ตั้ง'}</span>${x.head_position ? ` · ${esc(x.head_position)}` : ''}</div></div>
          <div class="row-end set-acts"><button class="link" data-edit-dept="${esc(x.name)}">แก้ไข</button><button class="link danger-t" data-remove-departments="${esc(x.name)}">ลบ</button></div>
        </li>`).join('') || '<li class="v2-empty"><span class="muted">ยังไม่มีหน่วยงาน</span></li>'}</ul>
    </section>`;
  const chipCard = (table, title) => `
    <section class="card set-card">
      ${head(table, title)}
      ${addForm(table)}
      <div class="set-chips">${(state.db[table] || []).map((x) => `<span class="set-chip">${esc(x.name)}<button type="button" data-remove-${table}="${esc(x.name)}" aria-label="ลบ ${esc(x.name)}">×</button></span>`).join('') || '<span class="muted small">ยังไม่มีข้อมูล</span>'}</div>
    </section>`;
  page.insertAdjacentHTML('beforeend', `
    <div class="page-head"><h1>รายการตัวเลือก</h1><p class="lead">หน่วยงาน หัวหน้าหน่วยงาน ตัวเลือกในฟอร์ม และบัญชีเจ้าหน้าที่ (บันทึกลงแท็บใน Google Sheet)</p></div>
    ${oldServerNote()}
    <div class="set-grid">
      <div class="set-col">
        ${deptCard}
        <section class="card staff-card set-card" id="staff-card"><div class="card-head"><h3>บัญชีเจ้าหน้าที่</h3></div><p class="muted card-pad">กำลังโหลด…</p></section>
      </div>
      <div class="set-col">
        ${chipCard('categories', 'หมวดหมู่')}
        ${chipCard('units', 'หน่วยนับ')}
        ${chipCard('locations', 'สถานที่เก็บ')}
        ${DEMO ? `<section class="card set-card"><div class="card-head"><h3>โหมดทดลอง</h3></div>
          <p class="muted small set-pad">ใช้ฝึกเบิกและจ่ายของ ข้อมูลเก็บในเบราว์เซอร์นี้เท่านั้น ไม่เข้า Google Sheet จริง</p>
          <div class="set-line"><span><b>ล้างข้อมูลทดลองทั้งหมด</b><small>ใบเบิกและความเคลื่อนไหวที่ทดลองจะหายไป</small></span><button class="btn sm danger" id="reset-demo">ล้างข้อมูล</button></div></section>`
          : `<section class="card set-card"><div class="card-head"><h3>Google Sheets</h3></div><p class="muted small set-pad">ข้อมูลทั้งหมดอยู่ใน Google Sheet ที่เชื่อมไว้
            แก้ชื่อ/สถานที่เก็บใน Sheet ได้โดยตรง แต่ควรปรับ <strong>จำนวน</strong> ผ่านเว็บนี้เพื่อให้มีประวัติสต็อกครบ</p></section>`}
        <p class="muted small">บริษัทผู้จำหน่าย (เพิ่ม แก้ไข ลบ ข้อมูลติดต่อ) อยู่ที่เมนู <a href="#/suppliers">บริษัท</a></p>
      </div>
    </div>`);
  $$('[data-add-open]', page).forEach((b) => b.addEventListener('click', () => {
    const f = $(`[data-add="${b.dataset.addOpen}"]`, page);
    f.hidden = !f.hidden;
    if (!f.hidden) f.name.focus();
  }));
  $$('[data-add-cancel]', page).forEach((b) => b.addEventListener('click', () => { b.closest('form').hidden = true; }));

  $$('[data-add]').forEach((f) => f.addEventListener('submit', safe(async (e) => {
    e.preventDefault();
    if (MASTER_UI[f.dataset.add] && state.oldServer) throw new Error(OLD_SERVER_MSG);
    const name = f.name.value.trim();
    const head = f.head_name?.value.trim().replace(/\s+/g, ' ') || '';
    if (head && !isThaiName(head)) { flag(f.head_name); throw new Error('ชื่อหัวหน้าแผนกต้องเป็นภาษาไทย'); }
    await store.act('addMaster', { table: f.dataset.add, name, full_name: f.full_name?.value, head_name: head }, { done: () => ['เพิ่มเรียบร้อย', name] });
    refresh();
  })));
  for (const table of ['departments', 'categories', 'units', 'locations', 'suppliers']) {
    $$(`[data-remove-${table}]`).forEach((b) => b.addEventListener('click', () => {
      const name = b.getAttribute(`data-remove-${table}`);
      confirmBox({
        title: `ลบ "${name}" ใช่ไหม?`,
        html: '<p class="muted small">ข้อมูลเดิมที่เคยบันทึกชื่อนี้ไว้ยังอยู่ครบ</p>',
        ok: 'ลบ',
        onOk: async () => {
          await store.act('removeMaster', { table, name }, { done: () => ['ลบเรียบร้อย', name] });
          refresh();
        },
      });
    }));
  }
  $$('[data-edit-dept]').forEach((b) => b.addEventListener('click', () => editDepartment(b.dataset.editDept)));
  drawStaffCard($('#staff-card'));
  $('#reset-demo')?.addEventListener('click', () => {
    if (!confirm('ล้างข้อมูลทดลองทั้งหมด?')) return;
    try { localStorage.removeItem(DEMO_KEY); } catch { /* ignore */ }
    state.db = demoLoad();
    toast('รีเซ็ตข้อมูลแล้ว');
    refresh();
  });
}

// ===================== บัญชีเจ้าหน้าที่: ชื่อผู้ใช้ + รหัส PIN แยกรายคน (ชื่อที่แสดงบันทึกในประวัติว่าใครทำ) =====================
// admin (ผู้ดูแลระบบ · รหัส = ADMIN_PIN) เพิ่ม/แก้/ปิด/ลบบัญชีได้ · เจ้าหน้าที่คนอื่นเปลี่ยนชื่อ/รหัสของตัวเองได้
let staffCache = null;
async function drawStaffCard(box, fresh = false) {
  if (!box) return;
  let list;
  try {
    list = !fresh && staffCache ? staffCache : await store.run('listStaff');
    staffCache = list;
  } catch (e) {
    box.innerHTML = `<div class="card-head"><h3>บัญชีเจ้าหน้าที่</h3></div><p class="muted card-pad">${esc(/ไม่รู้จักคำสั่ง/.test(e.message) ? 'Apps Script ยังเป็นเวอร์ชันเก่า: วาง AllInOne.gs ล่าสุด แล้ว Deploy → New version ก่อน จึงจะมีบัญชีเจ้าหน้าที่แยกรายคน' : e.message)}</p>`;
    return;
  }
  if (!box.isConnected) return;
  const me = state.me || {};
  const master = !!me.master;
  box.innerHTML = `<div class="card-head"><h3>บัญชีเจ้าหน้าที่</h3>${master ? `<button type="button" class="btn primary sm" data-staff-add>${IC.plus} เพิ่มบัญชี</button>` : ''}</div>
    <p class="muted small staff-note">เข้าสู่ระบบด้วย <b>ชื่อผู้ใช้ + รหัส PIN ${PIN_LENGTH} หลัก</b> · ชื่อที่แสดงจะบันทึกในประวัติว่าใครรับเข้า ใครติ๊กรับของ/เซ็น ใครแก้ใบเบิก
      ${master ? '· บัญชี admin ใช้รหัส ADMIN_PIN ใน Apps Script (หลังเพิ่มบัญชีให้ทุกคนแล้ว ควรเปลี่ยน ADMIN_PIN ไม่ให้ใช้รหัสร่วมกัน)' : ''}</p>
    <ul class="rows">${list.map((a) => `<li class="row v2-row staff-row${a.active ? '' : ' off'}">
      <span class="avatar" aria-hidden="true">${esc([...String(a.name || a.username).replace(/^(นาย|นางสาว|นาง|น\.ส\.)\s*/, '')][0] || '?')}</span>
      <div class="row-body"><div class="row-title">${esc(a.name)}${a.username === me.username ? ' <span class="pill ok">คุณ</span>' : ''}${a.active ? '' : ' <span class="pill low">ปิดใช้งาน</span>'}</div>
        <div class="row-sub"><code>${esc(a.username)}</code> · ${a.master ? 'ผู้ดูแลหลัก' : 'เจ้าหน้าที่พัสดุ'}${a.created_at ? ` · สร้างเมื่อ ${fmtDate(a.created_at)}` : ''}</div></div>
      <div class="row-end set-acts">${master || a.username === me.username ? `<button type="button" class="link" data-staff-edit="${esc(a.username)}">${a.username === me.username && !master ? 'เปลี่ยนชื่อ/รหัส' : 'แก้ไข'}</button>` : ''}
        ${master && !a.master ? `<button type="button" class="link danger-t" data-staff-del="${esc(a.username)}">ลบ</button>` : ''}</div></li>`).join('')}</ul>`;
  $('[data-staff-add]', box)?.addEventListener('click', () => staffForm(null, box));
  $$('[data-staff-edit]', box).forEach((b) => b.addEventListener('click', () => staffForm(list.find((a) => a.username === b.dataset.staffEdit), box)));
  $$('[data-staff-del]', box).forEach((b) => b.addEventListener('click', () => {
    const a = list.find((x) => x.username === b.dataset.staffDel);
    confirmBox({
      title: `ลบบัญชี "${a.name}" (${a.username})?`,
      html: '<p class="muted small">เข้าสู่ระบบด้วยบัญชีนี้ไม่ได้อีก · ชื่อในประวัติที่บันทึกไว้แล้วยังอยู่ครบ · ถ้าแค่พักการใช้งาน ใช้ "แก้ไข → ปิดใช้งาน" แทน</p>',
      ok: 'ลบบัญชี',
      onOk: async () => {
        staffCache = await store.act('removeStaff', { username: a.username }, { busy: ['กำลังลบบัญชี', a.name], done: () => ['ลบบัญชีเรียบร้อย', a.name] });
        drawStaffCard(box);
      },
    });
  }));
}
function staffForm(a, box) {
  const isNew = !a;
  const mine = a && a.username === state.me?.username;
  const body = openModal(isNew ? 'เพิ่มบัญชีเจ้าหน้าที่' : mine ? 'บัญชีของฉัน' : `แก้ไขบัญชี ${a.name}`, `
    <form id="sf-form" class="fields">
      <label class="field">ชื่อผู้ใช้ (username) ${isNew ? '<span class="req">*</span>' : ''}<input name="username" ${isNew ? 'required' : 'readonly class="auto-code"'} value="${esc(a?.username || '')}"
        autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="เช่น somchai">
        <span class="hint">ภาษาอังกฤษ/ตัวเลข 3–20 ตัว ใช้ตอนเข้าสู่ระบบ</span></label>
      <label class="field">ชื่อที่แสดงในประวัติ <span class="req">*</span><input name="name" required value="${esc(a?.name || '')}" placeholder="เช่น สมชาย ใจดี"></label>
      ${a?.master ? '<p class="muted small full">รหัสของ admin = ADMIN_PIN ใน Apps Script (ตั้งค่าโปรเจ็กต์ → คุณสมบัติของสคริปต์) เปลี่ยนในเว็บไม่ได้</p>'
        : `<label class="field">รหัส PIN ${PIN_LENGTH} หลัก ${isNew ? '<span class="req">*</span>' : '<span class="hint">(เว้นว่าง = ใช้รหัสเดิม)</span>'}<input name="pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="${PIN_LENGTH}"></label>
        <label class="field">ยืนยันรหัส PIN<input name="pin2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="${PIN_LENGTH}"></label>`}
      ${!isNew && !a.master && state.me?.master && !mine ? `<label class="check full"><input type="checkbox" name="active" ${a.active ? 'checked' : ''}> เปิดใช้งาน (ปิด = เข้าสู่ระบบไม่ได้ชั่วคราว)</label>` : ''}
      <div class="actions full"><button type="button" class="btn" data-close>ยกเลิก</button><span class="spacer"></span><button class="btn primary lg">บันทึก</button></div>
    </form>`);
  const form = $('#sf-form', body);
  $('[data-close]', body).addEventListener('click', closeModal);
  form.addEventListener('submit', safe(async (e) => {
    e.preventDefault();
    const username = form.username.value.trim().toLowerCase();
    const name = form.name.value.trim();
    if (!/^[a-z0-9._-]{3,20}$/.test(username)) { flag(form.username); throw new Error('ชื่อผู้ใช้ใช้ภาษาอังกฤษตัวเล็ก ตัวเลข จุด หรือขีด 3–20 ตัว'); }
    if (!name) { flag(form.name); throw new Error('กรุณาใส่ชื่อที่แสดง'); }
    const pin = form.pin?.value.trim() || '';
    if (form.pin && (isNew || pin)) {
      if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)) { flag(form.pin); throw new Error(`รหัส PIN ต้องเป็นตัวเลข ${PIN_LENGTH} หลัก (ใส่บนแป้นตัวเลขตอนเข้าสู่ระบบ)`); }
      if (pin !== form.pin2.value.trim()) { flag(form.pin2); throw new Error('ยืนยันรหัส PIN ไม่ตรงกัน'); }
    }
    const payload = { username, name, is_new: isNew };
    if (pin) payload.pin = pin;
    if (form.active) payload.active = form.active.checked;
    staffCache = await store.act('saveStaff', payload, { busy: ['กำลังบันทึกบัญชี', name], done: () => [isNew ? 'เพิ่มบัญชีเรียบร้อย' : 'บันทึกบัญชีเรียบร้อย', `${name} · ${username}`] });
    if (mine) { setMe({ ...state.me, name }); renderMode(); }
    if (mine && pin) { state.pin = pin; sessionStorage.setItem('pin', pin); if (station.info?.login) stationCall('/login', { post: true, body: `${state.user}\n${pin}` }).catch(() => {}); }
    closeModal();
    drawStaffCard(box);
  }));
  (isNew ? form.username : form.name).focus();
}

// แก้ข้อมูลแผนก (เจ้าหน้าที่): ชื่อเต็ม + ชื่อหัวหน้าแผนก (ใส่ในใบเบิกใหม่ของแผนกนี้อัตโนมัติ)
function editDepartment(name) {
  const d = state.db.departments.find((x) => x.name === name);
  if (!d) return;
  const body = openModal(`แผนก ${name}`, `
    <form id="dp-form" class="fields">
      <label class="field full">ชื่อเต็ม <span class="hint">(ถ้ามี)</span><input name="full_name" value="${esc(d.full_name)}" placeholder="เช่น งานการพยาบาลผู้ป่วยหนัก"></label>
      <label class="field full">ชื่อ-นามสกุลหัวหน้าแผนก <span class="hint">(ภาษาไทย)</span>
        <input name="head_name" lang="th" data-thai value="${esc(d.head_name)}" placeholder="เช่น นางสาวสมหญิง รักดี"></label>
      <label class="field full">ตำแหน่งของหัวหน้าแผนก <span class="hint">(พิมพ์ในวงเล็บใต้ชื่อผู้เบิก · เลือกจากรายการหรือพิมพ์เองได้)</span>
        <input name="head_position" list="pos-list" value="${esc(d.head_position)}" placeholder="เช่น พยาบาลวิชาชีพชำนาญการ">${positionList()}</label>
      <label class="check wrap full"><input type="checkbox" name="position_all"> ใช้ตำแหน่งนี้กับทุกแผนกที่ยังไม่ได้ตั้งตำแหน่งด้วย</label>
      <p class="muted small full">ใบเบิกใหม่ของแผนกนี้จะได้ชื่อหัวหน้าแผนกอัตโนมัติ (ผู้เบิกไม่ต้องกรอก) และพิมพ์เป็น "ผู้เบิก" ในใบเบิก
        · ใบเบิกที่บันทึกไปแล้วคงชื่อเดิม (แก้ได้ที่ "แก้ไขใบเบิก") · เว้นว่าง = ใบเบิกใช้ชื่อผู้เบิกเป็นผู้เบิก</p>
      <div class="actions full"><button type="button" class="btn" data-close>ยกเลิก</button><span class="spacer"></span><button class="btn primary lg">บันทึก</button></div>
    </form>`);
  const form = $('#dp-form', body);
  $('[data-close]', body).addEventListener('click', closeModal);
  form.addEventListener('submit', safe(async (e) => {
    e.preventDefault();
    const head = form.head_name.value.trim() ? checkThai(form, 'head_name', 'ชื่อหัวหน้าแผนก') : '';
    await store.act('saveDepartment', { name, full_name: form.full_name.value.trim(), head_name: head,
      head_position: form.head_position.value.trim(), position_all: form.position_all.checked },
      { busy: ['กำลังบันทึกแผนก', 'กำลังบันทึกลง Google Sheet…'], done: () => ['บันทึกแผนกเรียบร้อย', head ? `${name} · หัวหน้า ${head}` : name] });
    closeModal();
    refresh();
  }));
}

// ===================== หน้าวิธีใช้งาน =====================
const DEVICE = PdfDoc.isIOS ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'pc';
// ชื่ออุปกรณ์และเคล็ดลับในหน้าวิธีใช้งาน (ขั้นตอนเป็นภาพใน SAVE_DEMO)
const SAVE_GUIDE = {
  ios: {
    label: 'iPhone / iPad', short: 'iPhone',
    tips: [
      'ถ้าเปิดเว็บจากลิงก์ใน <b>LINE</b> ให้แตะ <span class="kbd icon">' + ICON.dots + '</span> หรือ <span class="kbd">⋯</span> มุมบน → <b>เปิดใน Safari</b> ก่อน ปุ่มบันทึกจะทำงานได้ถูกต้อง',
      'ส่งไฟล์ให้หัวหน้าหรือเจ้าหน้าที่พัสดุทาง LINE ได้: ในหน้าต่างแชร์แตะไอคอน <b>LINE</b> แล้วเลือกห้องแชต',
    ],
  },
  android: {
    label: 'Android', short: 'Android',
    tips: [
      'ถ้าเปิดเว็บจากลิงก์ใน <b>LINE</b> ให้แตะ <span class="kbd icon">' + ICON.dots + '</span> มุมบน → <b>เปิดในเบราว์เซอร์อื่น / Chrome</b> ก่อน จะดาวน์โหลดไฟล์ได้',
      'ส่งไฟล์ให้หัวหน้าหรือเจ้าหน้าที่พัสดุ: เปิดไฟล์ → แชร์ → LINE',
    ],
  },
  pc: {
    label: 'คอมพิวเตอร์', short: 'คอม',
    tips: [],
  },
};

// ขั้นตอนการเบิก ใช้ทั้งป๊อปอัปสอนใช้งานและหน้าวิธีใช้งาน · ภาพหน้าจอมือถือจริง (กรอบสีส้ม = ปุ่ม/ช่องที่ต้องกด) อยู่ใน docs/tour/
// s = หัวข้อสั้นเหนือชื่อขั้น · d = คำอธิบายในป๊อปอัป · pts = ข้อย่อยในหน้าวิธีใช้งาน
const GUIDE = [
  { img: 'g-pick', s: 'เลือกพัสดุ', t: 'ค้นหา แล้วกด "เพิ่มลงใบเบิก"', d: 'เมนู เบิกพัสดุ → พิมพ์ชื่อหรือรหัสพัสดุ เช่น airway, ถุงมือ หรือ NSO-010 แล้วกด เพิ่มลงใบเบิก',
    pts: ['เมนู <b>เบิกพัสดุ</b> → พิมพ์ชื่อหรือรหัส', 'กด <b>เพิ่มลงใบเบิก</b> แล้วปรับจำนวนด้วย <b>−</b> <b>+</b>'] },
  { img: 'g-multi', s: 'เลือกพัสดุ', t: 'เลือกได้หลายรายการในใบเดียว', d: 'ทุกรายการที่เพิ่มรวมเป็นใบเบิกใบเดียว บนมือถือกดแถบ ดูใบเบิก ด้านล่างเพื่อเปิดใบเบิก',
    pts: ['ทุกรายการรวมเป็น <b>ใบเบิก 1 ใบ</b>', 'มือถือ: กดแถบ <b>ดูใบเบิก</b> ด้านล่าง'] },
  { img: 'g-out', s: 'ของหมด', warn: true, t: 'ของหมด ต้องติดต่อก่อนเบิก', d: 'กดของที่หมดจะมีป๊อปอัปให้โทรหรือทัก LINE ถามเจ้าหน้าที่พัสดุก่อน แล้วจึงกด สอบถามแล้ว เลือกเบิก',
    pts: ['<b>โทร</b> หรือ <b>ทัก LINE</b> ถามเจ้าหน้าที่พัสดุก่อน', 'แล้วจึงกด <b>สอบถามแล้ว เลือกเบิก</b>'] },
  { img: 'g-form', s: 'กรอกข้อมูล', t: 'กรอกชื่อ แผนก แล้วกด "ยืนยันใบเบิก"', d: 'ใส่ชื่อจริงและนามสกุลจริงเป็นภาษาไทย เลือกแผนก แล้วกด ยืนยันใบเบิก ครั้งต่อไประบบจำไว้ให้',
    pts: ['ชื่อ-นามสกุลจริง <b>ภาษาไทย</b> และ <b>แผนก</b>', 'กด <b>ยืนยันใบเบิก</b> · ครั้งต่อไประบบจำไว้ให้'] },
  { img: 'g-check', s: 'ยืนยัน', t: 'ตรวจใบสรุป แล้วกด "ยืนยันเบิก"', d: 'ตรวจรายการและจำนวนอีกครั้ง ถูกต้องกด ยืนยันเบิก ต้องแก้กด กลับไปแก้ไข',
    pts: ['ตรวจรายการและจำนวนอีกครั้ง', 'ถูกต้องกด <b>ยืนยันเบิก</b> · ต้องแก้กด <b>กลับไปแก้ไข</b>'] },
  { img: 'g-ticket', s: 'รับของ', t: 'ได้ e-Ticket พร้อม QR', d: 'ได้เลขที่ใบเบิก เช่น WD69-001 แสดง QR บนตั๋วให้เจ้าหน้าที่พัสดุตอนรับของ',
    pts: ['ได้ <b>เลขที่ใบเบิก</b> เช่น WD69-001', 'แสดง <b>QR</b> ให้เจ้าหน้าที่ตอนรับของ'] },
];
// หลังเบิกเสร็จ (การ์ดในหน้าวิธีใช้งาน และ 2 หน้าท้ายของป๊อปอัป)
const AFTER = [
  { img: 'g-save', s: 'บันทึก', t: 'บันทึกตั๋วลงแกลเลอรี่ และใบเบิก PDF', d: 'กด บันทึกตั๋วลงแกลเลอรี่ เก็บภาพตั๋วไว้ในเครื่อง และกด บันทึก PDF / ดาวน์โหลด PDF เก็บใบเบิกไว้พิมพ์ลงลายมือชื่อ',
    p: 'เก็บภาพตั๋วไว้ในเครื่อง และเก็บใบเบิก PDF ไว้พิมพ์ลงลายมือชื่อ', go: ['h-save', 'ดูวิธีบันทึกและพิมพ์'], link: ['#save-demo', 'ดูวิธีบันทึกไฟล์ทีละขั้น'] },
  { img: 'g-find', s: 'เช็คตั๋ว', t: 'ตั๋วหาย? เช็คย้อนหลังได้', d: 'เมนู เช็คตั๋ว กรอกชื่อจริงและเลือกแผนก จะเห็นตั๋วของคุณย้อนหลัง 90 วัน',
    p: 'เมนู เช็คตั๋ว กรอกชื่อจริงและแผนก ดูตั๋วย้อนหลัง 90 วัน', href: ['#/tickets', 'ไปหน้าเช็คตั๋ว'], link: ['#/help', 'อ่านวิธีใช้งานฉบับเต็ม'] },
];
const tourImg = (src, alt, eager) => `<img src="tour/${src}.jpg" alt="${esc(alt)}" width="393" height="460" ${eager ? '' : 'loading="lazy" '}decoding="async">`;

function renderHelp(page) {
  const want = hashParams().get('s');
  let dev = DEVICE;
  let n = 0;
  page.insertAdjacentHTML('beforeend', `
    <section class="hp-hero">
      <div class="hp-aura" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="hp-hero-tx">
        <span class="hp-kick">${ICON.book}คู่มือการใช้งาน</span>
        <h1>เบิกพัสดุง่าย ๆ<br><em>ไม่ต้องเขียนใบเบิก</em></h1>
        <p>เลือกพัสดุ กรอกชื่อและแผนก แล้วรับ e-Ticket พร้อม QR ได้ทันที ทำบนมือถือหรือคอมพิวเตอร์ก็ได้</p>
        <div class="hp-hero-act">
          <button type="button" class="btn primary lg" data-tour><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.1v13.8a1 1 0 0 0 1.5.86l11-6.9a1 1 0 0 0 0-1.72l-11-6.9A1 1 0 0 0 8 5.1Z"/></svg>ดูแบบสไลด์</button>
          <a class="btn lg" href="#/request">เริ่มเบิกพัสดุ</a>
        </div>
      </div>
      <div class="hp-hero-art" aria-hidden="true"><div class="hp-phone">${tourImg('g-home', '', true)}</div><div class="hp-phone back">${tourImg('g-ticket', '', true)}</div></div>
    </section>
    <nav class="hp-toc" aria-label="หัวข้อในหน้านี้">
      ${[['h-steps', 'ขั้นตอนการเบิก'], ['h-after', 'หลังเบิกเสร็จ'], ['h-save', 'บันทึกและพิมพ์'], ['h-faq', 'คำถามที่พบบ่อย']]
        .map(([id, t], i) => `<button type="button" data-go="${id}"><span>${i + 1}</span>${t}</button>`).join('')}
    </nav>
    <section class="card hp-sec" id="h-steps">
      <div class="hp-sec-head">
        <div><h2>ขั้นตอนการเบิก</h2><p>เลื่อนดูทีละขั้น · <span class="guide-mark">กรอบสีส้ม</span> คือปุ่มที่ต้องกด</p></div>
        <div class="hp-arrows">
          <button type="button" class="hp-arrow" data-rail="-1" aria-label="ขั้นก่อนหน้า"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.7 6.7 13.3 5.3 6.6 12l6.7 6.7 1.4-1.4L9.4 12Z"/></svg></button>
          <button type="button" class="hp-arrow" data-rail="1" aria-label="ขั้นถัดไป">${ICON.chev}</button>
        </div>
      </div>
      <ol class="hp-rail">
        ${GUIDE.map((x, i) => `<li class="hp-card${x.warn ? ' warn' : ''}"${x.warn ? ' id="h-out"' : ''}>
          <figure class="hp-shot">${tourImg(x.img, x.t, i < 3)}</figure>
          <div class="hp-card-tx">
            <div class="hp-card-top"><span class="hp-n">${x.warn ? '!' : ++n}</span><small>${x.s}</small></div>
            <h3>${x.t}</h3>
            <ul>${x.pts.map((l) => `<li>${l}</li>`).join('')}</ul>
            ${x.warn ? '<button type="button" class="link hp-more" data-go="h-faq">ช่องทางติดต่องานพัสดุ ›</button>' : ''}
          </div>
        </li>`).join('')}
      </ol>
    </section>
    <section class="card hp-sec" id="h-after">
      <div class="hp-sec-head"><div><h2>หลังเบิกเสร็จ</h2><p>เก็บตั๋วไว้ แล้วนำไปรับของที่คลังพัสดุ</p></div></div>
      <div class="hp-after">
        ${AFTER.map((x) => `<article class="hp-tile">
          <figure class="hp-shot">${tourImg(x.img, x.t)}</figure>
          <div class="hp-tile-tx">
            <small>${x.s}</small><h3>${x.t}</h3><p>${x.p}</p>
            ${x.go ? `<button type="button" class="link hp-more" data-go="${x.go[0]}">${x.go[1]} ›</button>` : `<a class="link hp-more" href="${x.href[0]}">${x.href[1]} ›</a>`}
          </div>
        </article>`).join('')}
      </div>
    </section>
    <section class="card hp-sec" id="h-save">
      <div class="hp-sec-head">
        <div><h2>บันทึกและพิมพ์ใบเบิก (PDF)</h2><p>ระบบเลือกเครื่องที่ใช้อยู่ให้แล้ว ทำตามภาพทีละขั้น</p></div>
        <button type="button" class="btn hp-slide" data-save-demo><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.1v13.8a1 1 0 0 0 1.5.86l11-6.9a1 1 0 0 0 0-1.72l-11-6.9A1 1 0 0 0 8 5.1Z"/></svg>ดูแบบสไลด์</button>
      </div>
      <div class="segmented big" id="help-dev" role="tablist">
        ${Object.entries(SAVE_GUIDE).map(([k, g]) => `<button type="button" role="tab" data-dev="${k}"><span class="l-long">${g.label}</span><span class="l-short" aria-hidden="true">${g.short}</span></button>`).join('')}
      </div>
      <div id="help-dev-body"></div>
    </section>
    <section class="hp-end" id="h-faq">
      <div class="card hp-sec hp-faq guide-faq">
        <h2>คำถามที่พบบ่อย</h2>
        <details><summary>ตั๋วหาย หรือลืมบันทึกไฟล์</summary><p>เข้าเมนู <b>เช็คตั๋ว</b> กรอกชื่อจริงและแผนก เปิดตั๋วแล้วบันทึกใหม่ได้ หรือแจ้งเจ้าหน้าที่พัสดุพร้อม <b>เลขที่ใบเบิก</b></p></details>
        <details><summary>ของที่ต้องการขึ้นว่า "หมด"</summary><p>ต้องโทรหรือทัก LINE สอบถามเจ้าหน้าที่พัสดุก่อนเบิกทุกครั้ง</p></details>
        <details><summary>ดูยอดพัสดุคงเหลือได้ที่ไหน</summary><p>เมนู <b>พัสดุคงเหลือ</b> แสดงยอดในคลังล่าสุด อัปเดตให้อัตโนมัติ</p></details>
        <details><summary>เปิดเว็บจากลิงก์ใน LINE แล้วบันทึกไฟล์ไม่ได้</summary><p>แตะ <span class="kbd">⋯</span> มุมบน → <b>เปิดใน Safari</b> (iPhone) หรือ <b>เปิดใน Chrome</b> (Android) แล้วเปิดตั๋วจากเมนู <b>เช็คตั๋ว</b></p></details>
      </div>
      <aside class="card hp-contact">
        <img src="img/bell.webp" alt="" width="72" height="72" loading="lazy">
        <h2>ติดต่องานพัสดุ</h2>
        <p>ของหมด ไม่แน่ใจ หรือมีปัญหาการเบิก สอบถามได้เลย</p>
        ${contactButtons()}
      </aside>
    </section>`);
  const drawDev = () => {
    const g = SAVE_GUIDE[dev];
    $$('#help-dev button').forEach((b) => { b.classList.toggle('active', b.dataset.dev === dev); b.setAttribute('aria-selected', String(b.dataset.dev === dev)); });
    $('#help-dev-body').innerHTML = `
      <ol class="hp-rail sm">${SAVE_DEMO[dev].map((x, i) => `<li class="hp-card">
        <figure class="hp-shot">${tourImg(x.img, x.t)}</figure>
        <div class="hp-card-tx">
          <div class="hp-card-top"><span class="hp-n">${i + 1}</span><small class="${x.s === 'พิมพ์' ? 'print' : ''}">${x.s}</small></div>
          <h3>${esc(x.t)}</h3><p>${esc(x.d)}</p>
        </div>
      </li>`).join('')}</ol>
      ${g.tips.length ? `<div class="help-tips"><b>เคล็ดลับ</b><ul>${g.tips.map((x) => `<li>${x}</li>`).join('')}</ul></div>` : ''}`;
  };
  $$('#help-dev button').forEach((b) => b.addEventListener('click', () => { dev = b.dataset.dev; drawDev(); }));
  drawDev();
  const go = (id) => {
    const el = document.getElementById(id);
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - $('#nav-bar').offsetHeight - 12, behavior: motionOK() ? 'smooth' : 'auto' });
  };
  // ลูกศรเลื่อนการ์ดขั้นตอน · ซ่อนปุ่มฝั่งที่สุดทางแล้ว
  const rail = $('#h-steps .hp-rail', page);
  const arrows = () => {
    const end = rail.scrollWidth - rail.clientWidth - 4;
    $('[data-rail="-1"]', page).disabled = rail.scrollLeft < 4;
    $('[data-rail="1"]', page).disabled = rail.scrollLeft > end;
  };
  rail.addEventListener('scroll', arrows, { passive: true });
  requestAnimationFrame(arrows);
  page.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (b) go(b.dataset.go);
    const r = e.target.closest('[data-rail]');
    if (r) {
      const card = $('.hp-card', rail);
      rail.scrollBy({ left: Number(r.dataset.rail) * (card.offsetWidth + 16), behavior: motionOK() ? 'smooth' : 'auto' });
    }
  });
  $('[data-tour]', page).addEventListener('click', showTour);
  $('[data-save-demo]', page).addEventListener('click', () => showSaveGuide());
  if (want === 'save') requestAnimationFrame(() => go('h-save'));
  scrollHint();
}

// ปุ่มลูกศรลอยด้านล่างจอ บอกว่าเลื่อนลงอ่านต่อได้ · เลื่อนแล้วย่อเหลือแค่ลูกศร · ถึงท้ายหน้าแล้วหายไป
// แตะ = เลื่อนลงทีละประมาณ 3/4 จอ · อยู่นอก #page (กันตำแหน่งเพี้ยนระหว่างแอนิเมชันเปลี่ยนหน้า) ลบทิ้งใน render()
function scrollHint() {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'scroll-hint';
  b.setAttribute('aria-label', 'เลื่อนลงอ่านต่อ');
  b.innerHTML = '<span class="scroll-hint-txt">เลื่อนลงอ่านต่อ</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.7 8.3 5.3 9.7 12 16.4l6.7-6.7-1.4-1.4-5.3 5.3-5.3-5.3Z"/></svg>';
  document.body.append(b);
  const update = () => {
    if (!b.isConnected) { removeEventListener('scroll', update); removeEventListener('resize', update); return; }
    const left = document.documentElement.scrollHeight - (scrollY + innerHeight);
    b.classList.toggle('gone', left < 140);
    b.classList.toggle('mini', scrollY > 160);
  };
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  b.addEventListener('click', () => scrollBy({ top: Math.round(innerHeight * 0.75), behavior: motionOK() ? 'smooth' : 'auto' }));
  update();
}

// ===================== วิธีใช้งาน (ป๊อปอัปสอนใช้งาน) =====================
// แสดงเองทุกครั้งที่เปิดเว็บ (ปิดได้ทันทีด้วยปุ่ม ปิด) เปิดดูอีกได้ที่ปุ่ม ? มุมขวาบน ภาพประกอบอยู่ใน docs/tour/
const TOUR = [
  { img: 'g-home', s: 'ยินดีต้อนรับ', t: 'ยินดีต้อนรับสู่ระบบเบิกพัสดุ', d: 'เลือกพัสดุ กรอกชื่อและแผนก แล้วรับ e-Ticket พร้อม QR ได้ทันที กด ถัดไป เพื่อดูวิธีใช้ทีละขั้น' },
  ...GUIDE,
  ...AFTER,
];
// ป๊อปอัปสไลด์ภาพทีละขั้น ใช้ทั้ง "วิธีใช้งาน" และ "วิธีบันทึกใบเบิก"
// steps() คืนรายการขั้น { img, t, d, s?, note?, link? } · head = HTML เพิ่มเหนือภาพ · onClose เรียกทุกครั้งที่ปิด
// onFinish = กดปุ่มสุดท้าย (เรียกทันทีในจังหวะที่แตะ ใช้เปิดหน้าต่างบันทึกไฟล์ได้) แทน onClose
function slideDialog({ cls = '', label, steps, head = '', tag = '', finish = 'เริ่มใช้งาน', onClose, onFinish }) {
  if ($('dialog.tour')) return null;
  let i = 0;
  let list = steps();
  const d = document.createElement('dialog');
  d.className = `tour ${cls}`.trim();
  d.setAttribute('aria-label', label);
  d.innerHTML = `
    <button type="button" class="tour-x" aria-label="ปิด${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6 6.4 5Z"/></svg>ปิด</button>
    ${head}
    <div class="tour-main">
      <div class="tour-shot">
        <div class="tour-aura" aria-hidden="true"><i></i><i></i><i></i></div>
        <div class="tour-phone"><img alt="" width="393" height="460"></div>
        ${tag ? `<span class="tour-tag">${tag}</span>` : ''}
      </div>
      <div class="tour-side">
        <div class="tour-dots" aria-hidden="true"></div>
        <div class="tour-body" aria-live="polite">
          <p class="tour-step"></p>
          <h3 class="tour-title"></h3>
          <p class="tour-text"></p>
          <p class="tour-note"></p>
          <a class="tour-link" href="#/help"></a>
        </div>
        <div class="tour-actions">
          <button type="button" class="btn lg" id="tour-back"></button>
          <button type="button" class="btn primary lg" id="tour-next"></button>
        </div>
      </div>
    </div>`;
  document.body.append(d);
  const img = $('img', d);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    const done = () => { d.close(); d.remove(); onClose?.(); };
    if (!motionOK()) return done();
    d.classList.add('closing');
    setTimeout(done, 220);
  };
  const draw = (dir = 0) => {
    const s = list[i];
    img.src = `tour/${s.img}.jpg`;
    img.alt = s.t;
    $('.tour-step', d).innerHTML = `<b>${i + 1}</b><span>/ ${list.length}</span>${s.s ? `<em>${esc(s.s)}</em>` : ''}`;
    d.classList.toggle('is-warn', !!s.warn);
    $('.tour-title', d).textContent = s.t;
    $('.tour-text', d).textContent = s.d;
    $('.tour-note', d).textContent = s.note || '';
    $('.tour-note', d).hidden = !s.note;
    const tl = $('.tour-link', d);
    tl.hidden = !s.link;
    if (s.link) { tl.href = s.link[0]; tl.textContent = s.link[1] + ' →'; }
    const dots = $('.tour-dots', d);
    if (dots.children.length !== list.length) dots.innerHTML = list.map(() => '<i></i>').join('');
    [...dots.children].forEach((dot, k) => { dot.classList.toggle('on', k === i); dot.classList.toggle('done', k < i); });
    $('#tour-back', d).textContent = i ? 'ย้อนกลับ' : 'ข้าม';
    $('#tour-next', d).textContent = i === list.length - 1 ? finish : 'ถัดไป';
    if (list[i + 1]) new Image().src = `tour/${list[i + 1].img}.jpg`; // โหลดภาพถัดไปรอไว้
    if (dir && motionOK()) {
      $('.tour-phone', d).animate(
        [{ opacity: 0, transform: `translateX(${dir * 40}px) rotate(${dir * 3}deg) scale(.96)` }, { opacity: 1, transform: 'none' }],
        { duration: 420, easing: 'cubic-bezier(.2,1.1,.3,1)' });
      $('.tour-body', d).animate(
        [{ opacity: 0, transform: `translateX(${dir * 18}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 300, delay: 40, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
    }
  };
  const go = (n) => {
    if (n >= list.length && onFinish) { onClose = null; close(); onFinish(); return; }
    if (n < 0 || n >= list.length) return close();
    const dir = n > i ? 1 : -1;
    i = n;
    draw(dir);
  };
  $('#tour-next', d).addEventListener('click', () => go(i + 1));
  $('#tour-back', d).addEventListener('click', () => (i ? go(i - 1) : close()));
  $('.tour-x', d).addEventListener('click', close);
  $('.tour-link', d).addEventListener('click', (e) => {
    e.preventDefault();
    const h = e.currentTarget.getAttribute('href');
    close();
    setTimeout(() => { if (h === '#save-demo') showSaveGuide(); else location.hash = h; }, 240);
  });
  d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  d.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') go(i + 1);
    if (e.key === 'ArrowLeft' && i) go(i - 1);
  });
  // ปัดซ้าย/ขวาบนมือถือ
  let sx = null;
  d.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  d.addEventListener('touchend', (e) => {
    if (sx === null) return;
    const dx = e.changedTouches[0].clientX - sx;
    sx = null;
    if (Math.abs(dx) > 50) { if (dx < 0) go(i + 1); else if (i) go(i - 1); }
  });
  draw();
  d.showModal();
  $('#tour-next', d).focus();
  return { d, reset: () => { list = steps(); i = 0; draw(1); } };
}
function showTour() {
  slideDialog({ cls: 'tour-guide', label: 'วิธีใช้งาน', steps: () => TOUR });
}

// ===================== ภาพสาธิตวิธีบันทึกใบเบิก =====================
// ภาพจำลองหน้าจอ iPhone / Android / คอมพิวเตอร์ อยู่ใน docs/tour/save/ · เปิดเมื่อกด "ใช่" ตอนถามก่อนบันทึก PDF
const LINE_NOTE = 'เปิดจากลิงก์ใน LINE? แตะ ⋯ มุมบน → เปิดใน Safari / Chrome ก่อน';
const SAVE_DEMO = {
  ios: [
    { img: 'save/ios-1-ticket', s: 'บันทึกไฟล์', t: 'แตะปุ่ม "บันทึก PDF"', d: 'หลังเบิกเสร็จ รอจนปุ่มเป็นสีฟ้า (1–3 วินาที) แล้วแตะ บันทึก PDF', note: LINE_NOTE },
    { img: 'save/ios-2-share', s: 'บันทึกไฟล์', t: 'แตะ "บันทึกไปยังไฟล์"', d: 'หน้าต่างแชร์จะเลื่อนขึ้นมาจากด้านล่าง เลื่อนลงแล้วแตะ บันทึกไปยังไฟล์ (Save to Files)' },
    { img: 'save/ios-3-save', s: 'บันทึกไฟล์', t: 'เลือกโฟลเดอร์ แล้วแตะ "บันทึก"', d: 'เลือก บน iPhone ของฉัน → Downloads แล้วแตะ บันทึก มุมขวาบน' },
    { img: 'save/ios-4-filesapp', s: 'บันทึกไฟล์', t: 'เปิดดูไฟล์ได้ที่แอป "ไฟล์"', d: 'ไฟล์อยู่ในโฟลเดอร์ Downloads ชื่อตามเลขที่ใบเบิก เช่น WD69-001.pdf' },
    { img: 'save/ios-5-print', s: 'พิมพ์', t: 'ต้องการพิมพ์: แตะ "พิมพ์"', d: 'แตะ บันทึก PDF อีกครั้ง แล้วในหน้าต่างแชร์แตะ พิมพ์' },
    { img: 'save/ios-6-printopts', s: 'พิมพ์', t: 'เลือกเครื่องพิมพ์ แล้วแตะ "พิมพ์"', d: 'เลือกเครื่องพิมพ์ของหน่วยงาน (Wi-Fi เดียวกัน) ตั้ง 2 สำเนา แล้วแตะ พิมพ์ มุมขวาบน' },
  ],
  android: [
    { img: 'save/and-1-ticket', s: 'บันทึกไฟล์', t: 'แตะปุ่ม "ดาวน์โหลด PDF"', d: 'หลังเบิกเสร็จ รอจนปุ่มเป็นสีฟ้า (1–3 วินาที) แล้วแตะ ดาวน์โหลด PDF', note: LINE_NOTE },
    { img: 'save/and-2-download', s: 'บันทึกไฟล์', t: 'ดาวน์โหลดเสร็จ แตะ "เปิด"', d: 'แถบด้านล่างจอบอกว่าดาวน์โหลดแล้ว แตะ เปิด เพื่อดูใบเบิก' },
    { img: 'save/and-3-files', s: 'บันทึกไฟล์', t: 'ไฟล์อยู่ในโฟลเดอร์ "ดาวน์โหลด"', d: 'เปิดแอป Files / ไฟล์ของฉัน → ดาวน์โหลด ชื่อไฟล์คือเลขที่ใบเบิก เช่น WD69-001.pdf' },
    { img: 'save/and-4-menu', s: 'พิมพ์', t: 'ต้องการพิมพ์: แตะ ⋮ → "พิมพ์"', d: 'เปิดไฟล์ใบเบิก แตะ ⋮ มุมขวาบน แล้วแตะ พิมพ์' },
    { img: 'save/and-5-print', s: 'พิมพ์', t: 'เลือกเครื่องพิมพ์ แล้วแตะปุ่มพิมพ์', d: 'แตะแถบด้านบนเลือกเครื่องพิมพ์ของหน่วยงาน ตั้ง 2 สำเนา แล้วแตะปุ่มเครื่องพิมพ์สีน้ำเงิน' },
  ],
  pc: [
    { img: 'save/pc-1-ticket', s: 'บันทึกไฟล์', t: 'คลิกปุ่ม "ดาวน์โหลด PDF"', d: 'หลังเบิกเสร็จ รอจนปุ่มเป็นสีฟ้า (1–3 วินาที) แล้วคลิก ดาวน์โหลด PDF' },
    { img: 'save/pc-2-savedialog', s: 'บันทึกไฟล์', t: 'เลือกโฟลเดอร์ แล้วกด "บันทึก"', d: 'Chrome / Edge เปิดหน้าต่างบันทึก เลือกโฟลเดอร์ เช่น Downloads แล้วกด บันทึก (เบราว์เซอร์อื่นบันทึกลง Downloads ให้เอง)' },
    { img: 'save/pc-3-downloads', s: 'บันทึกไฟล์', t: 'เปิดไฟล์ใบเบิก', d: 'คลิกไอคอนดาวน์โหลดมุมขวาบนของเบราว์เซอร์ หรือเปิดโฟลเดอร์ Downloads แล้วดับเบิลคลิก WD69-001.pdf' },
    { img: 'save/pc-4-open', s: 'พิมพ์', t: 'ต้องการพิมพ์: กด Ctrl + P', d: 'เมื่อเปิดไฟล์แล้ว กด Ctrl + P (Mac: ⌘ + P) หรือคลิกไอคอนเครื่องพิมพ์มุมขวาบน' },
    { img: 'save/pc-5-print', s: 'พิมพ์', t: 'เลือกเครื่องพิมพ์ แล้วกด "พิมพ์"', d: 'เลือกเครื่องพิมพ์ของหน่วยงาน กระดาษ A4 จำนวน 2 ชุด แล้วกด พิมพ์' },
  ],
};
// onFinish = ปุ่มสุดท้าย "เข้าใจแล้ว บันทึกไฟล์เลย" บันทึกไฟล์ให้ทันที · point = ปิดแล้วชี้ไปที่ปุ่มบันทึก PDF
function showSaveGuide({ onFinish = null, point = false } = {}) {
  let dev = DEVICE;
  const ui = slideDialog({
    cls: 'save-guide',
    label: 'วิธีบันทึกใบเบิก',
    tag: 'ภาพจำลอง',
    finish: onFinish ? 'เข้าใจแล้ว บันทึกเลย' : 'เข้าใจแล้ว',
    onFinish,
    steps: () => SAVE_DEMO[dev],
    head: `
      <div class="save-head" role="alert">
        <span class="save-bell" aria-hidden="true">${ICON.bell}</span>
        <div><b>สำคัญ! บันทึกใบเบิกก่อนปิดหน้านี้</b><span>ดูภาพสาธิตทีละขั้น ใช้เวลาไม่ถึง 1 นาที</span></div>
      </div>
      <div class="save-bar">
        <div class="segmented save-dev" role="tablist" aria-label="อุปกรณ์">
          <button type="button" role="tab" data-dev="ios">iPhone</button>
          <button type="button" role="tab" data-dev="android">Android</button>
          <button type="button" role="tab" data-dev="pc">คอม</button>
        </div>
      </div>`,
    onClose: point ? pointToSave : null,
  });
  if (!ui) return;
  $('.save-bar', ui.d).append($('.tour-x', ui.d)); // ปุ่มปิดอยู่แถวเดียวกับแถบเลือกอุปกรณ์ หัวข้อสีแดงจะได้ไม่ถูกบัง
  const mark = () => $$('.save-dev button', ui.d).forEach((b) => {
    b.classList.toggle('active', b.dataset.dev === dev);
    b.setAttribute('aria-selected', String(b.dataset.dev === dev));
  });
  $$('.save-dev button', ui.d).forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.dev === dev) return;
    dev = b.dataset.dev;
    mark();
    ui.reset();
  }));
  mark();
}
// กระพริบปุ่มบันทึก PDF ในหน้าเบิกสำเร็จ
function pointToSave() {
  const b = $('#pdf-save');
  if (!b || !modalOpen()) return;
  b.classList.remove('attn');
  void b.offsetWidth;
  b.classList.add('attn');
  b.scrollIntoView({ block: 'nearest' });
}
// เสียงเตือนสั้น ๆ (ติ๊ง-ต่อง) — iPhone อนุญาตให้เล่นเสียงได้ต่อเมื่อเปิดระหว่างการแตะ จึงเตรียมไว้ตอนกดยืนยันการเบิก
let audioCtx = null;
function primeSound() {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch { audioCtx = null; }
}
function alertSignal() {
  buzz([90, 60, 90]);
  if (!audioCtx || audioCtx.state !== 'running') return;
  try {
    const t = audioCtx.currentTime;
    [[880, 0], [660, 0.2]].forEach(([f, at]) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(0.2, t + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.45);
      o.connect(g).connect(audioCtx.destination);
      o.start(t + at);
      o.stop(t + at + 0.5);
    });
  } catch { /* ไม่มีเสียงก็ไม่เป็นไร */ }
}
$('#btn-help').addEventListener('click', showTour);
// เปิดเองทุกครั้งที่เข้าเว็บ (ไม่แสดงซ้อนหน้าต่างอื่น · ข้ามเมื่อเป็นการทดสอบอัตโนมัติ)
function autoTour() {
  // เครื่องที่เคาน์เตอร์ (#/scan) เปิดมายังไม่ได้เข้าระบบ: ถามรหัสเลย ไม่ใช่ป๊อปอัปสอนใช้งาน
  if (/^#\/?(scan|print)\b/.test(location.hash)) { if (!isAdmin() && !modalOpen() && !station.restoring) $('#btn-admin').click(); return; }
  if (navigator.webdriver || justUpdated || currentRoute() === 'board') return;
  if (modalOpen() || $('.hud')) { setTimeout(autoTour, 1500); return; }
  showTour();
  buzzWhenTouched($('dialog.tour'));
}
// สั่นเบา ๆ เตือนว่ามีป๊อปอัป · Android ใช้ Vibration API · iPhone (iOS 18+) ไม่มี API นี้
// จึงใช้สวิตช์ของ Safari ที่ทำให้เครื่องสั่นสั้น ๆ เมื่อถูกแตะ · ทั้งสองแบบต้องเกิดระหว่างที่ผู้ใช้แตะจอ
const BUZZ = [70, 60, 70];
function buzz(pattern = BUZZ) {
  if (!motionOK()) return;
  if (navigator.vibrate) { navigator.vibrate(pattern); return; }
  if (!PdfDoc.isIOS) return;
  const l = document.createElement('label');
  l.setAttribute('aria-hidden', 'true');
  l.style.display = 'none';
  l.innerHTML = '<input type="checkbox" switch>';
  document.head.append(l);
  l.click();
  l.remove();
}
// เบราว์เซอร์ยอมให้เว็บสั่นได้หลังผู้ใช้แตะหน้าเว็บแล้วเท่านั้น: ถ้าแตะแล้วสั่นทันที ไม่งั้นสั่นตอนแตะครั้งแรก (ยกเว้นแตะปุ่มปิด)
function buzzWhenTouched(d) {
  if (!d) return;
  if (navigator.vibrate && navigator.userActivation?.hasBeenActive) { buzz(); return; }
  const once = (e) => {
    document.removeEventListener('click', once, true);
    if (d.isConnected && !e.target.closest('.tour-x')) buzz();
  };
  document.addEventListener('click', once, true);
}

// ===================== สแกนตั๋วรับของ (เครื่องที่เคาน์เตอร์ เปิดเว็บแคม ผู้เบิกยื่นโทรศัพท์ให้สแกน QR) =====================
// อ่าน QR ในเครื่องนี้เท่านั้น ไม่ส่งภาพออกไปไหน: ใช้ BarcodeDetector ของเบราว์เซอร์ถ้ามี ไม่มีก็ใช้ vendor/jsqr.js (Apache-2.0)
const scan = { src: 'gun', stream: null, timer: 0, det: null, lib: null, canvas: null, paused: false, last: '', lastAt: 0, wake: null, resume: 0, recent: [], gen: 0 };
const SCAN_ICON = {
  cam: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.4 4h5.2l1.6 2H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3.8l1.6-2ZM12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z"/></svg>',
  qr: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h8v8H3V3Zm2 2v4h4V5H5Zm8-2h8v8h-8V3Zm2 2v4h4V5h-4ZM3 13h8v8H3v-8Zm2 2v4h4v-4H5Zm1-9h2v2H6V6Zm10 0h2v2h-2V6ZM6 16h2v2H6v-2Zm7-3h2v2h-2v-2Zm2 2h2v2h-2v-2Zm2-2h4v2h-2v2h-2v-4Zm-4 4h2v4h-2v-4Zm4 2h4v2h-4v-2Z"/></svg>',
  flip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 2h2v20h-2V2ZM4 7l5-3v16l-5-3V7Zm16 0v10l-5 3V4l5 3Zm-2 1.1-1-.6v9l1-.6V8.1Z"/></svg>',
  full: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v2H6v4H4V4Zm10 0h6v6h-2V6h-4V4ZM4 14h2v4h4v2H4v-6Zm14 0h2v6h-6v-2h4v-4Z"/></svg>',
  ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 16.2-4.2-4.2-1.4 1.4 5.6 5.6 11-11-1.4-1.4z"/></svg>',
  warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 1 21h22L12 2Zm1 15h-2v2h2v-2Zm0-7h-2v6h2v-6Z"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6 6.4 5Z"/></svg>',
};
// เลขที่ใบเบิกจากข้อความใน QR: ลิงก์ตั๋ว (#/tickets?doc=WD69-001) หรือเลขที่ล้วน ๆ
function ticketDoc(text) {
  const s = String(text || '').trim();
  const m = s.match(/[?&]doc=([^&#\s]+)/);
  if (m) { try { return decodeURIComponent(m[1]).trim().toUpperCase(); } catch { return null; } }
  return /^[A-Z]{1,5}\d{2,4}-\d{1,6}$/i.test(s) ? s.toUpperCase() : null;
}
const findTicket = (doc) => requestsView().find((r) => String(r.request_no).toUpperCase() === doc);
// สแกนแล้วพิมพ์ใบเบิกทันที (คอมที่ต่อปริ้นเตอร์ · เปิดด้วยทางลัด --kiosk-printing จึงไม่มีหน้าต่างให้กด)
const SCAN_PRINT_KEY = 'scan-print';
const scanPrintOn = () => canPrintDirect && lsGet(SCAN_PRINT_KEY) !== '0';
const scanPrinted = {};
// เปิดจากทางลัด --kiosk-printing (URL ลงท้าย ?station=1) = Chrome โปรไฟล์ของเครื่องพิมพ์ จำไว้ในโปรไฟล์นั้น
// เว็บรู้ไม่ได้ว่า Chrome เปิดด้วย --kiosk-printing หรือไม่ จึงใช้เครื่องหมายนี้แทน เพื่อเตือนเมื่อเปิดจาก Chrome ปกติ
const SCAN_KIOSK_KEY = 'scan-kiosk';
function scanKiosk() {
  if (/[?&]station=1\b/.test(location.hash)) lsSet(SCAN_KIOSK_KEY, '1');
  return lsGet(SCAN_KIOSK_KEY) === '1';
}
function scanPrintNote(kind, html) {
  const el = $('#sc-print');
  if (!el) return;
  el.hidden = false;
  el.className = `sc-print ${kind}`;
  el.innerHTML = html;
}
async function scanPrint(r, { again = false } = {}) {
  if (!again && scanPrinted[r.id] && Date.now() - scanPrinted[r.id] < 60e3) {
    scanPrintNote('dup', 'ใบนี้เพิ่งพิมพ์ไปเมื่อสักครู่ ไม่พิมพ์ซ้ำ');
    return;
  }
  scanPrinted[r.id] = Date.now();
  scanPrintNote('busy', '<span class="spinner"></span> กำลังพิมพ์ใบเบิก…');
  if (!again) store.act('markArrived', { id: r.id }, { quiet: true }).then(drawRecent).catch(() => {});
  try {
    const out = await printSlip(r);
    if (out && out.state !== 'ok') scanPrintNote('bad', `${SCAN_ICON.warn} ส่งไปที่ ${esc(out.printer)} แล้ว แต่ปริ้นเตอร์${PRINTER_STATE[out.state] ? ': ' + esc(PRINTER_STATE[out.state]) : 'ยังไม่พร้อม'}`);
    else scanPrintNote('ok', `${SCAN_ICON.ok} ${out ? `พิมพ์ที่ ${esc(out.printer)} แล้ว` : 'ส่งใบเบิกเข้าเครื่องพิมพ์แล้ว'}`);
    return !out || out.state === 'ok';
  } catch (e) {
    delete scanPrinted[r.id];
    scanPrintNote('bad', `${SCAN_ICON.warn} พิมพ์ไม่สำเร็จ: ${esc(e.message)}`);
    scanBeep(false);
  }
}

function leaveScan() {
  scan.gen++;
  clearTimeout(scan.timer);
  clearTimeout(scan.resume);
  scan.stream?.getTracks().forEach((t) => t.stop());
  scan.stream = null;
  scan.wake?.release?.().catch(() => {});
  scan.wake = null;
  document.body.classList.remove('scan-mode');
}

const SCAN_GIVE_KEY = 'scan-give'; // บันทึก "จ่ายของแล้ว" ให้เองเมื่อพิมพ์เสร็จ (ตั้งต้นปิด)
function renderScan(page) {
  leaveScan();
  document.body.classList.add('scan-mode');
  const mirror = lsGet('scan-mirror') !== '0';
  page.insertAdjacentHTML('beforeend', `
    <section class="sc gun">
      <div class="sc-main">
        <div class="sc-cam${mirror ? ' mirror' : ''}" id="sc-cam">
          <video id="sc-video" playsinline muted autoplay></video>
          <div class="sc-frame" aria-hidden="true"><i></i><i></i><i></i><i></i><span class="sc-laser"></span></div>
          <p class="sc-hint" id="sc-hint">${SCAN_ICON.qr}ยื่น QR บนตั๋วให้กล้อง ห่างประมาณ 1 คืบ</p>
          <div class="sc-off" id="sc-off">
            <span class="sc-off-ic">${SCAN_ICON.qr}</span>
            <b id="sc-off-t">พร้อมรับเครื่องสแกน</b>
            <p id="sc-off-p"></p>
            <button type="button" class="btn primary lg" id="sc-start" hidden>${SCAN_ICON.cam} เปิดกล้อง</button>
          </div>
          <div class="sc-tools">
            <select id="sc-dev" aria-label="เลือกกล้อง" hidden></select>
            <button type="button" class="sc-tool" id="sc-flip" aria-pressed="${mirror}" title="กลับภาพซ้าย-ขวา">${SCAN_ICON.flip}<span>กลับภาพ</span></button>
          </div>
          <button type="button" class="sc-tool sc-swap" id="sc-swap"></button>
        </div>
        <section class="card st" id="st" aria-label="สถานะเครื่อง">
          <div class="st-row">
            <span class="st-ic">${SCAN_ICON.qr}</span>
            <div class="st-txt"><div class="st-top"><b>เครื่องสแกน</b><span id="st-gun" role="status"></span></div><small id="st-gun-sub"></small>
              <select id="st-gun-sel" aria-label="เลือกเครื่องสแกน" hidden></select></div>
          </div>
          <div class="st-row">
            <span class="st-ic">${ICON.doc}</span>
            <div class="st-txt"><div class="st-top"><b>ปริ้นเตอร์</b><span id="st-prn" role="status"></span></div><small id="st-prn-sub"></small>
              <div class="st-pick"><select id="st-prn-sel" aria-label="เลือกปริ้นเตอร์" hidden></select><button type="button" class="btn" id="st-test" hidden>พิมพ์ทดสอบ</button></div></div>
          </div>
          <div class="st-app" id="st-app" hidden>
            <b id="st-app-t"></b><p id="st-app-p"></p>
            <details><summary>วิธีติดตั้ง (ทำครั้งเดียว)</summary><ol>
              <li>กด <b>ดาวน์โหลดโปรแกรม</b> แล้วคลิกขวาที่ไฟล์ zip เลือก <b>แยกทั้งหมด</b></li>
              <li>ในโฟลเดอร์ที่ได้ ดับเบิลคลิก <b>install-station.cmd</b> · ถ้าขึ้นจอฟ้า กด More info แล้ว Run anyway</li>
              <li>Windows ถามสิทธิ์ผู้ดูแล กด <b>ใช่</b> · ขึ้นว่า Installed. แล้วโปรแกรมจะเปิดให้เอง</li></ol></details>
            <a class="btn primary" href="${STATION_ZIP}" download>ดาวน์โหลดโปรแกรม</a>
          </div>
        </section>
      </div>
      <aside class="sc-side">
        <div class="sc-head">
          <div><h1>สแกนตั๋ว</h1>
          <p>${scanPrintOn() ? 'ยิง QR บนตั๋ว ใบเบิกพิมพ์ออกเอง แล้วยิงใบถัดไปได้เลย' : 'ยิง QR บนตั๋ว ระบบเปิดใบเบิกให้ทันที'}</p></div>
          <button type="button" class="btn sc-exit" id="sc-exit" hidden>${SCAN_ICON.x} ออกจากโปรแกรม</button>
        </div>
        <div class="sc-result" id="sc-result" aria-live="polite"></div>
        <form class="sc-manual" id="sc-manual" autocomplete="off">
          <label for="sc-doc">ไม่มี QR? พิมพ์เลขที่ใบเบิก</label>
          <div><input id="sc-doc" name="doc" placeholder="เช่น WD69-001" inputmode="text" autocapitalize="characters" spellcheck="false">
          <button type="submit" class="btn">เปิด</button></div>
        </form>
        <div class="sc-recent" id="sc-recent"></div>
        <details class="sc-gunhelp">
          <summary>ตั้งค่าการทำงานอัตโนมัติ</summary>
          <div class="sc-opts">
            ${canPrintDirect ? `<label class="check wrap"><input type="checkbox" id="sc-print-on"${scanPrintOn() ? ' checked' : ''}> พิมพ์ใบเบิกทันทีที่สแกน</label>
            <label class="check wrap"><input type="checkbox" id="sc-auto"${lsGet(PRINT_AUTO_KEY) === '1' ? ' checked' : ''}> พิมพ์ใบเบิกใหม่ทุกใบที่ส่งเข้ามา โดยไม่ต้องรอสแกน</label>` : ''}
            <label class="check wrap"><input type="checkbox" id="sc-autogive"${lsGet(SCAN_GIVE_KEY) === '1' ? ' checked' : ''}> บันทึก "จ่ายของแล้ว" ให้เองเมื่อพิมพ์เสร็จ (เปิดเฉพาะเมื่อจ่ายของพร้อมกับที่สแกน)</label>
            <label class="check wrap" id="st-front-row" hidden><input type="checkbox" id="st-front"> ดึงหน้านี้กลับมาด้านหน้าเอง เมื่อปริ้นเตอร์เปิดหน้าต่างแทรกตอนพิมพ์ หรือไม่มีใครใช้คอม 1 นาที</label>
          </div>
        </details>
        <details class="sc-gunhelp">
          <summary>เครื่องสแกนยิงแล้วไม่มีอะไรขึ้น?</summary>
          <ol>
            <li>ดูช่อง <b>เครื่องสแกน</b> ด้านซ้ายว่าเชื่อมต่ออยู่ แล้วคลิกที่หน้านี้ 1 ครั้ง</li>
            <li>เปิด Notepad แล้วยิง QR บนตั๋ว ถ้าไม่มีตัวหนังสือขึ้น แปลว่าเครื่องสแกนไม่ได้อยู่โหมดคีย์บอร์ด ให้สแกนบาร์โค้ด <b>USB Keyboard / HID</b> ในคู่มือของเครื่อง</li>
            <li>ถ้าอ่าน QR บนจอมือถือไม่ติด เพิ่มความสว่างจอ และถือห่างประมาณ 10–15 ซม.</li>
          </ol>
          <p class="sc-raw">ข้อความล่าสุดที่เครื่องสแกนส่งมา: <code id="sc-raw">ยังไม่มี</code></p>
        </details>
      </aside>
    </section>`);
  scanIdle();
  drawRecent();
  $('#sc-start').addEventListener('click', () => { primeSound(); startCam(); });
  $('#sc-swap').addEventListener('click', (e) => { e.currentTarget.blur(); primeSound(); setScanSrc(scan.src === 'gun' ? 'cam' : 'gun'); });
  $('#sc-flip').addEventListener('click', (e) => {
    const on = $('#sc-cam').classList.toggle('mirror');
    e.currentTarget.setAttribute('aria-pressed', String(on));
    lsSet('scan-mirror', on ? '1' : '0');
  });
  $('#sc-dev').addEventListener('change', (e) => { lsSet('scan-cam', e.target.value); startCam(); });
  $('#sc-print-on')?.addEventListener('change', (e) => { lsSet(SCAN_PRINT_KEY, e.target.checked ? '1' : '0'); scanIdle(); drawStation(); });
  $('#sc-auto')?.addEventListener('change', (e) => { lsSet(PRINT_AUTO_KEY, e.target.checked ? '1' : ''); if (e.target.checked) stationTick(); });
  $('#sc-autogive').addEventListener('change', (e) => lsSet(SCAN_GIVE_KEY, e.target.checked ? '1' : ''));
  // โฟกัสออกจากช่องเลือกทันที ไม่ให้การยิงครั้งถัดไปไปเปลี่ยนตัวเลือก
  $('#st-prn-sel').addEventListener('change', safe(async (e) => { e.target.blur(); await stationConfig({ printer: e.target.value }); }));
  $('#st-gun-sel').addEventListener('change', safe(async (e) => { e.target.blur(); await stationConfig({ scanner: e.target.value }); }));
  $('#st-front').addEventListener('change', safe(async (e) => { await stationConfig({ front: e.target.checked ? '1' : '0' }); }));
  $('#st-test').addEventListener('click', safe(async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const out = await stationTestPage();
      toast(out.state === 'ok' ? `ส่งหน้าทดสอบไปที่ ${out.printer} แล้ว` : `ส่งไปที่ ${out.printer} แล้ว แต่ปริ้นเตอร์${PRINTER_STATE[out.state] || 'ยังไม่พร้อม'}`, out.state !== 'ok');
    } finally { b.disabled = false; b.blur(); }
  }));
  $('#sc-exit').addEventListener('click', async () => {
    await stationCall('/exit', { post: true }).catch(() => {});
    window.close();
    setTimeout(() => toast('ปิดหน้าต่างเองไม่ได้ กด Alt + F4 เพื่อออก', true), 5000);
  });
  $('#sc-manual').addEventListener('submit', (e) => {
    e.preventDefault();
    primeSound();
    const v = $('#sc-doc').value.trim();
    if (!v) return;
    $('#sc-doc').value = '';
    $('#sc-doc').blur();
    onScan(ticketDoc(v) || v.toUpperCase(), true);
  });
  page.addEventListener('pointerdown', primeSound, { once: true });
  primeSound(); // คอมสถานีเปิดเสียงได้เลยโดยไม่ต้องคลิกก่อน (ทางลัดตั้งค่าไว้ให้)
  scanWake();
  setScanSrc('gun');
  if (scanKiosk() || lsGet(PRINT_AUTO_KEY) === '1') pageTimer = setInterval(stationTick, 60e3);
}
// อ่าน QR ด้วยเครื่องสแกนเสมอ · กล้อง ('cam') เป็นตัวสำรอง เปิดเมื่อกดปุ่มเท่านั้น และไม่จำไว้ · เปิดกล้องอยู่ก็ยังยิงเครื่องสแกนได้
function setScanSrc(src) {
  scan.src = src;
  const isGun = src === 'gun';
  $('.sc').classList.toggle('gun', isGun);
  $('#sc-swap').innerHTML = isGun ? `${SCAN_ICON.cam}เครื่องสแกนยิงไม่ติด? ใช้กล้องแทน` : `${SCAN_ICON.qr}กลับไปใช้เครื่องสแกน`;
  if ($('#sc-result').classList.contains('idle')) scanIdle();
  if (isGun) stopCam(); else startCam();
  drawStation();
}
function stopCam() {
  scan.gen++;
  clearTimeout(scan.timer);
  scan.stream?.getTracks().forEach((t) => t.stop());
  scan.stream = null;
}
// จอซ้ายตอนใช้เครื่องสแกน: พร้อมรับ · ไม่ได้เสียบเครื่องสแกน · หรือหน้าต่างนี้ไม่ได้อยู่ด้านหน้า (การยิงจะไปลงโปรแกรมอื่น)
function gunPanel() {
  const off = $('#sc-off');
  if (!off || !$('.sc.gun')) return;
  const { link, front, ready } = gunState();
  off.hidden = false;
  off.classList.toggle('lost', !ready);
  $('.sc-off-ic', off).innerHTML = ready ? SCAN_ICON.qr : SCAN_ICON.warn;
  $('#sc-off-t').textContent = ready ? 'พร้อมรับเครื่องสแกน' : front ? 'ไม่พบเครื่องสแกน' : 'คลิกที่หน้าจอนี้ก่อน';
  $('#sc-off-p').textContent = ready ? `ยิงไปที่ QR บนมือถือของผู้เบิก${scanPrintOn() ? ' ใบเบิกจะพิมพ์ออกทันที' : ''}`
    : front ? 'เสียบสาย USB หรือตัวรับสัญญาณของเครื่องสแกน เสียบแล้วหน้านี้จะพร้อมเอง' : 'หน้าต่างนี้ไม่ได้อยู่ด้านหน้า การสแกนจะไปลงโปรแกรมอื่นแทน';
  $('#sc-start').hidden = true;
}
function gunScan(text) {
  station.shotAt = Date.now();
  drawStation();
  const raw = $('#sc-raw');
  if (raw) raw.textContent = text.replace(/([?&]t=).+$/, '$1…'); // ไม่โชว์รหัสลับของตั๋วบนจอ
  const doc = ticketDoc(text);
  if (doc) onScan(doc);
  else scanBad('QR นี้ไม่ใช่ตั๋วเบิกพัสดุ', `เครื่องสแกนอ่านได้ "${text.slice(0, 60)}" ให้ผู้เบิกเปิดตั๋วในโทรศัพท์แล้วยิงใหม่`);
}
async function scanWake() {
  if (scan.wake || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try { scan.wake = await navigator.wakeLock.request('screen'); scan.wake.addEventListener('release', () => { scan.wake = null; }); } catch { /* ไม่เป็นไร */ }
}
document.addEventListener('visibilitychange', () => { if (currentRoute() === 'scan' && document.visibilityState === 'visible') scanWake(); });

async function startCam() {
  stopCam();
  const gen = scan.gen;
  const off = $('#sc-off');
  off?.classList.remove('lost');
  if (off) $('.sc-off-ic', off).innerHTML = SCAN_ICON.cam;
  const say = (t, p, btn) => {
    if (!off) return;
    off.hidden = false;
    $('#sc-off-t').textContent = t;
    $('#sc-off-p').innerHTML = p;
    $('#sc-start').hidden = !btn;
  };
  say('กำลังเปิดกล้อง…', 'ถ้าเบราว์เซอร์ถาม ให้กด <b>อนุญาต</b> ใช้กล้อง', false);
  if (!navigator.mediaDevices?.getUserMedia) {
    say('เปิดกล้องไม่ได้', window.isSecureContext ? 'เบราว์เซอร์นี้ไม่รองรับกล้อง ลองใช้ Chrome หรือ Edge' : 'ต้องเปิดเว็บผ่าน <b>https://</b> จึงจะใช้กล้องได้', false);
    return;
  }
  const want = lsGet('scan-cam');
  try {
    const video = { width: { ideal: 1280 }, height: { ideal: 720 } };
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ video: want ? { ...video, deviceId: { exact: want } } : video, audio: false }); } catch (e) {
      if (!want || e.name === 'NotAllowedError') throw e;
      lsSet('scan-cam', '');
      stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
    }
    if (gen !== scan.gen || currentRoute() !== 'scan') { stream.getTracks().forEach((t) => t.stop()); return; }
    scan.stream = stream;
    const v = $('#sc-video');
    v.srcObject = stream;
    await v.play().catch(() => {});
    off.hidden = true;
    listCams(stream);
    await initDecoder();
    if (gen === scan.gen) loopScan(gen);
  } catch (e) {
    if (gen !== scan.gen) return;
    const denied = e.name === 'NotAllowedError' || e.name === 'SecurityError';
    say(denied ? 'ยังไม่ได้อนุญาตให้ใช้กล้อง' : e.name === 'NotFoundError' ? 'ไม่พบกล้องที่เครื่องนี้' : 'เปิดกล้องไม่สำเร็จ',
      denied ? 'กดไอคอน 🔒 หรือ 📷 ที่แถบที่อยู่ด้านบน → อนุญาตกล้อง แล้วกด เปิดกล้อง' : e.name === 'NotFoundError' ? 'ต่อกล้องแล้วกด เปิดกล้อง หรือพิมพ์เลขที่ใบเบิกด้านขวา' : `${esc(e.message || e.name)} · ปิดโปรแกรมอื่นที่ใช้กล้องอยู่แล้วลองใหม่`, true);
  }
}
async function listCams(stream) {
  const sel = $('#sc-dev');
  if (!sel || !navigator.mediaDevices.enumerateDevices) return;
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  const cur = stream.getVideoTracks()[0]?.getSettings().deviceId;
  sel.hidden = cams.length < 2;
  sel.innerHTML = cams.map((c, i) => `<option value="${esc(c.deviceId)}"${c.deviceId === cur ? ' selected' : ''}>${esc(c.label || `กล้อง ${i + 1}`)}</option>`).join('');
}
async function initDecoder() {
  if (scan.det || scan.lib) return;
  try {
    if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) { scan.det = new BarcodeDetector({ formats: ['qr_code'] }); return; }
  } catch { /* ใช้ jsQR แทน */ }
  scan.lib = await new Promise((ok, no) => {
    if (window.jsQR) { ok(window.jsQR); return; }
    const sc = document.createElement('script');
    sc.src = 'vendor/jsqr.js';
    sc.onload = () => (window.jsQR ? ok(window.jsQR) : no(new Error('โหลดตัวอ่าน QR ไม่สำเร็จ')));
    sc.onerror = () => no(new Error('โหลดตัวอ่าน QR ไม่สำเร็จ'));
    document.head.append(sc);
  });
}
async function readFrame(v) {
  if (!v.videoWidth) return null;
  if (scan.det) {
    try { const r = await scan.det.detect(v); if (r[0]) return r[0].rawValue; } catch { /* เฟรมนี้อ่านไม่ได้ */ }
    if (!scan.lib) return null;
  }
  const w = Math.min(720, v.videoWidth), h = Math.round(v.videoHeight * (w / v.videoWidth));
  const c = scan.canvas || (scan.canvas = document.createElement('canvas'));
  if (c.width !== w) { c.width = w; c.height = h; }
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(v, 0, 0, w, h);
  const code = scan.lib(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'attemptBoth' });
  return code?.data || null;
}
function loopScan(gen) {
  const tick = async () => {
    if (gen !== scan.gen || currentRoute() !== 'scan') return;
    if (!scan.paused && !modalOpen() && document.visibilityState === 'visible') {
      const text = await readFrame($('#sc-video')).catch(() => null);
      if (gen !== scan.gen) return;
      if (text && !(text === scan.last && Date.now() - scan.lastAt < 4000)) {
        scan.last = text;
        scan.lastAt = Date.now();
        const doc = ticketDoc(text);
        if (doc) onScan(doc); else scanBad('QR นี้ไม่ใช่ตั๋วเบิกพัสดุ', 'ให้ผู้เบิกเปิดตั๋วในโทรศัพท์ (หน้าเบิกสำเร็จ หรือเมนู เช็คตั๋ว) แล้วสแกนใหม่');
      }
    }
    scan.timer = setTimeout(tick, scan.det ? 90 : 140);
  };
  tick();
}
function scanBeep(ok = true) {
  buzz(ok ? [40] : [90, 60, 90]);
  if (!audioCtx || audioCtx.state !== 'running') return;
  try {
    const t = audioCtx.currentTime;
    (ok ? [[1320, 0, 0.12]] : [[300, 0, 0.18], [240, 0.2, 0.22]]).forEach(([f, at, len]) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = ok ? 'sine' : 'square';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(ok ? 0.25 : 0.12, t + at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
      o.connect(g).connect(audioCtx.destination);
      o.start(t + at);
      o.stop(t + at + len + 0.05);
    });
  } catch { /* ไม่มีเสียงก็ไม่เป็นไร */ }
}
function scanFlash(tone) {
  const cam = $('#sc-cam');
  if (!cam) return;
  cam.dataset.flash = '';
  void cam.offsetWidth;
  cam.dataset.flash = tone;
}
// พักสแกนไว้จนกว่าจะกด "สแกนใบถัดไป" (หรือครบ ms)
function pauseScan(ms = 0) {
  scan.paused = true;
  $('#sc-cam')?.classList.add('paused');
  clearTimeout(scan.resume);
  if (ms) scan.resume = setTimeout(resumeScan, ms);
}
function resumeScan() {
  clearTimeout(scan.resume);
  scan.paused = false;
  scan.last = '';
  $('#sc-cam')?.classList.remove('paused');
  scanIdle();
}
function scanIdle() {
  const box = $('#sc-result');
  if (!box) return;
  box.className = 'sc-result idle';
  box.innerHTML = `
    <ol class="sc-steps">
      <li><span>1</span><div><b>ผู้เบิกเปิดตั๋วในโทรศัพท์</b><small>หน้าเบิกสำเร็จ · ภาพตั๋วในแกลเลอรี่ · หรือเมนู เช็คตั๋ว</small></div></li>
      <li><span>2</span><div><b>${scan.src !== 'cam' ? 'ยิงเครื่องสแกนที่ QR' : 'จ่อ QR ให้กล้อง'}</b><small>ได้ยินเสียงติ๊ด ใบเบิกจะขึ้นตรงนี้${scanPrintOn() ? ' และพิมพ์ออกทันที' : ''}</small></div></li>
      <li><span>3</span><div><b>จ่ายของ แล้วกดยืนยัน</b><small>ระบบบันทึกว่ารับของแล้ว ในหน้าประวัติเบิก</small></div></li>
    </ol>`;
}
function scanBad(title, sub) {
  scanBeep(false);
  scanFlash('bad');
  pauseScan(3500);
  const box = $('#sc-result');
  box.className = 'sc-result bad';
  box.innerHTML = `<div class="sc-badge">${SCAN_ICON.x}</div><h2>${esc(title)}</h2><p>${esc(sub)}</p>
    <button type="button" class="btn lg sc-next" id="sc-next">สแกนใบถัดไป</button>`;
  $('#sc-next').addEventListener('click', resumeScan);
}
async function onScan(doc, typed = false) {
  pauseScan();
  let r = findTicket(doc);
  if (!r && !DEMO) {
    const box = $('#sc-result');
    box.className = 'sc-result idle';
    box.innerHTML = `<div class="sc-load"><span class="hud-spin" aria-hidden="true"></span><b>กำลังค้นหา ${esc(doc)}…</b></div>`;
    try { await store.load(); applyPendingReceived(); rvCache.db = null; } catch { /* ใช้ข้อมูลเดิม */ }
    if (currentRoute() !== 'scan') return;
    r = findTicket(doc);
  }
  // ตั๋วของใบที่ถูกรวม = เปิดใบหลักที่รวมเข้าไป
  let from = '';
  if (!r) {
    try {
      const t = BorrowCore.findTicket(state.db, doc, { manual: true });
      from = t.merged_from_no;
      r = requestsView().find((x) => x.id === t.request.id);
    } catch { /* ไม่พบจริง ๆ */ }
  }
  if (!r) { scanBad(`ไม่พบใบเบิก ${doc}`, typed ? 'ตรวจเลขที่ใบเบิกอีกครั้ง (เช่น WD69-001)' : 'ใบเบิกนี้อาจถูกลบไปแล้ว หรือเป็นตั๋วของระบบอื่น'); return; }
  const done = !!r.received_at;
  scanBeep(!done);
  scanFlash(done ? 'warn' : 'ok');
  scan.recent = [{ id: r.id, no: r.request_no, name: r.borrower_name, at: Date.now() }, ...scan.recent.filter((x) => x.id !== r.id)].slice(0, 6);
  drawRecent();
  scanShow(r, from);
  if (!done && !typed) stationSpeak(`ใบเบิก ${r.request_no.replace('-', ' ')} มาถึงแล้ว`);
  if (!done && scanPrintOn()) {
    const fresh = !(scanPrinted[r.id] && Date.now() - scanPrinted[r.id] < 60e3);
    const printed = await scanPrint(r);
    if (printed && lsGet(SCAN_GIVE_KEY) === '1') {
      setReceived(r.id, true);
      if (scan.recent[0]?.id === r.id) { $('#sc-give')?.remove(); $('#sc-print')?.insertAdjacentHTML('beforeend', '<span>· บันทึกจ่ายของแล้ว</span>'); }
      drawRecent();
    }
    // พิมพ์แล้วสแกนใบถัดไปต่อได้เลย (ใบเบิกยังแสดงค้างไว้ · QR ใบเดิมที่ยังจ่ออยู่ไม่ถูกอ่านซ้ำ 30 วินาที)
    if (fresh && currentRoute() === 'scan' && $('#sc-give')) {
      scan.lastAt = Date.now() + 26e3;
      clearTimeout(scan.resume);
      scan.resume = setTimeout(() => { scan.paused = false; $('#sc-cam')?.classList.remove('paused'); }, 1500);
    }
  }
}
function scanShow(r, from = '') {
  const box = $('#sc-result');
  if (!box) return;
  const done = !!r.received_at;
  const units = r.items.reduce((t, l) => t + l.qty, 0);
  box.className = `sc-result ${done ? 'warn' : 'ok'}`;
  box.innerHTML = `
    <div class="sc-top">
      <div class="sc-badge">${done ? SCAN_ICON.warn : SCAN_ICON.ok}</div>
      <div><small>${done ? 'ตั๋วนี้รับของไปแล้ว' : 'ตั๋วถูกต้อง · รอจ่ายของ'}</small><h2>${esc(r.request_no)}</h2></div>
    </div>
    ${from ? `<p class="sc-done">ตั๋ว ${esc(from)} ถูกรวมอยู่ในใบนี้</p>` : ''}
    ${done ? `<p class="sc-done">รับของเมื่อ <b>${esc(fmtDateTime(r.received_at))}</b>${r.received_by ? ` · โดย ${esc(r.received_by)}` : ''} · ตรวจสอบก่อนจ่ายซ้ำ</p>` : ''}
    <p class="sc-print" id="sc-print" role="status" hidden></p>
    <div class="sc-who">${deptBadge(r.department)}<div><b>${esc(r.borrower_name)}</b><span>${esc(r.department_full || r.department)} · เบิก ${esc(fmtDateTime(r.created_at))}</span></div></div>
    <ul class="sc-items">${r.items.map((l, i) => `<li style="--i:${i}">${artImg(l)}<span class="sc-iname">${esc(l.name)}<small>${esc(l.code || '')}</small></span><b>${fmtNum(l.qty)}<small>${esc(l.unit || '')}</small></b></li>`).join('')}</ul>
    <p class="sc-sum">${fmtNum(r.items.length)} รายการ · รวม <b>${fmtNum(units)}</b> หน่วย</p>
    <div class="sc-acts">
      ${done ? '' : `<button type="button" class="btn primary lg sc-give" id="sc-give">${SCAN_ICON.ok} จ่ายของแล้ว · ยืนยันรับของ</button>`}
      <button type="button" class="btn lg sc-next" id="sc-next">${done ? 'สแกนใบถัดไป' : 'ปิดใบนี้'}</button>
      <a class="link sc-more" href="#/requests?doc=${encodeURIComponent(r.request_no)}">ดูใบเบิกเต็ม ›</a>
      ${canPrintDirect ? '<button type="button" class="link sc-more" id="sc-reprint">พิมพ์ใบเบิกอีกครั้ง</button>' : ''}
    </div>`;
  $('#sc-next').addEventListener('click', resumeScan);
  $('#sc-reprint')?.addEventListener('click', () => scanPrint(r, { again: true }));
  $('#sc-give')?.addEventListener('click', () => {
    setReceived(r.id, true);
    const nr = requestsView().find((x) => x.id === r.id) || r;
    box.className = 'sc-result saved';
    box.innerHTML = `<div class="sc-badge">${SCAN_ICON.ok}</div><h2>บันทึกรับของแล้ว</h2>
      <p>${esc(nr.request_no)} · ${esc(nr.borrower_name)}</p>
      <span class="sc-count" aria-hidden="true"><i></i></span>
      <button type="button" class="btn lg sc-next" id="sc-next">สแกนใบถัดไปเลย</button>`;
    $('#sc-next').addEventListener('click', resumeScan);
    scanFlash('ok');
    drawRecent();
    pauseScan(2600);
  });
  // พิมพ์เองอยู่แล้ว = สถานีที่ยิงต่อเนื่อง: ไม่โฟกัสปุ่มยืนยัน กัน Enter จากเครื่องสแกนไปกดให้
  if (!done && !scanPrintOn()) $('#sc-give').focus({ preventScroll: true });
}
// ใบเบิกที่มาถึง/พิมพ์วันนี้ (จากทุกเครื่อง) + ใบที่สแกนในหน้านี้
function drawRecent() {
  const el = $('#sc-recent');
  if (!el) return;
  const d = today();
  const here = new Map(scan.recent.map((x) => [x.id, x.at]));
  const at = (r) => (r.arrived_at || '').startsWith(d) ? r.arrived_at : (r.printed_at || '').startsWith(d) ? r.printed_at : '';
  const rows = state.db.requests.filter((r) => at(r) || here.has(r.id)).sort((a, b) => (here.get(b.id) || 0) - (here.get(a.id) || 0) || at(b).localeCompare(at(a)));
  el.innerHTML = `<h3>วันนี้ ${fmtNum(rows.length)} ใบ</h3>` + (rows.length ? `<ul>${rows.slice(0, 30).map((r) => `<li>
    <button type="button" data-scan-id="${r.id}"><time>${esc(at(r).slice(11, 16))}</time><b>${esc(r.request_no)}</b><span>${esc(r.borrower_name)} · ${esc(r.department)}</span>${r.received_at ? tag('good', 'รับแล้ว') : tag('info', 'ยังไม่รับ')}</button>
    ${canPrintDirect ? `<button type="button" class="sc-again" data-scan-print="${r.id}" aria-label="พิมพ์ ${esc(r.request_no)} อีกครั้ง">พิมพ์อีก</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted small">ยังไม่มีใครมารับของวันนี้</p>');
  const view = (id) => requestsView().find((r) => r.id === Number(id));
  $$('[data-scan-id]', el).forEach((b) => b.addEventListener('click', () => { const r = view(b.dataset.scanId); b.blur(); if (r) scanShow(r); }));
  $$('[data-scan-print]', el).forEach((b) => b.addEventListener('click', () => { const r = view(b.dataset.scanPrint); b.blur(); if (r) { scanShow(r); scanPrint(r, { again: true }); } }));
}

// ===================== Boot =====================
(async () => {
  renderMode();
  station.restoring = scanKiosk();
  setTimeout(autoTour, 800);
  $('#page').innerHTML = '<div class="skel" role="status"><span class="vh">กำลังโหลดข้อมูล...</span><i class="sk sk-h1"></i><i class="sk sk-lead"></i><div class="sk-grid"><i class="sk sk-card"></i><i class="sk sk-card"></i></div></div>';
  if (scanKiosk()) {
    await stationRestore();
    if (!isAdmin()) setTimeout(autoTour, 300);
  }
  // เปิดหน้าทันทีจากข้อมูลที่เก็บไว้ครั้งก่อน แล้วดึงยอดล่าสุดจาก Google Sheets ตามมา (ฟอร์มที่กรอกไว้ไม่หาย)
  if (!DEMO && !state.pin) {
    try {
      const cached = JSON.parse(lsGet(CACHE_KEY) || 'null');
      if (cached?.items?.length) {
        state.db = BorrowCore.normalize(cached);
        lastSnapshot = JSON.stringify(state.db);
        lastRoute = currentRoute();
        render(true);
        await syncFromSheet();
        return;
      }
    } catch { /* ใช้วิธีปกติด้านล่าง */ }
  }
  // เจ้าหน้าที่พัสดุรีเฟรชหน้า: แสดงข้อมูลล่าสุดของแท็บนี้ทันที แล้วตรวจรหัส + ดึงข้อมูลใหม่ตามมา
  if (!DEMO && state.pin) {
    try {
      const cached = JSON.parse(ssGet(ADMIN_CACHE_KEY) || 'null');
      if (cached?.items) {
        state.db = BorrowCore.normalize(cached);
        lastSnapshot = JSON.stringify(state.db);
        lastRoute = currentRoute();
        render(true);
        showLive(true);
        try {
          await store.act('checkPin', undefined, { quiet: true });
        } catch (e) {
          // รหัสถูกเปลี่ยน: ออกจากโหมดเจ้าหน้าที่ แสดงข้อมูลสาธารณะ
          if (!/PIN|รหัสผิด/.test(e.message)) throw e;
          clearLogin();
          ssDel(ADMIN_CACHE_KEY);
          renderMode();
          await store.load();
        }
        const snap = JSON.stringify(state.db);
        if (snap !== lastSnapshot && !modalOpen()) { lastSnapshot = snap; render(); }
        showLive(false);
        return;
      }
    } catch (e) { showLive(false); toast(e.message, true); return; }
  }
  try {
    if (state.pin) {
      try { await store.act('checkPin', undefined, { quiet: true }); } catch { clearLogin(); renderMode(); }
    }
    if (!state.pin) await store.load();
    lastSnapshot = JSON.stringify(state.db);
    lastRoute = currentRoute();
    render(true);
  } catch (e) {
    $('#page').innerHTML = `<div class="card card-pad error">โหลดข้อมูลไม่สำเร็จ: ${esc(e.message)}<br>
      ตรวจสอบ API_URL ใน config.js และการ Deploy ของ Google Apps Script</div>`;
  }
})();
