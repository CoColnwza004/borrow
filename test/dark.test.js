// ธีมมืด (docs/dark.css สร้างจาก styles.css ด้วย scripts/build-dark.js)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { build, mapColor, toRGBA } = require('../scripts/build-dark.js');

const ROOT = path.join(__dirname, '..');

test('dark.css เป็นปัจจุบัน (แก้ styles.css หรือ dark-manual.css แล้วต้องรัน node scripts/build-dark.js)', () => {
  const now = fs.readFileSync(path.join(ROOT, 'docs', 'dark.css'), 'utf8');
  assert.equal(now, build(), 'dark.css ไม่ตรงกับ styles.css ปัจจุบัน — รัน: node scripts/build-dark.js');
});

test('index.html โหลด dark.css เฉพาะเมื่อเครื่องตั้งโหมดมืด และบอกเบราว์เซอร์ว่ารองรับทั้งสองโหมด', () => {
  const html = fs.readFileSync(path.join(ROOT, 'docs', 'index.html'), 'utf8');
  assert.match(html, /<link rel="stylesheet" href="dark\.css" media="\(prefers-color-scheme: dark\)">/);
  assert.match(html, /<meta name="color-scheme" content="light dark">/);
  assert.ok(html.indexOf('href="styles.css"') < html.indexOf('href="dark.css"'), 'dark.css ต้องมาหลัง styles.css');
});

test('แปลงสี: พื้นขาว → เข้ม · ตัวหนังสือเข้ม → อ่อน · สีเน้นสว่างขึ้น · สีกลางของปุ่มไม่แตะ', () => {
  const L = ([r, g, b]) => (Math.max(r, g, b) + Math.min(r, g, b)) / 510;
  const bg = mapColor(toRGBA('#fff'), 'bg');
  assert.ok(L(bg) < 0.2, 'พื้นขาวกลายเป็นสีเข้ม');
  assert.equal(mapColor(toRGBA('rgba(255, 255, 255, .62)'), 'bg')[3], 0.62, 'กระจกโปร่งคงความโปร่งเดิม');
  assert.ok(L(mapColor(toRGBA('#0e2240'), 'fg')) > 0.8, 'ตัวหนังสือน้ำเงินเข้มกลายเป็นสีอ่อน');
  assert.ok(L(mapColor(toRGBA('#1d66dd'), 'fg')) >= 0.69, 'ตัวหนังสือสีเน้นสว่างขึ้น');
  assert.equal(mapColor(toRGBA('#1d66dd'), 'bg'), null, 'พื้นปุ่มสีฟ้าไม่เปลี่ยน');
  assert.equal(mapColor(toRGBA('#fff'), 'fg'), null, 'ตัวหนังสือขาวบนปุ่มสีไม่เปลี่ยน');
});

test('ธีมมืดไม่แตะ QR (ต้องพื้นขาวเสมอให้สแกนติด) และไม่มีผลตอนพิมพ์', () => {
  const css = fs.readFileSync(path.join(ROOT, 'docs', 'dark.css'), 'utf8');
  const auto = css.slice(0, css.indexOf('ธีมมืด: ค่าที่ปรับเองด้วยมือ'));
  assert.ok(!/\.tk-qr-box[^{]*\{[^}]*background/.test(auto), 'ไม่เปลี่ยนพื้น QR');
  assert.ok(!/@media print/.test(css), 'ไม่มีกฎตอนพิมพ์');
  assert.ok(/@media screen and \(prefers-color-scheme: dark\)/.test(css), 'ทุกกฎอยู่ใต้โหมดมืดของหน้าจอ');
});

test('กระดาษใบเบิก/รายงาน (.pdf-*, .lg-*) ไม่ถูกแปลงเป็นโหมดมืด · พิมพ์และ PDF ต้องพื้นขาว', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'docs', 'dark.css'), 'utf8');
  assert.ok(!/\.pdf-|\.lg-/.test(css));
});

test('ป๊อปอัปกลางจอ (.hud-card) เข้มตามโหมดมืด แต่ฉากหลังป๊อปอัปไม่กลายเป็นสีขาว', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'docs', 'dark.css'), 'utf8');
  assert.match(css, /\.hud-card \{ background: rgba\(20, 26, 39/);
  assert.ok(!/\.hud(\.|\s*\{|\s*,)/.test(css), 'ไม่แปลง .hud / .hud.saved / dialog.hud.busy');
});
