// รวมไฟล์สำหรับ Google Apps Script เป็นไฟล์เดียว: docs/apps-script/AllInOne.gs
// ผู้ใช้วางไฟล์นี้ไฟล์เดียวแทนการวาง Code.gs + Core + SeedData แยกกัน
// รัน: npm run build:gs
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const parts = [
  ['Code.gs (ตัวเชื่อม Google Sheets — แก้ ADMIN_PIN ได้ที่นี่)', 'docs/apps-script/Code.gs'],
  ['Line.gs (แจ้งเตือนผ่าน LINE OA)', 'docs/apps-script/Line.gs'],
  ['Scan.gs (สแกนใบส่งของด้วย AI — ตั้ง CLAUDE_API_KEY ในคุณสมบัติของสคริปต์)', 'docs/apps-script/Scan.gs'],
  ['Core (กฎการเบิก/ยืมและการตัดสต็อก) — จาก docs/core.js', 'docs/core.js'],
  ['SeedData (รายการพัสดุและแผนกตั้งต้น) — จาก docs/seed-data.js', 'docs/seed-data.js'],
  ['Report2569 (ราคาตามรายงานบัญชีวัสดุ 2569 + รายชื่อบริษัท) — จาก docs/apps-script/report-2569.js', 'docs/apps-script/report-2569.js'],
];

// รูป Rich menu (scripts/build-richmenu.js) ฝังเป็น base64 แบ่งบรรทัดละ 1,000 ตัวอักษร ให้ตัวแก้ไขของ Apps Script เปิดไม่หน่วง
function richMenuPart() {
  const b64 = fs.readFileSync(path.join(root, 'docs/apps-script/richmenu.jpg')).toString('base64');
  const rows = b64.match(/.{1,1000}/g).map((r) => `  '${r}',`).join('\n');
  return `\n// ==================== RichMenuImage (รูปเมนู LINE OA สำหรับ setupRichMenu) — จาก docs/apps-script/richmenu.jpg ====================\n\n` +
    `var LINE_RICHMENU_JPG = [\n${rows}\n];\n`;
}

function build() {
  const header = `/**
 * ระบบเบิก-ยืมพัสดุ — ไฟล์รวมสำหรับ Google Apps Script (ไฟล์เดียวจบ)
 * ไฟล์นี้สร้างอัตโนมัติด้วย npm run build:gs ห้ามแก้ตรงนี้ ให้แก้ไฟล์ต้นฉบับใน docs/ แล้ว build ใหม่
 *
 * วิธีใช้: ใน Apps Script ให้มีไฟล์ Code.gs ไฟล์เดียว ลบเนื้อหาเดิมทั้งหมด แล้ววางไฟล์นี้ทั้งไฟล์
 * จากนั้นแก้ ADMIN_PIN ด้านล่าง (หรือตั้งใน คุณสมบัติของสคริปต์) กดบันทึก แล้วเรียกใช้ฟังก์ชัน setup
 */
`;
  const body = parts.map(([title, file]) =>
    `\n// ==================== ${title} ====================\n\n` + fs.readFileSync(path.join(root, file), 'utf8').trimEnd() + '\n').join('');
  return header + body + richMenuPart();
}

if (require.main === module) {
  const out = path.join(root, 'docs/apps-script/AllInOne.gs');
  fs.writeFileSync(out, build());
  console.log('wrote', path.relative(root, out), fs.statSync(out).size, 'bytes');
}
module.exports = { build };
