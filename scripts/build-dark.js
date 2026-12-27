// สร้าง docs/dark.css (ธีมมืด ใช้เมื่อเครื่องตั้งเป็นโหมดมืด) จาก docs/styles.css อัตโนมัติ
//
// ธีมสว่างใส่สีขาว/สีอ่อนตรง ๆ ไว้หลายร้อยที่ (กระจกขาวโปร่ง พื้นการ์ดขาว ตัวหนังสือน้ำเงินเข้ม)
// สคริปต์นี้อ่านทุกกฎใน styles.css แล้วแปลงเฉพาะค่าสีให้เป็นสีของโหมดมืด ตามประเภทของค่า:
//   พื้นหลัง  สีอ่อน → สีกรมท่าเข้มโทนเดิม · ฟิล์มสีเข้มโปร่ง → ฟิล์มขาวโปร่ง
//   เงา      ไฮไลต์ขาว → จางลงมาก · เงาสีเข้ม → ดำเข้มขึ้น
//   เส้นขอบ   ขาว/เข้มโปร่ง → ขาวโปร่งบาง ๆ
//   ตัวหนังสือ สีเข้ม → สีอ่อน · สีเน้น (ฟ้า เขียว แดง ส้ม) → สว่างขึ้นให้อ่านบนพื้นมืดได้
// ได้กฎชุดเดียวกัน ลำดับเดิม แต่สีใหม่ ห่อด้วย @media (prefers-color-scheme: dark)
// แล้วต่อท้ายด้วยค่าที่ปรับเองด้วยมือใน scripts/dark-manual.css (มาทีหลัง ชนะเสมอ)
//
// ใช้: node scripts/build-dark.js   (แก้ styles.css หรือ dark-manual.css แล้วต้องรันใหม่ — มีเทสต์ตรวจว่า dark.css เป็นปัจจุบัน)
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'docs', 'styles.css');
const MANUAL = path.join(__dirname, 'dark-manual.css');
const OUT = path.join(ROOT, 'docs', 'dark.css');

// กฎที่ไม่แปลง: ฉากมืดหลังป๊อปอัป (.hud / .hud.saved / dialog.hud.busy · ส่วน .hud-card แปลงตามปกติ) · QR และป๊อปอัปตั๋ว QR (dialog.ticket) ต้องพื้นขาวเสมอให้สแกนติด · ใบเบิกกระดาษบนหน้าแรก (.hs-slip) เป็นกระดาษขาวทั้งสองโหมด · ส่วนที่มืดอยู่แล้ว (หน้าใส่รหัส กล้องสแกน) · :root ปรับมือเอง
const SKIP_SELECTOR = /(^|[\s,>+~(])(:root|html)\b|\.tk-qr|\.qr-|qr-box|dialog\.ticket|\.hs-(paper|slip|stamp|stub|qr|sign)|\.ticket-(h|qr|no|s|t|btn)\b|\.passcode|\.pc-|\.sc-cam|\.sc-off|\.sc-tools|\.sc-frame|\.hud(?![\w-])|\.board-mode|board-mode|\.pdf-|\.lg-/; // .pdf-* / .lg-* = กระดาษใบเบิก/รายงานที่พิมพ์และทำ PDF ต้องขาวเสมอ

// ---------- แยกไฟล์ CSS เป็นต้นไม้ของกฎ ----------
function parse(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let i = 0;
  function block() {
    const nodes = [];
    while (i < css.length) {
      const rest = css.slice(i);
      const lead = rest.match(/^\s*/)[0].length;
      i += lead;
      if (i >= css.length) break;
      if (css[i] === '}') { i++; break; }
      // หาจุดจบของ prelude: { หรือ ; (at-rule แบบไม่มีบล็อก)
      let j = i, depth = 0, q = null;
      for (; j < css.length; j++) {
        const c = css[j];
        if (q) { if (c === q && css[j - 1] !== '\\') q = null; continue; }
        if (c === '"' || c === "'") { q = c; continue; }
        if (c === '(') depth++;
        else if (c === ')') depth--;
        else if (depth === 0 && (c === '{' || c === ';')) break;
      }
      const prelude = css.slice(i, j).trim();
      if (css[j] === ';') { i = j + 1; nodes.push({ type: 'stmt', prelude }); continue; }
      i = j + 1;
      if (/^@(media|supports|layer|container)\b/.test(prelude)) {
        nodes.push({ type: 'group', prelude, children: block() });
      } else if (/^@(-webkit-)?keyframes\b/.test(prelude)) {
        nodes.push({ type: 'keyframes', prelude, children: block() });
      } else {
        // บล็อกประกาศ (กฎทั่วไป @font-face @page)
        let k = i, d = 0, qq = null;
        for (; k < css.length; k++) {
          const c = css[k];
          if (qq) { if (c === qq && css[k - 1] !== '\\') qq = null; continue; }
          if (c === '"' || c === "'") { qq = c; continue; }
          if (c === '{') d++;
          else if (c === '}') { if (d === 0) break; d--; }
        }
        nodes.push({ type: 'rule', prelude, decls: splitDecls(css.slice(i, k)) });
        i = k + 1;
      }
    }
    return nodes;
  }
  return block();
}
function splitDecls(body) {
  const out = [];
  let cur = '', depth = 0, q = null;
  for (let k = 0; k < body.length; k++) {
    const c = body[k];
    if (q) { cur += c; if (c === q && body[k - 1] !== '\\') q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === ';' && depth === 0) { push(); continue; }
    cur += c;
  }
  push();
  return out;
  function push() {
    const t = cur.trim();
    cur = '';
    if (!t) return;
    const m = t.match(/^([-\w]+)\s*:\s*([\s\S]*)$/);
    if (m) out.push({ prop: m[1].toLowerCase(), value: m[2].trim() });
  }
}

// ---------- สี ----------
const COLOR = /#[0-9a-fA-F]{3,8}\b|rgba?\([^()]*\)|\bwhite\b/g;
function toRGBA(s) {
  s = s.trim();
  if (s.toLowerCase() === 'white') return [255, 255, 255, 1];
  if (s[0] === '#') {
    let h = s.slice(1);
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = (o) => parseInt(h.slice(o, o + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  const m = s.match(/rgba?\(([^)]*)\)/i);
  if (!m) return null;
  const parts = m[1].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.some((p) => /var|calc/.test(p))) return null;
  const v = parts.map((p) => (p.endsWith('%') ? parseFloat(p) / 100 : parseFloat(p)));
  return [v[0], v[1], v[2], v[3] == null ? 1 : v[3]];
}
function hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function rgb([h, s, l]) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r, g, b].map((v) => Math.round((v + m) * 255));
}
const r3 = (n) => +n.toFixed(3);
const fmt = ([r, g, b, a]) => (a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${r3(Math.max(0, Math.min(1, a)))})`);

// แปลงสีหนึ่งค่าตามประเภท · คืน null = ไม่ต้องเปลี่ยน
function mapColor(c, kind) {
  const [r, g, b, a] = c;
  const [h, s, l] = hsl(c);
  if (kind === 'bg') {
    if (l >= 0.7) {
      // สีอ่อน/ขาว → กรมท่าเข้ม (คงโทนสีเดิมไว้จาง ๆ)
      const neutral = s < 0.12 || l > 0.97;
      const H = neutral ? 220 : h, S = neutral ? 0.32 : Math.min(0.55, 0.22 + s * 0.3);
      const L = 0.115 + (1 - l) * 0.55;
      return [...rgb([H, S, L]), a];
    }
    if (l < 0.3 && a < 0.35) return [255, 255, 255, Math.min(0.5, a * 1.25)]; // ฟิล์มเข้มโปร่ง → ฟิล์มขาวโปร่ง
    return null;
  }
  if (kind === 'shadow') {
    if (l >= 0.75) return [255, 255, 255, r3(a * 0.1)]; // ไฮไลต์ขอบบนของกระจก
    if (l < 0.35) return [0, 0, 0, Math.min(0.8, a * 1.8 + 0.04)];
    return null;
  }
  if (kind === 'border') {
    if (l >= 0.75) return [255, 255, 255, Math.max(0.06, r3(a * 0.14))];
    if (l < 0.35) return [255, 255, 255, Math.min(0.28, r3(a * 1.1 + 0.02))];
    return null;
  }
  if (kind === 'fg') {
    if (l < 0.33) return [...rgb([s < 0.08 ? 220 : h, Math.min(s, 0.4) * 0.6, 0.93 - l * 0.35]), a]; // เข้ม → อ่อน
    if (l < 0.62 && s > 0.25) return [...rgb([h, Math.min(1, s * 1.05), Math.max(0.7, l + 0.22)]), a]; // สีเน้น → สว่างขึ้น
    if (l < 0.62) return [...rgb([h, s, Math.max(0.72, 1 - l * 0.5)]), a]; // เทากลาง → เทาอ่อน
    return null;
  }
  return null;
}

function kindOf(prop) {
  if (/^(background|background-color|background-image|--(bg|surface|glass|thumb|fill|tint|panel|card|chip|sheet|nav-bg|row|track|soft)[\w-]*)$/.test(prop)) return 'bg';
  if (/^(box-shadow|--[\w-]*(shadow|spec|gsh|elev)[\w-]*)$/.test(prop)) return 'shadow';
  if (/^(border|border-(top|right|bottom|left|block|inline)(-color)?|border-color|outline|outline-color|column-rule|text-decoration-color|--[\w-]*(separator|border|line|ring)[\w-]*)$/.test(prop)) return 'border';
  if (/^(color|fill|stroke|caret-color|-webkit-text-fill-color|text-shadow-color|--[\w-]*(text|ink|fg|label)[\w-]*)$/.test(prop)) return 'fg';
  return null;
}

function mapValue(prop, value, sel = '') {
  const kind = kindOf(prop);
  // ชั้นเงาวาว (::before/::after) บนปุ่ม/การ์ด: ขาวโปร่ง → จางลง (ไม่ใช่เปลี่ยนเป็นสีเข้ม ซึ่งจะเป็นคราบมืดบนปุ่มสี)
  const sheen = kind === 'bg' && /::?(before|after)/.test(sel);
  if (!kind) return null;
  // ไล่สีที่ใช้ทำตัวหนังสือไล่เฉด (background-clip: text) ปล่อยไว้ (เป็นสีเน้นสด ๆ อ่านได้ทั้งสองโหมด)
  let changed = false;
  const out = value.replace(COLOR, (m) => {
    const c = toRGBA(m);
    if (!c) return m;
    if (sheen && c[3] < 1 && hsl(c)[2] >= 0.85) { changed = true; return fmt([255, 255, 255, r3(c[3] * 0.18)]); }
    const n = mapColor(c, kind);
    if (!n) return m;
    changed = true;
    return fmt(n);
  });
  return changed ? out : null;
}

// ---------- สร้างผลลัพธ์ ----------
function emit(nodes, indent) {
  const pad = '  '.repeat(indent);
  let s = '';
  for (const n of nodes) {
    if (n.type === 'group') {
      if (/print|prefers-color-scheme/.test(n.prelude)) continue; // ตอนพิมพ์ / กฎที่ตั้งใจไว้สำหรับโหมดมืดอยู่แล้ว ไม่ต้องแปลง
      const inner = emit(n.children, indent + 1);
      if (inner) s += `${pad}${n.prelude} {\n${inner}${pad}}\n`;
    } else if (n.type === 'keyframes') {
      const inner = n.children.map((f) => {
        const ds = f.decls.map((d) => { const v = mapValue(d.prop, d.value); return v && `${d.prop}: ${v}`; }).filter(Boolean);
        return ds.length ? `${pad}  ${f.prelude} { ${ds.join('; ')}; }\n` : '';
      }).join('');
      if (inner) {
        // ต้องคงทุกเฟรมไว้ (คีย์เฟรมชุดใหม่แทนชุดเดิมทั้งชุด) → เขียนทุกเฟรม ทุกค่า โดยแปลงเฉพาะสี
        const all = n.children.map((f) => `${pad}  ${f.prelude} { ${f.decls.map((d) => `${d.prop}: ${mapValue(d.prop, d.value) || d.value}`).join('; ')}; }\n`).join('');
        s += `${pad}${n.prelude} {\n${all}${pad}}\n`;
      }
    } else if (n.type === 'rule') {
      if (n.prelude.startsWith('@') || SKIP_SELECTOR.test(n.prelude) || OWN_DARK.has(n.prelude.replace(/\s+/g, ' '))) continue;
      const ds = n.decls.map((d) => { const v = mapValue(d.prop, d.value, n.prelude); return v && `${d.prop}: ${v}`; }).filter(Boolean);
      if (ds.length) s += `${pad}${n.prelude.replace(/\s+/g, ' ')} { ${ds.join('; ')}; }\n`;
    }
  }
  return s;
}

// ตัวเลือกที่ styles.css กำหนดค่าโหมดมืดไว้เองแล้ว (@media (prefers-color-scheme: dark)) → ไม่สร้างทับ
const OWN_DARK = new Set();
function collectOwnDark(nodes, inDark = false) {
  for (const n of nodes) {
    if (n.type === 'group') collectOwnDark(n.children, inDark || /prefers-color-scheme:\s*dark/.test(n.prelude));
    else if (n.type === 'rule' && inDark) OWN_DARK.add(n.prelude.replace(/\s+/g, ' '));
  }
}

function build() {
  const tree = parse(fs.readFileSync(SRC, 'utf8'));
  OWN_DARK.clear();
  collectOwnDark(tree);
  const auto = emit(tree, 1);
  const manual = fs.readFileSync(MANUAL, 'utf8');
  return `/* สร้างอัตโนมัติด้วย scripts/build-dark.js จาก styles.css + scripts/dark-manual.css — ห้ามแก้ไฟล์นี้ตรง ๆ
   ธีมมืด: ใช้เมื่อเครื่องตั้งเป็นโหมดมืด (index.html โหลดไฟล์นี้ด้วย media="(prefers-color-scheme: dark)") */
@media screen and (prefers-color-scheme: dark) {
${auto}}
${manual}`;
}

if (require.main === module) {
  const css = build();
  fs.writeFileSync(OUT, css);
  console.log('wrote docs/dark.css', (css.length / 1024).toFixed(1) + ' KB', css.split('\n').length + ' lines');
}
module.exports = { build, mapColor, toRGBA, parse };
