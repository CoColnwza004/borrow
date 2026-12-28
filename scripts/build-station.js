// สร้าง docs/station/print-station.zip จากโฟลเดอร์ station/ (ปุ่ม "ดาวน์โหลดโปรแกรม" ในหน้าสแกนตั๋ว)
// แก้ไฟล์ใน station/ แล้วรัน node scripts/build-station.js ทุกครั้ง (npm test จะแจ้งถ้าลืม)
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const root = path.join(__dirname, '..');
const FILES = ['install-station.cmd', 'install-station.ps1', 'open-station.vbs', 'start-station.ps1', 'uninstall-station.cmd'];

// ไฟล์ .zip แบบง่าย: เวลาคงที่ จึงได้ไฟล์เดิมทุกครั้งถ้าเนื้อหาไม่เปลี่ยน · ขึ้นบรรทัดแบบ Windows (CRLF) เพราะ .cmd ต้องการ
function build() {
  const parts = [], central = [];
  let at = 0;
  for (const f of FILES) {
    const name = Buffer.from('print-station/' + f);
    const data = Buffer.from(fs.readFileSync(path.join(root, 'station', f), 'utf8').replace(/\r?\n/g, '\r\n'));
    const body = zlib.deflateRawSync(data, { level: 9 });
    const h = Buffer.alloc(26); // ส่วนที่เหมือนกันของหัวไฟล์และสารบัญ
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(0, 6); h.writeUInt16LE((46 << 9) | (12 << 5) | 27, 8);
    h.writeUInt32LE(zlib.crc32(data), 10); h.writeUInt32LE(body.length, 14); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(name.length, 22);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), h, name, body);
    const c = Buffer.alloc(14);
    c.writeUInt32LE(at, 10);
    central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, c, name);
    at += 4 + h.length + name.length + body.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0, 'latin1');
  end.writeUInt16LE(FILES.length, 8); end.writeUInt16LE(FILES.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}
const OUT = path.join(root, 'docs', 'station', 'print-station.zip');
if (require.main === module) {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, build());
  console.log('wrote docs/station/print-station.zip', fs.statSync(OUT).size, 'bytes');
}
module.exports = { build, OUT };
