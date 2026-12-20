// ตั้งค่าการเชื่อมข้อมูล
// - API_URL เว้นว่าง ''  = โหมดทดลอง ข้อมูลเก็บในเบราว์เซอร์เครื่องนี้เท่านั้น (PIN เจ้าหน้าที่: 1234)
// - ใส่ URL ของ Google Apps Script Web App (ลงท้ายด้วย /exec) = ใช้ข้อมูลพัสดุ/สต็อกจาก Google Sheets ร่วมกันทุกเครื่อง
// - HOSPITAL_NAME = ชื่อหน่วยงาน แสดงบนหน้าเบิกพัสดุและหัวกระดาษใบเบิก (PDF)
// - STAFF_NAME = ชื่อเจ้าหน้าที่พัสดุ แสดงในวงเล็บใต้ช่องลงชื่อ "เจ้าหน้าที่พัสดุ" ในใบเบิก (PDF)
// - PIN_LENGTH = จำนวนหลักของรหัสเจ้าหน้าที่พัสดุ (ต้องตรงกับ ADMIN_PIN ใน Apps Script) หน้าใส่รหัสตรวจเองเมื่อใส่ครบ
// - TEST_API_URL (ไม่บังคับ) = URL /exec ของ Google Sheet สำเนาสำหรับทดสอบ ใช้เฉพาะเว็บทดสอบ (ลิงก์ preview ของ Cloudflare)
//   เว้นว่าง = เว็บทดสอบใช้โหมดทดลอง (ข้อมูลอยู่ในเบราว์เซอร์ ไม่แตะชีตจริง)
// - SHEET_URL (ไม่บังคับ) = ลิงก์ Google Sheet สำหรับหน้า "Google Sheet" ของเจ้าหน้าที่
//   ปกติไม่ต้องใส่ Apps Script เวอร์ชันล่าสุดส่งลิงก์มาให้เอง (เฉพาะคนที่ใส่ PIN)
// - CONTACT_PHONE / CONTACT_LINE = เบอร์โทรและลิงก์ LINE ของเจ้าหน้าที่พัสดุ (ปุ่มติดต่อเมื่อจะเบิกของที่หมด/เหลือ 0)
// - PRINT_STATION = true เมื่อตั้งเครื่องพิมพ์ใบเบิก (หน้า #/print) ที่ห้องพัสดุแล้ว: หลังส่งใบเบิก ผู้เบิกเห็นว่าไม่ต้องบันทึก/พิมพ์ PDF
//   ให้ยื่นตั๋ว QR ที่เครื่องสแกนตอนมารับของแทน · false = แบบเดิม (เตือนให้บันทึก PDF)
window.APP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbw0c95cbwQj5lzBpDCA_eNfOwFUJKxbTviLZsTx4DdyjMGIVOm53V1ocgnSExfZuif20A/exec',
  HOSPITAL_NAME: 'โรงพยาบาลปากเกร็ด',
  STAFF_NAME: 'นางเสาวลักษณ์ ถาน้อย',
  PIN_LENGTH: 4,
  // กระดิ่งแจ้งเตือนของเจ้าหน้าที่พัสดุ: เตือนพัสดุที่จะหมดอายุภายในกี่เดือน
  EXPIRY_ALERT_MONTHS: 8,
  TEST_API_URL: '',
  CONTACT_PHONE: '081-734-5983',
  CONTACT_LINE: 'https://line.me/ti/p/XYP1hvxdqs',
  PRINT_STATION: false,
};
