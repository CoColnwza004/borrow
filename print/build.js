// สร้างโปสเตอร์และคู่มือการใช้งานเป็น PDF (A4) ธีมเดียวกับหน้าเว็บ
// ใช้: node print/build.js  → print/poster.pdf, print/guide.pdf (ต้องมี Playwright + Chromium)
// ภาพ ฟอนต์ และตัวสร้าง QR ใช้ของในโฟลเดอร์ docs/ ตัวเดียวกับเว็บ
const fs = require('fs');
const path = require('path');
const qrcode = require('../docs/vendor/qrcode.js');

// ลิงก์ที่ QR พาไป (ไม่พิมพ์เป็นตัวหนังสือบนเอกสาร)
const SITE_URL = process.env.SITE_URL || 'https://pakkred-supply.pkkhossupply.workers.dev/#/';
const HOSPITAL = 'โรงพยาบาลปากเกร็ด';
const PHONE = '081-734-5983';
const OUT = __dirname;

function qrSvg(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!q.isDark(y, x)) continue;
      let w = 1;
      while (x + w < n && q.isDark(y, x + w)) w++;
      d += `M${x} ${y}h${w}v1h-${w}z`;
      x += w - 1;
    }
  }
  return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><path fill="#0e2240" d="${d}"/></svg>`;
}
const QR = qrSvg(SITE_URL);

const fontFaces = [
  ['Kanit', 500], ['Kanit', 600], ['Kanit', 700],
  ['IBM Plex Sans Thai', 400], ['IBM Plex Sans Thai', 500], ['IBM Plex Sans Thai', 600],
].map(([f, w]) => {
  const file = f.replace(/ /g, '');
  return ['thai', 'latin'].map((s) => `@font-face{font-family:'${f}';font-weight:${w};src:url(../docs/fonts/${file}-${w}-${s}.woff2) format('woff2');${s === 'thai' ? 'unicode-range:U+0E01-0E5B,U+200C-200D,U+25CC;' : 'unicode-range:U+0000-0DFF,U+0E5C-FFFF;'}}`).join('');
}).join('\n');

// ---------- ธีมร่วม (สี ฟอนต์ ฉากหลัง mesh พาสเทล การ์ดกระจก) ----------
const BASE_CSS = `
${fontFaces}
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; }
body { font-family: 'IBM Plex Sans Thai', sans-serif; color: #0e2240; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
h1, h2, h3, .display { font-family: 'Kanit', 'IBM Plex Sans Thai', sans-serif; margin: 0; letter-spacing: 0; }
p { margin: 0; }
.page { position: relative; width: 210mm; height: 297mm; overflow: hidden; page-break-after: always; background: #f3f7fd; }
.page:last-child { page-break-after: auto; }
.mesh, .dots { position: absolute; inset: 0; pointer-events: none; }
.mesh { background:
  radial-gradient(60% 45% at 8% 4%, rgba(170,205,255,.40), transparent 70%),
  radial-gradient(55% 40% at 96% 8%, rgba(190,228,255,.38), transparent 70%),
  radial-gradient(60% 45% at 0% 96%, rgba(170,238,222,.36), transparent 70%),
  radial-gradient(55% 45% at 100% 92%, rgba(185,225,255,.34), transparent 70%),
  radial-gradient(50% 35% at 50% 45%, rgba(200,232,255,.24), transparent 70%); }
.dots { background-image: radial-gradient(rgba(14,34,64,.10) 1.1px, transparent 1.3px); background-size: 7mm 7mm; background-position: 3.5mm 3.5mm;
  -webkit-mask-image: linear-gradient(#000, rgba(0,0,0,.25)); }
.inner { position: relative; height: 100%; }
.glass { background: rgba(255,255,255,.72); border-radius: 6mm;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.95), inset 0 0 0 1px rgba(255,255,255,.6), 0 0 0 .3mm rgba(14,34,64,.05), 0 4mm 10mm -5mm rgba(14,34,64,.22); }
.pill { display: inline-flex; align-items: center; gap: 2.4mm; padding: 2mm 5mm 2mm 4mm; border-radius: 99mm; font-weight: 600; font-size: 11pt;
  background: rgba(255,255,255,.78); box-shadow: inset 0 1px 0 #fff, 0 2mm 5mm -3mm rgba(14,34,64,.35); }
.pill i { width: 2.4mm; height: 2.4mm; border-radius: 50%; background: #2a9d6c; box-shadow: 0 0 0 1mm rgba(42,157,108,.18); }
.pill span { color: #4a5d78; font-weight: 500; }
.grad { padding: .04em .02em .16em; background: linear-gradient(100deg, #1d66dd 0%, #4b8ff6 40%, #2bb39a 100%);
  -webkit-background-clip: text; background-clip: text; color: transparent; }
.num { display: grid; place-items: center; flex: none; width: 9mm; height: 9mm; border-radius: 50%; font-family: 'Kanit'; font-weight: 600; font-size: 13pt; color: #fff;
  background: linear-gradient(180deg, #3d8bff, #1d66dd); box-shadow: inset 0 1px 1px rgba(255,255,255,.6), 0 1.5mm 3mm -1mm rgba(29,102,221,.6); }
.num.warn { background: linear-gradient(180deg, #ffa23a, #e07800); box-shadow: inset 0 1px 1px rgba(255,255,255,.6), 0 1.5mm 3mm -1mm rgba(224,120,0,.6); }
.qr { background: #fff; border-radius: 5mm; padding: 2.5mm; box-shadow: 0 0 0 1.6mm rgba(29,102,221,.10), 0 3mm 8mm -4mm rgba(14,34,64,.35); }
.qr svg { display: block; width: 100%; height: auto; }
b, strong { font-weight: 600; color: #0e2240; }
.muted { color: #4a5d78; }
`;

// ---------- โปสเตอร์ ----------
const STEPS = [
  ['img/box.webp', 'เลือกพัสดุ', 'ค้นหาชื่อหรือรหัส<br>กด เพิ่มลงใบเบิก'],
  ['img/clipboard.webp', 'กรอกชื่อ + แผนก', 'ชื่อ-นามสกุลจริง<br>ภาษาไทย'],
  ['img/chart.webp', 'ยืนยันเบิก', 'ตรวจรายการ<br>แล้วกด ยืนยันเบิก'],
  ['img/bell.webp', 'รับ e-Ticket', 'แสดง QR ให้<br>เจ้าหน้าที่ตอนรับของ'],
];
const poster = `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>โปสเตอร์ ระบบเบิกพัสดุ</title><style>
${BASE_CSS}
.pt { position: absolute; inset: 12mm 14mm 11mm; display: flex; flex-direction: column; align-items: center; text-align: center; }
.title { margin-top: 5mm; display: flex; flex-direction: column; align-items: center; font-size: 52pt; line-height: 1.0; font-weight: 700; }
.title .l1 { color: #0e2240; }
.lead { margin-top: 2mm; font-size: 15pt; line-height: 1.5; color: #4a5d78; }
.lead b { color: #1d66dd; }
.hero { position: relative; width: 80mm; margin: 0 0 -3mm; }
.hero img { width: 100%; display: block; filter: drop-shadow(0 4mm 6mm rgba(29,102,221,.18)); }
.float { position: absolute; width: 20mm; filter: drop-shadow(0 2mm 3mm rgba(14,34,64,.15)); }
.steps { width: 100%; display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; position: relative; }
.step { padding: 5mm 3mm 4.5mm; display: flex; flex-direction: column; align-items: center; gap: 1.2mm; position: relative; }
.step .num { position: absolute; top: -3.5mm; left: 50%; translate: -50% 0; width: 8mm; height: 8mm; font-size: 12pt; }
.step img { width: 15mm; height: 15mm; object-fit: contain; margin-top: 1mm; }
.step h3 { font-size: 14pt; font-weight: 600; line-height: 1.2; }
.step p { font-size: 9.5pt; line-height: 1.4; color: #4a5d78; }
.arrow { position: absolute; top: 50%; width: 4mm; height: 4mm; translate: 0 -50%; color: #1d66dd; z-index: 2; }
.cta { margin-top: 5mm; width: 100%; display: grid; grid-template-columns: 56mm 1fr; gap: 8mm; align-items: center; padding: 7mm; text-align: left;
  background: linear-gradient(135deg, rgba(255,255,255,.85), rgba(235,243,255,.85)); }
.cta .qr { padding: 3mm; }
.scan { display: inline-flex; align-items: center; gap: 2mm; padding: 1.4mm 4mm; border-radius: 99mm; font-family: 'Kanit'; font-weight: 500; font-size: 11pt; color: #fff;
  background: linear-gradient(180deg, #3d8bff, #1d66dd); box-shadow: inset 0 1px 1px rgba(255,255,255,.55), 0 2mm 4mm -2mm rgba(29,102,221,.7); }
.cta h2 { margin-top: 3mm; font-size: 25pt; line-height: 1.15; font-weight: 600; }
.cta ul { list-style: none; padding: 0; margin: 3.5mm 0 0; display: grid; gap: 1.8mm; font-size: 11.5pt; }
.cta li { display: flex; gap: 2.4mm; align-items: center; }
.tick { flex: none; width: 5mm; height: 5mm; border-radius: 50%; background: rgba(42,157,108,.14); display: grid; place-items: center; }
.tick svg { width: 3.4mm; height: 3.4mm; fill: #1f8a5b; }
.foot { margin-top: auto; border-radius: 5mm; width: 100%; display: flex; justify-content: center; align-items: center; gap: 3mm; padding: 3.5mm 6mm; font-size: 11pt; }
.foot img { width: 9mm; height: 9mm; }
.foot .tel { font-family: 'Kanit'; font-weight: 600; font-size: 14pt; color: #1d66dd; }
</style></head><body>
<section class="page"><div class="mesh"></div><div class="dots"></div>
<div class="pt">
  <span class="pill"><i></i>${HOSPITAL} <span>· งานพัสดุ</span></span>
  <h1 class="title"><span class="l1">เบิกพัสดุ</span><span class="grad">ง่าย ๆ ในคลิกเดียว</span></h1>
  <p class="lead">ไม่ต้องเขียนใบเบิก · เห็น<b>ยอดคงเหลือจริง</b>ก่อนเบิก<br>รับ <b>e-Ticket พร้อม QR</b> และใบเบิก PDF ได้ทันที</p>
  <div class="hero">
    <img src="../docs/img/hero.webp" alt="">
  </div>
  <div class="steps">
    ${STEPS.map(([img, t, d], i) => `<div class="step glass"><span class="num">${i + 1}</span><img src="../docs/${img}" alt=""><h3>${t}</h3><p>${d}</p></div>`).join('')}
  </div>
  <div class="cta glass">
    <div class="qr">${QR}</div>
    <div>
      <span class="scan"><svg viewBox="0 0 24 24" width="14" height="14" fill="#fff"><path d="M3 3h6v2H5v4H3V3Zm12 0h6v6h-2V5h-4V3ZM3 15h2v4h4v2H3v-6Zm16 0h2v6h-6v-2h4v-4ZM7 11h10v2H7z"/></svg>สแกนเลย</span>
      <h2>สแกน QR<br><span class="grad">เพื่อเริ่มเบิกพัสดุ</span></h2>
      <ul>
        ${['ใช้ได้ทั้งมือถือและคอมพิวเตอร์ ไม่ต้องลงแอป', 'เลือกได้หลายรายการในใบเบิกเดียว', 'ตั๋วหาย? เช็คย้อนหลังได้ 90 วัน'].map((t) => `<li><span class="tick"><svg viewBox="0 0 24 24"><path d="m9.5 16.6-4.1-4.1L4 13.9l5.5 5.5L20 8.9l-1.4-1.4z"/></svg></span>${t}</li>`).join('')}
      </ul>
    </div>
  </div>
  <div class="foot glass"><img src="../docs/img/bell.webp" alt=""><span>ของหมด ไม่แน่ใจ หรือมีปัญหาการเบิก ติดต่องานพัสดุ</span><span class="tel">โทร ${PHONE}</span></div>
</div></section>
</body></html>`;

// ---------- คู่มือ ----------
const GUIDE = [
  { img: 'g-pick', s: 'เลือกพัสดุ', t: 'ค้นหา แล้วกด "เพิ่มลงใบเบิก"', pts: ['เมนู <b>เบิกพัสดุ</b> → พิมพ์ชื่อหรือรหัส เช่น airway, ถุงมือ, NSO-010', 'กด <b>เพิ่มลงใบเบิก</b> แล้วปรับจำนวนด้วย <b>−</b> <b>+</b>'] },
  { img: 'g-multi', s: 'เลือกพัสดุ', t: 'เลือกได้หลายรายการในใบเดียว', pts: ['ทุกรายการรวมเป็น <b>ใบเบิก 1 ใบ</b>', 'มือถือ: กดแถบ <b>ดูใบเบิก</b> ด้านล่าง'] },
  { img: 'g-out', s: 'ของหมด', warn: true, t: 'ของหมด ต้องติดต่อก่อนเบิก', pts: ['<b>โทร</b> หรือ <b>ทัก LINE</b> ถามเจ้าหน้าที่พัสดุก่อน', 'แล้วจึงกด <b>สอบถามแล้ว เลือกเบิก</b>'] },
  { img: 'g-form', s: 'กรอกข้อมูล', t: 'กรอกชื่อ แผนก แล้วกด "ยืนยันใบเบิก"', pts: ['ชื่อ-นามสกุลจริง <b>ภาษาไทย</b> และเลือก <b>แผนก</b>', 'ครั้งต่อไประบบจำไว้ให้'] },
  { img: 'g-check', s: 'ยืนยัน', t: 'ตรวจใบสรุป แล้วกด "ยืนยันเบิก"', pts: ['ตรวจรายการและจำนวนอีกครั้ง', 'ต้องแก้ กด <b>กลับไปแก้ไข</b>'] },
  { img: 'g-ticket', s: 'รับของ', t: 'ได้ e-Ticket พร้อม QR', pts: ['ได้ <b>เลขที่ใบเบิก</b> เช่น WD69-001', 'แสดง <b>QR</b> ให้เจ้าหน้าที่ตอนรับของ'] },
];
const AFTER = [
  { img: 'g-save', s: 'บันทึก', t: 'บันทึกตั๋วลงแกลเลอรี่ และใบเบิก PDF', d: 'กด <b>บันทึกตั๋วลงแกลเลอรี่</b> เก็บภาพตั๋วไว้ในเครื่อง และกด <b>บันทึก PDF / ดาวน์โหลด PDF</b> เก็บใบเบิกไว้พิมพ์ลงลายมือชื่อ (วิธีละเอียดหน้า 4–6)' },
  { img: 'g-find', s: 'เช็คตั๋ว', t: 'ตั๋วหาย? เช็คย้อนหลังได้', d: 'เมนู <b>เช็คตั๋ว</b> กรอกชื่อจริงและเลือกแผนก จะเห็นตั๋วของคุณย้อนหลัง <b>90 วัน</b> เปิดตั๋วแล้วบันทึกใหม่ได้' },
];
const LINE_NOTE = 'เปิดเว็บจากลิงก์ใน LINE? แตะ ⋯ มุมบน → เปิดใน Safari / Chrome ก่อน';
const SAVE = [
  { key: 'ios', label: 'iPhone / iPad', sub: 'ปุ่ม "บันทึก PDF" เปิดเมนูแชร์ของ iPhone', steps: [
    ['save/ios-1-ticket', 'บันทึกไฟล์', 'แตะปุ่ม "บันทึก PDF"', 'หลังเบิกเสร็จ รอจนปุ่มเป็นสีฟ้า (1–3 วินาที) แล้วแตะ บันทึก PDF'],
    ['save/ios-2-share', 'บันทึกไฟล์', 'แตะ "บันทึกไปยังไฟล์"', 'หน้าต่างแชร์เลื่อนขึ้นจากด้านล่าง เลื่อนลงแล้วแตะ บันทึกไปยังไฟล์ (Save to Files)'],
    ['save/ios-3-save', 'บันทึกไฟล์', 'เลือกโฟลเดอร์ แล้วแตะ "บันทึก"', 'เลือก บน iPhone ของฉัน → Downloads แล้วแตะ บันทึก มุมขวาบน'],
    ['save/ios-4-filesapp', 'บันทึกไฟล์', 'เปิดดูไฟล์ที่แอป "ไฟล์"', 'ไฟล์อยู่ในโฟลเดอร์ Downloads ชื่อตามเลขที่ใบเบิก เช่น WD69-001.pdf'],
    ['save/ios-5-print', 'พิมพ์', 'ต้องการพิมพ์: แตะ "พิมพ์"', 'แตะ บันทึก PDF อีกครั้ง แล้วในหน้าต่างแชร์แตะ พิมพ์'],
    ['save/ios-6-printopts', 'พิมพ์', 'เลือกเครื่องพิมพ์ แล้วแตะ "พิมพ์"', 'เลือกเครื่องพิมพ์ของหน่วยงาน (Wi-Fi เดียวกัน) ตั้ง 2 สำเนา แล้วแตะ พิมพ์'],
  ] },
  { key: 'android', label: 'Android', sub: 'ไฟล์ดาวน์โหลดลงโฟลเดอร์ "ดาวน์โหลด" ของเครื่อง', steps: [
    ['save/and-1-ticket', 'บันทึกไฟล์', 'แตะปุ่ม "ดาวน์โหลด PDF"', 'หลังเบิกเสร็จ รอจนปุ่มเป็นสีฟ้า (1–3 วินาที) แล้วแตะ ดาวน์โหลด PDF'],
    ['save/and-2-download', 'บันทึกไฟล์', 'ดาวน์โหลดเสร็จ แตะ "เปิด"', 'แถบด้านล่างจอบอกว่าดาวน์โหลดแล้ว แตะ เปิด เพื่อดูใบเบิก'],
    ['save/and-3-files', 'บันทึกไฟล์', 'ไฟล์อยู่ในโฟลเดอร์ "ดาวน์โหลด"', 'แอป Files / ไฟล์ของฉัน → ดาวน์โหลด ชื่อไฟล์คือเลขที่ใบเบิก เช่น WD69-001.pdf'],
    ['save/and-4-menu', 'พิมพ์', 'ต้องการพิมพ์: แตะ ⋮ → "พิมพ์"', 'เปิดไฟล์ใบเบิก แตะ ⋮ มุมขวาบน แล้วแตะ พิมพ์'],
    ['save/and-5-print', 'พิมพ์', 'เลือกเครื่องพิมพ์ แล้วแตะปุ่มพิมพ์', 'แตะแถบด้านบนเลือกเครื่องพิมพ์ของหน่วยงาน ตั้ง 2 สำเนา แล้วแตะปุ่มเครื่องพิมพ์สีน้ำเงิน'],
  ] },
  { key: 'pc', label: 'คอมพิวเตอร์', sub: 'Chrome / Edge / เบราว์เซอร์อื่น บน Windows หรือ Mac', steps: [
    ['save/pc-1-ticket', 'บันทึกไฟล์', 'คลิกปุ่ม "ดาวน์โหลด PDF"', 'หลังเบิกเสร็จ รอจนปุ่มเป็นสีฟ้า (1–3 วินาที) แล้วคลิก ดาวน์โหลด PDF'],
    ['save/pc-2-savedialog', 'บันทึกไฟล์', 'เลือกโฟลเดอร์ แล้วกด "บันทึก"', 'Chrome / Edge เปิดหน้าต่างบันทึก เลือกโฟลเดอร์ เช่น Downloads แล้วกด บันทึก (เบราว์เซอร์อื่นบันทึกลง Downloads ให้เอง)'],
    ['save/pc-3-downloads', 'บันทึกไฟล์', 'เปิดไฟล์ใบเบิก', 'คลิกไอคอนดาวน์โหลดมุมขวาบนของเบราว์เซอร์ หรือเปิดโฟลเดอร์ Downloads แล้วดับเบิลคลิกไฟล์'],
    ['save/pc-4-open', 'พิมพ์', 'ต้องการพิมพ์: กด Ctrl + P', 'เมื่อเปิดไฟล์แล้ว กด Ctrl + P (Mac: ⌘ + P) หรือคลิกไอคอนเครื่องพิมพ์มุมขวาบน'],
    ['save/pc-5-print', 'พิมพ์', 'เลือกเครื่องพิมพ์ แล้วกด "พิมพ์"', 'เลือกเครื่องพิมพ์ของหน่วยงาน กระดาษ A4 จำนวน 2 ชุด แล้วกด พิมพ์'],
  ] },
];
const FAQ = [
  ['ตั๋วหาย หรือลืมบันทึกไฟล์', 'เข้าเมนู <b>เช็คตั๋ว</b> กรอกชื่อจริงและแผนก เปิดตั๋วแล้วบันทึกใหม่ได้ หรือแจ้งเจ้าหน้าที่พัสดุพร้อม <b>เลขที่ใบเบิก</b>'],
  ['ของที่ต้องการขึ้นว่า "หมด"', 'ต้องโทรหรือทัก LINE สอบถามเจ้าหน้าที่พัสดุก่อนเบิกทุกครั้ง'],
  ['ดูยอดพัสดุคงเหลือได้ที่ไหน', 'เมนู <b>พัสดุคงเหลือ</b> แสดงยอดในคลังล่าสุด อัปเดตให้อัตโนมัติ'],
  ['พิมพ์ชื่อแล้วส่งไม่ได้', 'ช่องชื่อ-นามสกุลรับเฉพาะ<b>ภาษาไทย</b> ถ้ามีภาษาอังกฤษหรือตัวเลข ระบบจะเตือนใต้ช่องจนกว่าจะแก้'],
  ['เปิดเว็บจากลิงก์ใน LINE แล้วบันทึกไฟล์ไม่ได้', 'แตะ <b>⋯</b> มุมบน → <b>เปิดใน Safari</b> (iPhone) หรือ <b>เปิดใน Chrome</b> (Android) แล้วเปิดตั๋วจากเมนู <b>เช็คตั๋ว</b>'],
  ['อยากเปิดเว็บได้เร็วเหมือนแอป', 'iPhone: Safari → แชร์ → <b>เพิ่มไปยังหน้าจอโฮม</b> · Android: Chrome → ⋮ → <b>เพิ่มลงในหน้าจอหลัก</b>'],
];
const TOTAL = 7;
const shot = (src) => `<figure class="shot"><img src="../docs/tour/${src}.jpg" alt=""></figure>`;
const head = (n) => `<header class="ph"><span class="brand"><img src="../docs/img/cross.webp" alt="">คู่มือระบบเบิกพัสดุ</span><span class="muted">${HOSPITAL}</span></header>
  <footer class="pf"><span>คู่มือการใช้งาน · ระบบเบิกพัสดุ</span><span class="pn">${n} / ${TOTAL}</span></footer>`;
const secHead = (kick, title, sub) => `<div class="sh"><span class="kick">${kick}</span><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>`;
const card = (img, n, s, t, body, warn) => `<article class="card glass${warn ? ' warn' : ''}">${shot(img)}<div class="ct">
  <div class="ctop"><span class="num${warn ? ' warn' : ''}">${n}</span><small${s === 'พิมพ์' ? ' class="print"' : ''}>${s}</small></div><h3>${t}</h3>${body}</div></article>`;

let stepNo = 0;
const devPage = (g, i) => `<section class="page"><div class="mesh"></div><div class="dots"></div><div class="inner">${head(4 + i)}
  <div class="body">
    <div class="shrow">${secHead(`บันทึกและพิมพ์ใบเบิก (PDF) · ${i + 1}/3`, `<span class="grad">${g.label}</span>`, g.sub)}
    ${g.key !== 'pc' ? `<div class="note glass"><img src="../docs/img/bell.webp" alt=""><span><b>เปิดเว็บจากลิงก์ใน LINE?</b><br>แตะ <b>⋯</b> มุมบน → เปิดใน ${g.key === 'ios' ? 'Safari' : 'Chrome'} ก่อน</span></div>` : `<div class="note glass"><img src="../docs/img/bell.webp" alt=""><span><b>พิมพ์ 2 ชุด</b> บนกระดาษ A4<br>ลงลายมือชื่อให้ครบทุกช่อง</span></div>`}</div>
    <div class="grid3">${g.steps.map(([img, s, t, d], k) => card(img, k + 1, s, t, `<p>${d}</p>`)).join('')}</div>
  </div></div></section>`;

const guide = `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>คู่มือการใช้งาน ระบบเบิกพัสดุ</title><style>
${BASE_CSS}
/* ปก */
.cover { position: absolute; inset: 16mm 16mm 14mm; display: flex; flex-direction: column; align-items: center; text-align: center; }
.cover .kick2 { margin-top: 12mm; font-family: 'Kanit'; font-weight: 500; font-size: 16pt; color: #1d66dd; letter-spacing: .02em; }
.cover h1 { margin-top: 1mm; display: flex; flex-direction: column; align-items: center; font-size: 54pt; line-height: 1.02; font-weight: 700; }
.cover .lead { margin-top: 3mm; font-size: 14pt; line-height: 1.5; color: #4a5d78; }
.cover .hero { width: 128mm; margin: 4mm 0 2mm; filter: drop-shadow(0 4mm 6mm rgba(29,102,221,.18)); }
.cbot { margin-top: auto; width: 100%; display: grid; grid-template-columns: 1fr 66mm; gap: 6mm; text-align: left; }
.toc { padding: 6mm 7mm; }
.toc h3 { font-size: 14pt; font-weight: 600; margin-bottom: 2.5mm; }
.toc ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 1.6mm; font-size: 11.5pt; }
.toc li { display: flex; align-items: center; gap: 3mm; }
.toc li .num { width: 7mm; height: 7mm; font-size: 10.5pt; }
.toc li em { margin-left: auto; font-style: normal; color: #627792; font-family: 'Kanit'; }
.cqr { padding: 6mm; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3.5mm; text-align: center; }
.cqr .qr { width: 44mm; }
.cqr b { font-family: 'Kanit'; font-weight: 600; font-size: 13pt; }
.cqr span { font-size: 10pt; color: #4a5d78; line-height: 1.35; }
/* หน้าใน */
.ph { position: absolute; top: 9mm; left: 14mm; right: 14mm; display: flex; justify-content: space-between; align-items: center; font-size: 9.5pt; }
.brand { display: inline-flex; align-items: center; gap: 2mm; font-family: 'Kanit'; font-weight: 600; font-size: 11pt; }
.brand img { width: 6.5mm; height: 6.5mm; }
.pf { position: absolute; bottom: 8mm; left: 14mm; right: 14mm; display: flex; justify-content: space-between; font-size: 9pt; color: #627792; }
.pn { font-family: 'Kanit'; font-weight: 500; color: #1d66dd; }
.body { position: absolute; top: 21mm; left: 14mm; right: 14mm; bottom: 16mm; display: flex; flex-direction: column; gap: 5mm; }
.sh .kick { font-family: 'Kanit'; font-weight: 500; font-size: 11pt; color: #1d66dd; }
.sh h2 { font-size: 26pt; font-weight: 600; line-height: 1.15; }
.sh p { margin-top: 1mm; font-size: 11pt; color: #4a5d78; }
.mark { display: inline-block; padding: 0 1.6mm; border-radius: 1.2mm; border: .5mm solid #ff8a00; color: #b25000; font-weight: 600; }
.grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4.5mm; }
.card { padding: 3mm; border-radius: 5mm; display: flex; flex-direction: column; }
.card.warn { background: rgba(255,247,236,.85); box-shadow: inset 0 0 0 .4mm rgba(255,149,0,.35), 0 4mm 10mm -5mm rgba(14,34,64,.2); }
.shot { margin: 0; border-radius: 3.5mm; overflow: hidden; background: #eaf1fc; box-shadow: 0 0 0 .25mm rgba(14,34,64,.08); }
.shot img { display: block; width: 100%; aspect-ratio: 786 / 920; object-fit: cover; }
.ct { padding: 3mm 1.5mm 1mm; }
.ctop { display: flex; align-items: center; gap: 2mm; }
.ctop .num { width: 7mm; height: 7mm; font-size: 10.5pt; }
.ctop small { font-size: 9pt; font-weight: 600; color: #1d66dd; background: rgba(29,102,221,.1); padding: .4mm 2.4mm; border-radius: 99mm; }
.warn .ctop small { color: #b25000; background: rgba(255,149,0,.16); }
.ctop small.print { color: #13806a; background: rgba(43,179,154,.14); }
.ct h3 { margin-top: 2mm; font-size: 11.5pt; font-weight: 600; line-height: 1.3; }
.ct p, .ct li { font-size: 9pt; line-height: 1.45; color: #4a5d78; }
.ct p { margin-top: 1mm; }
.ct ul { margin: 1.2mm 0 0; padding-left: 4mm; }
.shrow { display: flex; justify-content: space-between; align-items: flex-end; gap: 6mm; }
.note { flex: none; display: flex; align-items: center; gap: 3mm; padding: 3mm 4.5mm; font-size: 9.5pt; line-height: 1.4; border-radius: 5mm; }
.note img { width: 9mm; height: 9mm; }
/* หลังเบิกเสร็จ */
.tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; }
.tile { padding: 3.5mm; display: grid; grid-template-columns: 34mm 1fr; gap: 4mm; align-items: center; border-radius: 5mm; }
.tile .ct { padding: 0; }
.faq { display: grid; grid-template-columns: 1fr 1fr; gap: 3.5mm; }
.qa { padding: 3.5mm 4.5mm; border-radius: 4.5mm; }
.qa h3 { font-size: 11pt; font-weight: 600; display: flex; gap: 2mm; align-items: baseline; }
.qa h3::before { content: 'Q'; font-family: 'Kanit'; color: #1d66dd; }
.qa p { margin-top: 1mm; font-size: 9.5pt; line-height: 1.45; color: #4a5d78; }
.contact { display: grid; grid-template-columns: 18mm 1fr auto; gap: 5mm; align-items: center; padding: 5mm 6mm; border-radius: 6mm;
  background: linear-gradient(135deg, rgba(255,255,255,.85), rgba(232,241,255,.85)); }
.contact img { width: 18mm; }
.contact h3 { font-size: 15pt; font-weight: 600; }
.contact p { font-size: 10pt; color: #4a5d78; }
.contact .tel { font-family: 'Kanit'; font-weight: 600; font-size: 17pt; color: #fff; padding: 2mm 6mm; border-radius: 99mm;
  background: linear-gradient(180deg, #3d8bff, #1d66dd); box-shadow: inset 0 1px 1px rgba(255,255,255,.55), 0 2mm 4mm -2mm rgba(29,102,221,.7); }
.legend { display: flex; gap: 6mm; font-size: 10pt; color: #4a5d78; }
.legend span { display: inline-flex; align-items: center; gap: 1.6mm; }
</style></head><body>

<section class="page"><div class="mesh"></div><div class="dots"></div>
<div class="cover">
  <span class="pill"><i></i>${HOSPITAL} <span>· งานพัสดุ</span></span>
  <p class="kick2">คู่มือการใช้งาน</p>
  <h1><span>ระบบเบิกพัสดุ</span><span class="grad">ไม่ต้องเขียนใบเบิก</span></h1>
  <p class="lead">เลือกพัสดุ กรอกชื่อและแผนก แล้วรับ e-Ticket พร้อม QR ได้ทันที<br>ทำบนมือถือหรือคอมพิวเตอร์ก็ได้</p>
  <img class="hero" src="../docs/img/hero.webp" alt="">
  <div class="cbot">
    <div class="toc glass"><h3>ในคู่มือนี้</h3><ol>
      ${[['ขั้นตอนการเบิก', 2], ['หลังเบิกเสร็จ และคำถามที่พบบ่อย', 3], ['บันทึกและพิมพ์ใบเบิก · iPhone', 4], ['บันทึกและพิมพ์ใบเบิก · Android', 5], ['บันทึกและพิมพ์ใบเบิก · คอมพิวเตอร์', 6], ['สรุปขั้นตอนแบบย่อ', 7]]
        .map(([t, p], i) => `<li><span class="num">${i + 1}</span>${t}<em>หน้า ${p}</em></li>`).join('')}
    </ol></div>
    <div class="cqr glass"><div class="qr">${QR}</div><b>สแกนเพื่อเปิดเว็บ</b><span>ใช้กล้องมือถือสแกน<br>แล้วเริ่มเบิกได้ทันที</span></div>
  </div>
</div></section>

<section class="page"><div class="mesh"></div><div class="dots"></div><div class="inner">${head(2)}
  <div class="body">
    ${secHead('ส่วนที่ 1', 'ขั้นตอนการเบิก', 'ทำตามภาพทีละขั้น · <span class="mark">กรอบสีส้ม</span> ในภาพคือปุ่มหรือช่องที่ต้องกด')}
    <div class="grid3">${GUIDE.map((x) => card(x.img, x.warn ? '!' : ++stepNo, x.s, x.t, `<ul>${x.pts.map((p) => `<li>${p}</li>`).join('')}</ul>`, x.warn)).join('')}</div>
  </div></div></section>

<section class="page"><div class="mesh"></div><div class="dots"></div><div class="inner">${head(3)}
  <div class="body">
    ${secHead('ส่วนที่ 2', 'หลังเบิกเสร็จ', 'เก็บตั๋วไว้ แล้วนำไปรับของที่คลังพัสดุ')}
    <div class="tiles">${AFTER.map((x) => `<article class="tile glass">${shot(x.img)}<div class="ct"><div class="ctop"><small>${x.s}</small></div><h3>${x.t}</h3><p>${x.d}</p></div></article>`).join('')}</div>
    ${secHead('', 'คำถามที่พบบ่อย', '')}
    <div class="faq">${FAQ.map(([q, a]) => `<div class="qa glass"><h3>${q}</h3><p>${a}</p></div>`).join('')}</div>
    <div class="contact"><img src="../docs/img/bell.webp" alt=""><div><h3>ติดต่องานพัสดุ</h3><p>ของหมด ไม่แน่ใจ หรือมีปัญหาการเบิก สอบถามได้เลย (โทร หรือทัก LINE จากปุ่มในเว็บ)</p></div><span class="tel">${PHONE}</span></div>
  </div></div></section>

${SAVE.map(devPage).join('\n')}

<section class="page"><div class="mesh"></div><div class="dots"></div><div class="inner">${head(7)}
  <div class="body">
    ${secHead('สรุป', 'เบิกพัสดุใน <span class="grad">4 ขั้นตอน</span>', 'ติดไว้ใกล้คอมพิวเตอร์หรือจุดเบิกของแผนกได้')}
    <div class="sumlist">
      ${[
        ['img/box.webp', 'เลือกพัสดุ', 'เมนู <b>เบิกพัสดุ</b> → ค้นหาชื่อหรือรหัส → กด <b>เพิ่มลงใบเบิก</b> ปรับจำนวนด้วย − + (เลือกได้หลายรายการ) · ของหมดต้องโทร/ทัก LINE ถามก่อน'],
        ['img/clipboard.webp', 'กรอกชื่อและแผนก', 'ชื่อ-นามสกุลจริง <b>ภาษาไทย</b> เลือกแผนก แล้วกด <b>ยืนยันใบเบิก</b> (ครั้งต่อไประบบจำไว้ให้)'],
        ['img/chart.webp', 'ตรวจแล้วยืนยันเบิก', 'ตรวจรายการและจำนวนในใบสรุป ถูกต้องกด <b>ยืนยันเบิก</b> ต้องแก้กด <b>กลับไปแก้ไข</b>'],
        ['img/bell.webp', 'รับ e-Ticket และบันทึกไฟล์', 'ได้เลขที่ใบเบิกพร้อม QR · กด <b>บันทึกตั๋วลงแกลเลอรี่</b> และ <b>บันทึก/ดาวน์โหลด PDF</b> · แสดง QR ให้เจ้าหน้าที่ตอนรับของ'],
      ].map(([img, t, d], i) => `<div class="sum glass"><span class="num">${i + 1}</span><img src="../docs/${img}" alt=""><div><h3>${t}</h3><p>${d}</p></div></div>`).join('')}
    </div>
    <div class="cta2 glass"><div class="qr">${QR}</div><div><h3>สแกนเพื่อเริ่มเบิกพัสดุ</h3><p>ตั๋วหาย? เมนู <b>เช็คตั๋ว</b> ดูย้อนหลังได้ 90 วัน<br>มีปัญหา ติดต่องานพัสดุ โทร <b>${PHONE}</b></p></div></div>
  </div></div></section>
</body></html>`.replace('</style>', `
.sumlist { flex: 1; display: grid; grid-auto-rows: 1fr; gap: 4.5mm; }
.sum { display: grid; grid-template-columns: 10mm 24mm 1fr; gap: 5mm; align-items: center; padding: 5mm 6mm; border-radius: 6mm; }
.sum .num { width: 10mm; height: 10mm; font-size: 15pt; }
.sum img { width: 24mm; height: 24mm; object-fit: contain; }
.sum h3 { font-size: 18pt; font-weight: 600; }
.sum p { margin-top: 1.5mm; font-size: 12pt; line-height: 1.5; color: #4a5d78; }
.cta2 { display: grid; grid-template-columns: 46mm 1fr; gap: 7mm; align-items: center; padding: 6mm 7mm; border-radius: 6mm;
  background: linear-gradient(135deg, rgba(255,255,255,.85), rgba(232,241,255,.85)); }
.cta2 h3 { font-size: 20pt; font-weight: 600; }
.cta2 p { margin-top: 1.5mm; font-size: 11.5pt; line-height: 1.55; color: #4a5d78; }
</style>`);

// ข้อความไล่สี (background-clip: text) ตอนพิมพ์ PDF มีเส้นขอบบาง ๆ ติดมา จึงแปลงเป็น SVG ไล่สีก่อนพิมพ์
function gradToSvg() {
  const ctx = document.createElement('canvas').getContext('2d');
  document.querySelectorAll('.grad').forEach((el, i) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const text = el.textContent;
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const m = ctx.measureText(text);
    const asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent;
    const lh = cs.lineHeight === 'normal' ? asc + desc : parseFloat(cs.lineHeight);
    const block = cs.display !== 'inline';
    const top = parseFloat(cs.paddingTop) + (block ? (lh - asc - desc) / 2 : 0);
    const base = top + asc;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', r.width); svg.setAttribute('height', r.height);
    svg.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
    svg.style.cssText = `overflow:visible;display:${block ? 'block' : 'inline-block'};vertical-align:${-(r.height - base)}px`;
    svg.innerHTML = `<defs><linearGradient id="g${i}" x1="0" y1="0" x2="1" y2=".18"><stop offset="0" stop-color="#1d66dd"/><stop offset=".4" stop-color="#4b8ff6"/><stop offset="1" stop-color="#2bb39a"/></linearGradient></defs>`
      + `<text x="${r.width / 2}" y="${base}" text-anchor="middle" fill="url(#g${i})" style="font:${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily};letter-spacing:${cs.letterSpacing}"></text>`;
    svg.querySelector('text').textContent = text;
    el.replaceWith(svg);
  });
}

// PDF ทำจากภาพของแต่ละหน้า (300 dpi): เงาฟุ้งและชั้นโปร่งแสงแบบเวกเตอร์ แอปดู PDF บน iPhone วาดเพี้ยนเป็นกล่องสีเทา
// ภาพล้วนจึงเหมือนกันทุกโปรแกรม (ข้อความในไฟล์เลือก/คัดลอกไม่ได้)
const DPI = 300;
async function main() {
  fs.writeFileSync(path.join(OUT, 'poster.html'), poster);
  fs.writeFileSync(path.join(OUT, 'guide.html'), guide);
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: DPI / 96 });
  for (const name of ['poster', 'guide']) {
    await page.goto('file://' + path.join(OUT, `${name}.html`), { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(gradToSvg);
    const shots = [];
    for (const el of await page.$$('section.page')) {
      shots.push((await el.screenshot({ type: 'jpeg', quality: 90, animations: 'disabled' })).toString('base64'));
    }
    const html = `<!doctype html><html><head><style>@page{size:A4;margin:0}html,body{margin:0}
      img{display:block;width:210mm;height:297mm;page-break-after:always}img:last-child{page-break-after:auto}</style></head>
      <body>${shots.map((b) => `<img src="data:image/jpeg;base64,${b}">`).join('')}</body></html>`;
    await page.setContent(html, { waitUntil: 'load' });
    await page.pdf({ path: path.join(OUT, `${name}.pdf`), format: 'A4', printBackground: true, preferCSSPageSize: true });
    console.log('wrote', `${name}.pdf`, `(${shots.length} หน้า)`);
  }
  await browser.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
