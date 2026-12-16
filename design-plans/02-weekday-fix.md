# แก้วันในสัปดาห์บนหน้ามือถือให้ตรงกับวันพุธที่ 16 ธ.ค. 2569

Written against: repo `cocolnwza004/borrow` commit `655aedb` (canvas ไม่ได้อยู่ใน git) · canvas artifact `6dbb1fa3-1170-4c88-b621-58b5ef32497d` version `1797441294-ab7e`

## Evidence chain

- Surface: canvas artifact "ระบบเบิกพัสดุ แบบ 3D" (slug `6dbb1fa3-1170-4c88-b621-58b5ef32497d`)
- Problem:
  - `project/Phone.dc.html` บรรทัด 96 เขียน "วันนี้ · พฤหัสบดี 16 ธ.ค."
  - `project/PhoneStaff.dc.html` บรรทัด 57 เขียน "พฤ 16 ธ.ค. · 10:48"
  - แต่ `project/Dashboard.dc.html` บรรทัด 93 เขียน "วันพุธที่ 16 ธันวาคม 2569 · 10:48 น." ข้อมูลตัวอย่างจึงขัดกันเอง
- Design evidence: 16 ธันวาคม 2026 (พ.ศ. 2569) ตรงกับวันพุธ ตรวจได้ด้วย `python3 -c "import datetime;print(datetime.date(2026,12,16).strftime('%A'))"` ซึ่งได้ผล `Wednesday`
- Owner: ข้อความในไฟล์ `.dc.html` สองไฟล์ข้างบน
- Scope and affected surfaces: `project/Phone.dc.html`, `project/PhoneStaff.dc.html`
- Uncertainty: none

## Design decision

ให้ทุกจอใช้วันเดียวกับ Dashboard คือวันพุธ ตัวย่อวันพุธในภาษาไทยคือ "พ."

## Reuse

- Exemplar: `project/Dashboard.dc.html` บรรทัด 93

## Changes

1. `project/Phone.dc.html` บรรทัด 96
   - Change: แก้ "พฤหัสบดี 16 ธ.ค." เป็น "พุธ 16 ธ.ค."
   - Preserve: ข้อความอื่นและสไตล์
   - Verify: การ์ด "พร้อมเบิก" แสดง "วันนี้ · พุธ 16 ธ.ค."
2. `project/PhoneStaff.dc.html` บรรทัด 57
   - Change: แก้ "พฤ 16 ธ.ค." เป็น "พ. 16 ธ.ค."
   - Preserve: เวลา 10:48
   - Verify: หัวจอเจ้าหน้าที่แสดง "พ. 16 ธ.ค. · 10:48" ในบรรทัดเดียว

## Scope

- Inherit: 2 จอข้างบน
- Verify: `grep -n -E "พฤหัส|พฤ " project/*.dc.html` ต้องไม่เหลือผลลัพธ์
- Exclude: เวลา ตัวเลข และข้อมูลตัวอย่างอื่น รวมถึงแอปจริงใน `docs/`

## Validation

- Product: วันที่ในทุกจอตรงกัน
- Interface: ตรวจ Phone และ PhoneStaff ว่าข้อความไม่ขึ้นบรรทัดใหม่
- System: ไม่มีวันในสัปดาห์อื่นหลงเหลือ
- Repository:
  - คำสั่ง `grep -c "พุธ" project/Phone.dc.html` → 1
  - คำสั่ง `grep -c "พ. 16 ธ.ค." project/PhoneStaff.dc.html` → 1

วิธีแก้: ใช้ `edit_version` กับ artifact โดยใส่ `path` เป็นชื่อไฟล์, `base_version` เป็น version ล่าสุดจาก `list_files` และ `old_text` / `new_text` ตามข้อความข้างบน

## Stop conditions

- หยุดถ้าข้อความเดิมหาไม่เจอหรือเจอมากกว่าหนึ่งที่ในไฟล์ ให้อ่านไฟล์ใหม่ก่อน

## Design documentation

- After acceptance and validation: none
