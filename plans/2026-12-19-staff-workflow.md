# แผน: ใบเบิกของฉัน · ตั๋ว QR สแกนแล้วพิมพ์ใบเบิก · เมนูเจ้าหน้าที่ใหม่

> **สำหรับผู้ลงมือทำ:** ทำทีละ task ตามลำดับ ติ๊ก `- [ ]` เมื่อเสร็จแต่ละขั้น · ส่วน A → B → C (B ใช้คอลัมน์และรหัสลับจาก A, C ใช้สถานะจาก A และ B)
> แต่ละส่วนขึ้นเว็บจริงแยกกันได้

**เป้าหมาย:** ผู้เบิกดูสถานะใบเบิกได้เอง และไม่ต้องบันทึกหรือพิมพ์ PDF มาถึงห้องพัสดุแล้วยื่นตั๋ว QR ในมือถือให้เครื่องสแกนไร้สายที่เคาน์เตอร์ ใบเบิกพิมพ์ออกที่คอมในห้องพัสดุทันที เจ้าหน้าที่ได้หน้า "งานวันนี้" และเมนูที่แบ่งตามงาน

**แนวทาง:** กฎทั้งหมดอยู่ใน `docs/core.js` (`BorrowCore`) ซึ่งรันทั้งใน Apps Script และในเบราว์เซอร์ (โหมดทดลอง) จึงทดสอบด้วย `node --test` ได้
ฝั่ง Apps Script (`docs/apps-script/Code.gs`) เพิ่มแค่ทางเรียกแบบอ่านอย่างเดียวและการสร้างรหัสลับ ส่วนหน้าเว็บ (`docs/app.js`, `docs/pdf.js`, `docs/styles.css`) เพิ่มหน้าใหม่ 3 หน้า: `#/mine` `#/print` `#/today`
เครื่องสแกนเป็นแบบไร้สาย 2.4 GHz มีตัวรับสัญญาณ USB เสียบที่คอมในห้องพัสดุ (คอมเครื่องนี้มีเน็ตผ่านสาย LAN และต่อปริ้นเตอร์ USB) คอมมองเครื่องสแกนเป็นคีย์บอร์ด

**เครื่องมือ:** JavaScript ล้วน (ไม่มี build) · Google Apps Script + Google Sheets · html2pdf.js (มีอยู่แล้วใน `docs/vendor/`) · qrcode-generator 2.0.4 (MIT, เพิ่มใหม่) · ทดสอบด้วย `node:test` และ Playwright

**ที่มา (spec):** บทสนทนาวันที่ 16–20 ธ.ค. 2569 สรุปเป็นข้อกำหนดด้านล่าง

## ข้อกำหนด (สรุปจากที่ตกลงกัน)

1. **ใบเบิกของฉัน:** จำใบเบิกตามเครื่องที่ส่ง (เลขที่ใบ + รหัสลับ) และค้นด้วย **เลขที่ใบเบิก + นามสกุล** ได้ถ้าเปลี่ยนเครื่อง · แสดงเฉพาะใบใน 30 วันล่าสุด
   สถานะ: ส่งแล้ว → กำลังจัด → พร้อมรับ → มาถึงห้องพัสดุแล้ว (สแกนตั๋ว) → รับของแล้ว
2. **เจ้าหน้าที่เปลี่ยนสถานะ:** ปุ่ม "เริ่มจัด" และ "พร้อมรับ" (ส่วน "รับของแล้ว" ใช้ติ๊ก `markReceived` เดิม)
3. **ตั๋ว QR:** ใน QR มีแค่ `เลขที่ใบเบิก.รหัสลับ` (เช่น `WD69-012.k7f3q9xa2m4p`) ไม่มีข้อมูลใบเบิก ข้อมูลดึงจากระบบตอนสแกนเสมอ (ได้ฉบับล่าสุดหลังแก้ไข และปลอมตั๋วไม่ได้)
   ตั๋วอยู่ในป๊อปอัปหลังส่งใบเบิกและในหน้าใบเบิกของฉัน แสดงเต็มจอ พื้นขาว จุดใหญ่
4. **เครื่องพิมพ์ใบเบิก (`#/print`):** เปิดค้างบนคอมห้องพัสดุ รับการสแกนจากเครื่องสแกนไร้สาย ตรวจรหัสลับ แล้วพิมพ์ใบเบิกทันที (Chrome `--kiosk-printing` = ไม่มีหน้าต่างยืนยัน)
   บันทึกเวลาที่ผู้เบิกมาถึง มีเสียงแจ้งเจ้าหน้าที่ มีช่องพิมพ์เลขที่เองเมื่อสแกนไม่ติด · โหมดเสริม (ปิดไว้ตั้งต้น): พิมพ์ใบใหม่ทุกใบอัตโนมัติ
   ต้องอ่านการสแกนได้ถูกแม้ Windows ตั้งแป้นพิมพ์เป็นภาษาไทย และต้องเตือนเมื่อหน้าต่างนี้ไม่ได้อยู่ด้านหน้า
5. **ปุ่ม "พิมพ์" ตรง ๆ** บนคอม (สำหรับแผนกที่กรอกบนคอมที่ต่อปริ้นเตอร์) นอกจากปุ่มดาวน์โหลด PDF
6. **เมนูเจ้าหน้าที่ 8 → 6:** งานวันนี้ · เบิกพัสดุ · พัสดุคงเหลือ · ประวัติ · รายงาน (+ภาพรวม สถิติ งบ) · ตั้งค่า (+บริษัท Google Sheet)
   ปุ่ม "รับพัสดุเข้า" อยู่ที่หน้าพัสดุคงเหลือด้วย · กระดิ่งนับเฉพาะเรื่องด่วน · ชื่อในป๊อปอัปเข้าสู่ระบบตรงกับเมนู
7. **หน้าแรกของผู้เบิกบนมือถือ:** ปุ่มเบิกพัสดุอยู่บนสุด แถบวิธีใช้ย่อลง
8. **ไม่ทำรอบนี้:** โหมดออฟไลน์ (คอมห้องพัสดุมีเน็ต) · สแกนด้วยกล้อง webcam (ใช้เครื่องสแกนแทน จึงไม่ต้องเปิดสิทธิ์กล้อง)

## ข้อบังคับทั้งโปรเจกต์

- `docs/core.js`, `docs/apps-script/*.gs` เขียนแบบ ES5 ตามไฟล์เดิม (`var`, `function`, ไม่มี arrow function / template string) เพราะวางใน Apps Script และรันในเบราว์เซอร์ทุกรุ่น
- แก้ `Code.gs` / `Line.gs` / `core.js` แล้วต้องรัน `npm run build:gs` ทุกครั้ง (สร้าง `docs/apps-script/AllInOne.gs` ใหม่) และ commit ไฟล์นั้นด้วย
- **ห้ามทดสอบบนเครื่องกับ `API_URL` จริง** (ใน `docs/config.js` เป็นชีตจริงของโรงพยาบาล) ทดสอบหน้าเว็บด้วยโหมดทดลองเท่านั้น (ดู "วิธีเปิดโหมดทดลอง" ท้ายไฟล์)
- คอลัมน์ใหม่ของใบเบิก **ต่อท้าย** `TABLES.requests` เท่านั้น ห้ามแทรกกลาง และเพิ่มทั้งหมดใน Task A1 ครั้งเดียว (เปลี่ยนหัวคอลัมน์ = เขียนแท็บใหม่ทั้งแท็บ)
- **ห้ามใช้คอลัมน์ `status`** เก็บสถานะใหม่: `normalize()` ใน `core.js` ตั้ง `r.status = 'issued'` ทุกครั้งที่โหลด
- ผู้ใช้ทั่วไป (ไม่มี PIN) ต้องไม่ได้รับชื่อผู้เบิกของคนอื่น: คำสั่งสาธารณะใหม่ตอบกลับเฉพาะเลขที่ วันที่ แผนก จำนวนรายการ สถานะ (และรหัสลับเฉพาะเมื่อยืนยันนามสกุลถูก)
- **ห้ามเปลี่ยน Content-Security-Policy / Permissions-Policy ใน `netlify.toml`** การพิมพ์ใช้หน้าเว็บหลักพิมพ์รูปหน้ากระดาษเอง (ไม่ใช้ iframe หรือตัวเปิด PDF) จึงไม่ต้องแก้
- หน้าเว็บต้องรับมือ Apps Script รุ่นเก่า: ถ้าได้ error `ไม่รู้จักคำสั่ง …` ให้แสดงข้อความบอกเจ้าหน้าที่ให้วาง AllInOne.gs ใหม่ ห้ามหน้าพัง
- ข้อความบนหน้าจอเป็นภาษาไทย · `npm test` ต้องผ่านก่อน commit ทุกครั้ง
- งานอยู่ที่ branch `claude/busy-ride-i0lcp1` · เว็บจริงอัปเดตเมื่อรวมเข้า branch หลักเท่านั้น

## จุดที่ต้องระวัง (Review Focus)

1. **คอมห้องพัสดุตั้งแป้นพิมพ์ภาษาไทย:** เครื่องสแกนส่ง `WD69-012` แต่หน้าเว็บได้ตัวอักษรไทย ต้องอ่านจากปุ่มที่กด (`KeyboardEvent.code`) ไม่ใช่ตัวอักษร (`key`) (เทสต์ใน Task B2)
2. **หน้าต่าง `#/print` ไม่ได้อยู่ด้านหน้า:** การสแกนไปลงโปรแกรมอื่น ต้องขึ้นจอแดงและมีเสียงเตือนเป็นระยะ ไม่เงียบ (Task B4)
3. **สแกนตั๋วเดิมซ้ำ:** สแกนซ้ำภายใน 60 วินาทีต้องไม่พิมพ์ซ้ำ · ใบที่รับของไปแล้วต้องขึ้น "รับของไปแล้วเมื่อ …" และไม่พิมพ์ (Task B2, B4)
4. **ตั๋วของใบเก่า / ใบที่ถูกรวม / เปลี่ยนเครื่อง:** ใบที่ส่งก่อนมีระบบนี้ไม่มีรหัสลับ (ค้นด้วยเลขที่ + นามสกุลได้ แต่ไม่มีตั๋ว เจ้าหน้าที่พิมพ์เลขที่เองได้) · ตั๋วของใบที่ถูกรวมต้องพิมพ์ใบหลักที่รวมเข้าไป · ค้นเจอบนเครื่องใหม่ต้องได้ตั๋วด้วย (Task A2, B2)
5. **คอมห้องพัสดุรีสตาร์ต หรือรหัสเจ้าหน้าที่หลุด:** (PIN อยู่ใน sessionStorage) ต้องขึ้นจอให้เข้าสู่ระบบใหม่ ไม่หยุดรับการสแกนไปเงียบ ๆ · โหมดพิมพ์ทุกใบต้องไม่พิมพ์ใบย้อนหลังทั้งหมด (Task B2, B4)

---

## ส่วน A: ใบเบิกของฉัน + สถานะใบเบิก

### Task A1: คอลัมน์ใหม่ รหัสลับ และคำสั่งเปลี่ยนสถานะ

**ไฟล์:**
- แก้: `docs/core.js`
- ทดสอบ: `test/core.test.js`

**Interfaces:**
- สร้าง: คอลัมน์ `TABLES.requests` ต่อท้าย `'token', 'prep', 'prep_at', 'prep_by', 'printed_at', 'arrived_at'`
- สร้าง: `BorrowCore.STAGE = { sent: 'ส่งแล้ว', printed: 'ห้องพัสดุได้รับใบแล้ว', preparing: 'กำลังจัด', ready: 'พร้อมรับ', arrived: 'มาถึงห้องพัสดุแล้ว', received: 'รับของแล้ว' }`
- สร้าง: `BorrowCore.requestStage(r) -> { stage: string, at: string }` ลำดับความสำคัญ: `received_at` → `arrived_at` → `prep === 'ready'` → `prep === 'preparing'` → `printed_at` → `sent` (`at` = `created_at`)
- สร้าง: action `setStage` `{ ids: number[], stage: 'preparing' | 'ready' | '' }` (เจ้าหน้าที่) → ตั้ง `prep`, `prep_at`, `prep_by = ctx.user` · คืนจำนวนใบ
- สร้าง: action `markPrinted` `{ ids: number[], printed?: boolean }` (เจ้าหน้าที่) → `printed_at = stamp(now)` ถ้ายังว่าง · `printed: false` = ล้าง (ให้กลับเข้าคิวพิมพ์)
- แก้: `run()` ส่ง `token: str(ctx.token)` ต่อใน ctx · `createRequest` ตั้ง `r.token = ctx.token || randomToken()`
  `randomToken()` = ตัวพิมพ์เล็ก a–z และ 0–9 ยาว 12 ตัวด้วย `Math.random` (สั้นเพื่อให้ QR จุดใหญ่ สแกนง่าย)

- [ ] **ขั้น 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```js
test('core: requests get a secret token and a preparation stage', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, { now: new Date('2026-12-19T09:00:00'), token: 'tok123abc456' });
  const r = db.requests.find((x) => x.id === id);
  assert.equal(r.token, 'tok123abc456');
  assert.deepEqual(Core.requestStage(r), { stage: 'sent', at: r.created_at });
  const id2 = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, { now: new Date() });
  assert.match(db.requests.find((x) => x.id === id2).token, /^[a-z0-9]{12}$/, 'ไม่มี token จากผู้เรียก = สุ่มให้เอง');
  Core.run(db, 'markPrinted', { ids: [id] }, { ...admin, now: new Date('2026-12-19T09:01:00') });
  assert.equal(Core.requestStage(r).stage, 'printed');
  Core.run(db, 'setStage', { ids: [id], stage: 'preparing' }, { ...admin, user: 'สมศรี', now: new Date('2026-12-19T09:05:00') });
  assert.deepEqual([r.prep, r.prep_at, r.prep_by], ['preparing', '2026-12-19 09:05:00', 'สมศรี']);
  Core.run(db, 'setStage', { ids: [id], stage: 'ready' }, { ...admin, now: new Date() });
  assert.equal(Core.requestStage(r).stage, 'ready');
  r.arrived_at = '2026-12-19 10:00:00';
  assert.equal(Core.requestStage(r).stage, 'arrived');
  Core.run(db, 'markReceived', { id }, { ...admin, now: new Date() });
  assert.equal(Core.requestStage(r).stage, 'received');
  assert.throws(() => Core.run(db, 'setStage', { ids: [id], stage: 'ready' }, user), /PIN/);
  assert.throws(() => Core.run(db, 'setStage', { ids: [id], stage: 'done' }, admin), /สถานะ/);
  assert.equal(Core.normalize(db).requests.find((x) => x.id === id).prep, 'ready', 'normalize ไม่ล้างสถานะใหม่');
});
```

- [ ] **ขั้น 2: รัน `npm test` ต้องไม่ผ่าน** (`Core.requestStage is not a function`)
- [ ] **ขั้น 3: ทำตาม Interfaces ข้างบน** · เพิ่ม `'setStage', 'markPrinted'` ใน `ADMIN_ACTIONS` · export `STAGE`, `requestStage` ในบรรทัด `return { … }` ท้าย `core.js` · ตรวจว่า `normalize()` เติม `''` ให้คอลัมน์ใหม่ของแถวเก่า
- [ ] **ขั้น 4: รัน `npm test` ต้องผ่านทั้งหมด**
- [ ] **ขั้น 5: Commit** `git add docs/core.js test/core.test.js && git commit -m "Request stages and a secret token per request"`

### Task A2: คำสั่งสาธารณะ `myRequests`

**ไฟล์:**
- แก้: `docs/core.js`
- ทดสอบ: `test/core.test.js`

**Interfaces:**
- ใช้: `requestStage`, `STAGE` จาก A1
- สร้าง: `BorrowCore.myRequests(db, payload, now) -> MyRow[]` (ฟังก์ชันอ่านอย่างเดียว **ไม่ใช่** action ใน `run`)
  - `payload.keys = [{ request_no, token }]` (สูงสุด 20 รายการ ที่เกินตัดทิ้ง) — ตรงทั้งเลขที่และ token จึงตอบ
  - `payload.lookup = { request_no, last_name }` — นามสกุล = คำสุดท้ายของ `borrower_name` (ตัดช่องว่างหัวท้าย รวมช่องว่างซ้ำ) · ตรงแล้ว **แถวที่ได้มี `token` ด้วย** ให้เครื่องใหม่จำไว้และแสดงตั๋วได้ (ใบเก่าที่ไม่มีรหัสลับ = `token: ''`)
  - `MyRow = { request_no, created_at, department, item_count, stage, stage_label, stage_at, merged_into }` (+ `token` เฉพาะแบบ lookup)
  - ไม่เจอ: `{ request_no, stage: 'missing' }` · ถูกรวม: `{ request_no, stage: 'merged', merged_into }`
  - เลขที่ของใบที่ถูกรวมถูกนำกลับมาใช้กับใบใหม่ได้ จึงต้องเทียบ token (หรือนามสกุล) ก่อน ไม่ตรงค่อยดู `merged_from` ของใบอื่น ไม่เจอทั้งคู่ = `missing`
  - ตัดใบที่ `created_at` เก่ากว่า 30 วันจาก `now` ออก · token ผิด = ตอบ `missing` (ไม่บอกว่ามีใบนี้)

- [ ] **ขั้น 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```js
test('core: myRequests answers status only, by token or by request number + last name', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const now = new Date('2026-12-19T10:00:00');
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }, { item_id: 2, qty: 1 }] }, { now, token: 't1t1t1t1t1t1' });
  const r = db.requests.find((x) => x.id === id);
  const [row] = Core.myRequests(db, { keys: [{ request_no: r.request_no, token: 't1t1t1t1t1t1' }] }, now);
  assert.deepEqual(row, { request_no: r.request_no, created_at: r.created_at, department: 'งานธุรการ', item_count: 2, stage: 'sent', stage_label: 'ส่งแล้ว', stage_at: r.created_at, merged_into: '' });
  assert.equal(JSON.stringify(row).includes('สมชาย'), false, 'ห้ามส่งชื่อผู้เบิก');
  assert.equal(Core.myRequests(db, { keys: [{ request_no: r.request_no, token: 'wrong' }] }, now)[0].stage, 'missing');
  const [found] = Core.myRequests(db, { lookup: { request_no: r.request_no, last_name: '  ใจดี ' } }, now);
  assert.deepEqual([found.stage, found.token], ['sent', 't1t1t1t1t1t1'], 'ค้นเจอบนเครื่องใหม่ = ได้ตั๋วด้วย');
  assert.equal(Core.myRequests(db, { lookup: { request_no: r.request_no, last_name: 'ใจร้าย' } }, now)[0].stage, 'missing');
  r.token = ''; // ใบที่ส่งก่อนมีระบบนี้
  assert.equal(Core.myRequests(db, { lookup: { request_no: r.request_no, last_name: 'ใจดี' } }, now)[0].stage, 'sent');
  r.token = 't1t1t1t1t1t1';
  assert.equal(Core.myRequests(db, { keys: [{ request_no: r.request_no, token: 't1t1t1t1t1t1' }] }, new Date('2027-01-30T10:00:00'))[0].stage, 'missing', 'เกิน 30 วัน');
  assert.equal(Core.myRequests(db, { keys: Array.from({ length: 25 }, () => ({ request_no: 'x', token: 'y' })) }, now).length, 20);
});

test('core: myRequests tells a merged slip which slip it went into', () => {
  // สร้าง 2 ใบแผนกเดียวกัน ใช้ mergeRequests (ดูเทสต์ "รวมใบเบิก" เดิมใน test/core.test.js สำหรับ payload)
  // แล้วถามด้วย token ของใบที่ถูกรวม → { stage: 'merged', merged_into: <เลขที่ใบหลัก> }
  // จากนั้นสร้างใบใหม่ที่ได้เลขที่ว่างนั้นกลับมาใช้ → ถามด้วย token เดิมยังต้องได้ 'merged' ไม่ใช่ข้อมูลของใบใหม่
});
```

- [ ] **ขั้น 2: รัน `npm test` ต้องไม่ผ่าน** · เติมเทสต์ merged ให้ครบโดยใช้ payload ของ `mergeRequests` จากเทสต์เดิม
- [ ] **ขั้น 3: เขียน `myRequests(db, payload, now)` ใน `core.js` แล้ว export**
- [ ] **ขั้น 4: รัน `npm test` ต้องผ่านทั้งหมด**
- [ ] **ขั้น 5: Commit** `git commit -am "myRequests: public status lookup without names"`

### Task A3: Apps Script ตอบ `myRequests` แบบอ่านอย่างเดียว และสร้างรหัสลับ

**ไฟล์:**
- แก้: `docs/apps-script/Code.gs` (ฟังก์ชัน `handle_`), สร้างใหม่ `docs/apps-script/AllInOne.gs` ด้วย `npm run build:gs`
- ทดสอบ: `test/core.test.js` (ใช้ `mockAppsScript()` แบบเทสต์ "public load reads only …")

**Interfaces:**
- ใช้: `BorrowCore.myRequests` จาก A2
- สร้าง: `POST { action: 'myRequests', payload }` → `{ ok: true, result: MyRow[] }` **ไม่มี** `state` · ไม่เข้าคิว (ไม่ใช้ `LockService`) · อ่านเฉพาะแท็บ `requests`, `request_items`
- แก้: ทุกคำสั่งที่บันทึก ส่ง `token` ใน ctx ของ `BorrowCore.run` = 12 ตัวแรกของ `Utilities.getUuid()` ที่ตัด `-` ออก (ตัวพิมพ์เล็ก)

- [ ] **ขั้น 1: เขียนเทสต์ที่ยังไม่ผ่าน** — ชื่อ `'Apps Script: myRequests reads only the request tabs and never returns state'`
  ส่ง `createRequest` → อ่าน `made.state.requests[0].token` (ต้องตรง `/^[a-z0-9]{12}$/`) → ส่ง `myRequests` ด้วย keys นั้น
  ตรวจ: `res.result[0].stage === 'sent'`, `res.state === undefined`, แท็บที่ถูกอ่านมีแค่แท็บประวัติการเบิกและแท็บรายการของใบเบิก (ดูชื่อจริงใน `SHEET_NAMES`)
  (mock ต้องมี `Utilities.getUuid` ถ้ายังไม่มี ให้เพิ่มใน `mockAppsScript()`)
- [ ] **ขั้น 2: รัน `npm test` ต้องไม่ผ่าน**
- [ ] **ขั้น 3: แก้ `handle_`:** ถ้า `body.action === 'myRequests'` → `loadDb_(['requests', 'request_items'])` → `json_({ ok: true, result: BorrowCore.myRequests(db, body.payload || {}, new Date()) })` ก่อนถึงส่วนเข้าคิว
- [ ] **ขั้น 4: `npm run build:gs` แล้ว `npm test` ต้องผ่านทั้งหมด**
- [ ] **ขั้น 5: Commit** `git add docs/apps-script test && git commit -m "Apps Script: read-only myRequests and request tokens"`

### Task A4: หน้า "ใบเบิกของฉัน" (`#/mine`)

**ไฟล์:**
- แก้: `docs/app.js`, `README.md`

**Interfaces:**
- ใช้: `myRequests` (A2/A3), `STAGE`
- สร้าง: `MINE_KEY = 'my-requests'` ใน localStorage = `[{ request_no, token, at }]` เก็บล่าสุด 30 ใบ ใบใหม่อยู่บน
- สร้าง: `rememberMine(request_no, token)` เรียกหลัง `createRequest` สำเร็จ (ใน flow ส่งใบเบิก ก่อน `showSuccess`) และหลังค้นด้วยเลขที่ + นามสกุลเจอ · ไม่เก็บถ้าเจ้าหน้าที่ลงย้อนหลัง
- สร้าง: `store.query(action, payload) -> result` ไม่แตะ `state.db` · โหมดทดลองเรียก `BorrowCore.myRequests(demoDb, payload, new Date())`
- สร้าง: route `mine: { title: 'ใบเบิกของฉัน', render: renderMine }` (ไม่ต้อง PIN) และเพิ่มในเมนู `pub` ของ `renderNav()` ต่อจาก "เบิกพัสดุ"

- [ ] **ขั้น 1: `renderMine(page)`** แสดงการ์ดต่อใบ: เลขที่ · วันเวลา · แผนก · จำนวนรายการ · แถบสถานะ (ส่งแล้ว → กำลังจัด → พร้อมรับ → มาถึงแล้ว → รับของแล้ว ขั้นปัจจุบันเน้นสี `ready` สีเขียว "พร้อมรับ มารับได้เลย")
  `missing` = "ไม่พบใบนี้ (อาจถูกลบ)" พร้อมปุ่มลบออกจากเครื่อง · `merged` = "ถูกรวมเข้าใบ {merged_into}"
  ปุ่ม "แสดงตั๋ว" ต่อใบ (ใช้ใน Task B3 ตอนนี้ยังไม่ต้องทำ)
  ด้านล่าง: ฟอร์ม "เปลี่ยนเครื่อง? ค้นด้วยเลขที่ใบเบิก + นามสกุล" · ปุ่มรีเฟรช + รีเฟรชเองทุก 60 วินาทีเมื่อเปิดหน้าอยู่
  ไม่มีใบในเครื่อง = ข้อความว่าง + ปุ่ม "เบิกพัสดุ"
- [ ] **ขั้น 2:** error `ไม่รู้จักคำสั่ง` → แสดง "ระบบยังไม่รองรับการดูสถานะ (เจ้าหน้าที่ต้องอัปเดต Apps Script)" แทนหน้าพัง
- [ ] **ขั้น 3:** ใน `showSuccess` เพิ่มปุ่ม "ดูสถานะใบเบิก" ไป `#/mine`
- [ ] **ขั้น 4: ตรวจในโหมดทดลอง** (iPhone 13 ใน Playwright): ส่งใบเบิก → เปิด `#/mine` เห็นใบ สถานะ "ส่งแล้ว" → เข้าโหมดเจ้าหน้าที่ (admin / 1234) ตั้ง "พร้อมรับ" ผ่าน console `store.act('setStage', …)` → ออก → `#/mine` เห็น "พร้อมรับ" · ล้าง `my-requests` ใน localStorage แล้วค้นด้วยเลขที่ + นามสกุล → ใบกลับมาในรายการ · `npm test` ผ่าน
- [ ] **ขั้น 5:** README ส่วน "ความสามารถ" เพิ่มหัวข้อ **ใบเบิกของฉัน** (จำตามเครื่อง + ค้นด้วยเลขที่และนามสกุล · ต้องวาง AllInOne.gs ใหม่และ Deploy → New version)
- [ ] **ขั้น 6: Commit** `git commit -am "My requests page: status by device, lookup by number + last name"`

### Task A5: ปุ่มสถานะของเจ้าหน้าที่

**ไฟล์:**
- แก้: `docs/app.js` (`renderRequests`, หน้ารายละเอียดใบเบิกที่มี `#rq-pdf`)

**Interfaces:**
- ใช้: `setStage`, `requestStage`, `STAGE`

- [ ] **ขั้น 1:** หน้ารายละเอียดใบเบิก: ปุ่ม "เริ่มจัด" / "พร้อมรับ" / "ยกเลิกสถานะ" ตามสถานะปัจจุบัน เรียก `store.act('setStage', { ids: [r.id], stage }, { quiet: true })` แบบเดียวกับ `setReceived()` (เปลี่ยนบนจอทันที บันทึกเบื้องหลัง)
- [ ] **ขั้น 2:** รายการใน `renderRequests`: ป้ายสถานะเล็กข้างชื่อ (ใช้ `STAGE`) และตัวกรองเพิ่ม "ต้องจัด" (stage = sent / printed / preparing) ต่อจากตัวกรอง ทั้งหมด / ยังไม่รับ / รับแล้ว ที่มีอยู่
- [ ] **ขั้น 3: ตรวจในโหมดทดลอง:** ตั้งสถานะจากหน้ารายละเอียด → ป้ายในรายการเปลี่ยน → ตัวกรอง "ต้องจัด" นับถูก · `npm test` ผ่าน
- [ ] **ขั้น 4: Commit** `git commit -am "Staff can mark requests preparing / ready"`

---

## ส่วน B: ตั๋ว QR + เครื่องพิมพ์ใบเบิก

### Task B1: พิมพ์ใบเบิกตรง ๆ (`printSlip`) และปุ่ม "พิมพ์" บนคอม

**ไฟล์:**
- แก้: `docs/pdf.js`, `docs/app.js`, `docs/styles.css`

**Interfaces:**
- สร้าง: `PdfDoc.pageImages(r, hospital, staff) -> Promise<string[]>` = รูป JPEG (data URL) หน้าละ 1 รูป ขนาด A4 จากหน้ากระดาษชุดเดียวกับ `PdfDoc.build` (ใช้ `paginate` เดิม แล้ว `html2pdf().set(opt).from(page).toCanvas()` ทุกหน้า แยกส่วนเตรียม stage ที่ `render()` ใช้ออกเป็นฟังก์ชันร่วม) · export ในบรรทัด `return { build, … }`
- สร้าง: `printSlip(r) -> Promise<void>` ใน `app.js` = ใส่รูปใน `<div id="print-root">` ท้าย `body` → `body.classList.add('printing')` → `window.print()` → ล้างเมื่อ `afterprint`
- สร้าง: CSS `@media print { @page { size: A4; margin: 0 } body.printing > :not(#print-root) { display: none } #print-root img { width: 210mm; height: 297mm; display: block; break-after: page } }` และ `#print-root` ซ่อนบนจอ
- สร้าง: `canPrintDirect = matchMedia('(pointer: fine)').matches && !PdfDoc.isIOS` (มือถือ/แท็บเล็ตไม่แสดงปุ่ม)
- เหตุผล: พิมพ์จากหน้าเว็บหลักโดยไม่ใช้ iframe หรือตัวเปิด PDF จึงไม่ต้องแก้ CSP (`object-src 'none'`, `frame-ancestors 'none'`) ใน `netlify.toml`

- [ ] **ขั้น 1:** เขียน `PdfDoc.pageImages` และ `printSlip` + CSS
- [ ] **ขั้น 2:** ปุ่ม "พิมพ์" ข้าง "ดาวน์โหลด PDF" ในหน้ารายละเอียดใบเบิก และในป๊อปอัป `showSuccess` (เฉพาะ `canPrintDirect`)
- [ ] **ขั้น 3: ตรวจ** (คอม 1366×800 เซิร์ฟเวอร์ทดสอบส่ง CSP ตาม `netlify.toml`): stub `window.print` ให้จดเวลาที่ถูกเรียก → กด "พิมพ์" → `window.print` ถูกเรียก 1 ครั้ง, `#print-root img` มีอย่างน้อย 1 รูป, ไม่มี CSP error ใน console · `page.emulateMedia({ media: 'print' })` แล้ว screenshot ต้องเห็นเฉพาะใบเบิก · iPhone 13 ไม่เห็นปุ่ม · `npm test` ผ่าน
- [ ] **ขั้น 4: Commit** `git commit -am "Print button on computers (prints page images, no PDF viewer needed)"`

### Task B2: กฎตั๋วและการสแกน (core)

**ไฟล์:**
- แก้: `docs/core.js`
- ทดสอบ: `test/core.test.js`

**Interfaces:**
- ใช้: `token`, `printed_at`, `arrived_at`, `merged_from` (A1)
- สร้าง: `BorrowCore.ticketCode(r) -> string` = `request_no + '.' + token` (ไม่มี token = `''`)
- สร้าง: `BorrowCore.findTicket(db, code, opts) -> { request, merged_from_no }` หรือ `fail(ข้อความไทย)`
  - `code` ไม่สนตัวพิมพ์เล็ก/ใหญ่ ตัดช่องว่าง · รูปแบบ `เลขที่.รหัสลับ` หรือเลขที่อย่างเดียวเมื่อ `opts.manual === true` (เจ้าหน้าที่พิมพ์เอง ไม่ต้องมีรหัสลับ)
  - token ผิด → `'ตั๋วไม่ถูกต้อง'` · ไม่พบ → `'ไม่พบใบเบิก WD69-012'` · ใบถูกรวม (token ตรงกับใบที่ถูกลบไปแล้วไม่ได้ จึงดูจาก `merged_from` เมื่อเลขที่นั้นไม่มีใบที่ token ตรง) → คืนใบหลัก และ `merged_from_no` = เลขที่บนตั๋ว
    (หมายเหตุ: ใบที่ถูกรวมหายจากชีต ตรวจรหัสลับของตั๋วไม่ได้ ยอมรับความเสี่ยงนี้ เพราะได้แค่พิมพ์ใบหลักที่มีอยู่จริง)
- สร้าง: action `markArrived` `{ id }` (เจ้าหน้าที่) → `arrived_at` (ครั้งแรกเท่านั้น) และ `printed_at` (ถ้ายังว่าง) = `stamp(now)` · ใบที่ `received_at` มีค่าแล้ว → `fail('รับของไปแล้วเมื่อ …')` (ใช้ `thaiStamp`)
- สร้าง: `BorrowCore.scanChar(code, shift) -> string` แปลงปุ่มที่กด (`KeyboardEvent.code`) เป็นตัวอักษร โดยไม่สนภาษาแป้นพิมพ์: `KeyA`–`KeyZ` → `a`–`z` · `Digit0`–`Digit9` และ `Numpad0`–`Numpad9` → ตัวเลข · `Minus`/`NumpadSubtract` → `-` · `Period`/`NumpadDecimal` → `.` · อื่น ๆ → `''`
- สร้าง: `BorrowCore.printQueue(db, sinceYmd) -> request[]` = ใบที่ `printed_at` ว่าง และ `created_at >= sinceYmd` เรียงเก่า → ใหม่ (สำหรับโหมดพิมพ์ทุกใบ)

- [ ] **ขั้น 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```js
test('core: tickets find the slip by number + token, case-insensitively', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, { now: new Date('2026-12-19T09:00:00'), token: 'abc123def456' });
  const r = db.requests.find((x) => x.id === id);
  assert.equal(Core.ticketCode(r), r.request_no + '.abc123def456');
  assert.equal(Core.findTicket(db, ' ' + Core.ticketCode(r).toUpperCase() + ' ').request.id, id);
  assert.throws(() => Core.findTicket(db, r.request_no + '.zzzzzzzzzzzz'), /ตั๋วไม่ถูกต้อง/);
  assert.throws(() => Core.findTicket(db, r.request_no), /ตั๋วไม่ถูกต้อง/, 'สแกนต้องมีรหัสลับ');
  assert.equal(Core.findTicket(db, r.request_no, { manual: true }).request.id, id, 'เจ้าหน้าที่พิมพ์เลขที่เองได้');
  assert.throws(() => Core.findTicket(db, 'WD69-999.abc123def456'), /ไม่พบใบเบิก WD69-999/);
});

test('core: scanning a ticket marks arrival once and refuses slips already received', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, { now: new Date('2026-12-19T09:00:00') });
  const r = db.requests.find((x) => x.id === id);
  Core.run(db, 'markArrived', { id }, { ...admin, now: new Date('2026-12-19T10:00:00') });
  Core.run(db, 'markArrived', { id }, { ...admin, now: new Date('2026-12-19T10:05:00') });
  assert.deepEqual([r.arrived_at, r.printed_at, Core.requestStage(r).stage], ['2026-12-19 10:00:00', '2026-12-19 10:00:00', 'arrived']);
  Core.run(db, 'markReceived', { id }, { ...admin, now: new Date('2026-12-19T10:10:00') });
  assert.throws(() => Core.run(db, 'markArrived', { id }, admin), /รับของไปแล้วเมื่อ/);
  assert.throws(() => Core.run(db, 'markArrived', { id }, user), /PIN/);
});

test('core: scanner keys are read by physical key, so a Thai keyboard layout still gives WD69-012', () => {
  const keys = ['KeyW', 'KeyD', 'Digit6', 'Digit9', 'Minus', 'Digit0', 'Digit1', 'Digit2', 'Period', 'KeyK', 'Numpad7'];
  assert.equal(keys.map((k) => Core.scanChar(k, false)).join(''), 'wd69-012.k7');
  assert.equal(Core.scanChar('KeyW', true), 'w');
  assert.equal(Core.scanChar('ShiftLeft', false), '');
});

test('core: print queue holds only today\'s unprinted slips, oldest first', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const mk = (iso) => Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, { now: new Date(iso) });
  const old = mk('2026-12-18T16:00:00'), a = mk('2026-12-19T08:00:00'), b = mk('2026-12-19T09:00:00');
  assert.deepEqual(Core.printQueue(db, '2026-12-19').map((r) => r.id), [a, b]);
  Core.run(db, 'markPrinted', { ids: [a] }, admin);
  assert.deepEqual(Core.printQueue(db, '2026-12-19').map((r) => r.id), [b]);
  Core.run(db, 'markPrinted', { ids: [a], printed: false }, admin);
  assert.deepEqual(Core.printQueue(db, '2026-12-19').map((r) => r.id), [a, b], 'กดพิมพ์ใหม่ = กลับเข้าคิว');
  assert.ok(!Core.printQueue(db, '2026-12-19').some((r) => r.id === old));
});
```

  เพิ่มอีก 1 เทสต์: ตั๋วของใบที่ถูก `mergeRequests` → `findTicket` คืนใบหลัก และ `merged_from_no` = เลขที่บนตั๋ว
- [ ] **ขั้น 2: รัน `npm test` ต้องไม่ผ่าน**
- [ ] **ขั้น 3: ทำตาม Interfaces** · เพิ่ม `'markArrived'` ใน `ADMIN_ACTIONS` · export ทุกฟังก์ชันใหม่ · `npm run build:gs`
- [ ] **ขั้น 4: รัน `npm test` ต้องผ่านทั้งหมด**
- [ ] **ขั้น 5: Commit** `git commit -am "Ticket rules: find by number + token, mark arrival, read scanner keys by physical key"`

### Task B3: ตั๋ว QR ในมือถือผู้เบิก

**ไฟล์:**
- สร้าง: `docs/vendor/qrcode.js`, `docs/vendor/qrcode.LICENSE.txt` (จาก npm `qrcode-generator@2.0.4`)
- แก้: `docs/app.js`, `docs/index.html` (ถ้าต้องโหลดสคริปต์), `docs/styles.css`

**Interfaces:**
- ใช้: `ticketCode` (B2), `MINE_KEY` / `rememberMine` (A4)
- สร้าง: `showTicket({ request_no, token })` = ป๊อปอัปเต็มจอ พื้นขาว QR ตรงกลาง (error correction `M` ขนาดจุด ≥ 8 px) เลขที่ใบเบิกตัวใหญ่ใต้ QR ข้อความ "ยื่นจอนี้ให้เครื่องสแกนที่เคาน์เตอร์ห้องพัสดุ · เพิ่มความสว่างหน้าจอ"
  โหลด `vendor/qrcode.js` เมื่อเปิดตั๋วครั้งแรกเท่านั้น (แบบเดียวกับ `loadScript('seed-data.js')`) · วาด QR เป็น `<img>` data URL (CSP `img-src` อนุญาต `data:` อยู่แล้ว)
  ไม่มี token (ใบเก่า) = ไม่แสดงปุ่มตั๋ว แสดง "บอกเลขที่ใบเบิกกับเจ้าหน้าที่"

- [ ] **ขั้น 1:** ดาวน์โหลดไลบรารีโดยไม่รันโค้ดในแพ็กเกจ: `npm pack qrcode-generator@2.0.4` ในโฟลเดอร์ว่างใหม่ใน scratchpad → แตกไฟล์ → คัดลอก `qrcode.js` และ `LICENSE` มาไว้ใน `docs/vendor/` (อ่านไฟล์ก่อนคัดลอก)
- [ ] **ขั้น 2:** เขียน `showTicket` · ปุ่ม "แสดงตั๋ว" ใน `showSuccess` (ปุ่มหลัก) และในการ์ดของ `renderMine`
- [ ] **ขั้น 3: ตรวจในโหมดทดลอง** (iPhone 13): ส่งใบเบิก → "แสดงตั๋ว" → screenshot ตั๋ว → ถอด QR จากภาพด้วยไลบรารีอ่าน QR ใน scratchpad (เช่น `jsqr` ติดตั้งใน scratchpad ไม่ใส่ในโปรเจกต์) ต้องได้ `ticketCode` ของใบนั้นตรงทุกตัว · `npm test` ผ่าน
- [ ] **ขั้น 4: Commit** `git add docs/vendor docs/app.js docs/styles.css docs/index.html && git commit -m "QR ticket on the requester's phone"`

### Task B4: หน้า "เครื่องพิมพ์ใบเบิก" (`#/print`) รับการสแกน

**ไฟล์:**
- แก้: `docs/app.js`, `docs/config.js`, `docs/styles.css`, `README.md`

**Interfaces:**
- ใช้: `findTicket`, `scanChar`, `markArrived`, `printQueue`, `markPrinted` (B2/A1) · `printSlip` (B1) · `syncFromSheet()` และ `keepAwake()` เดิม
- สร้าง: route `print: { title: 'เครื่องพิมพ์ใบเบิก', render: renderPrintStation, admin: true }` · ตัวแปร `printer = { timers: [], busy: false, buf: '', lastKey: 0, recent: {}, log: [] }` และ `leavePrinter()` เรียกใน `render()` แบบเดียวกับ `leaveBoard()`
- สร้าง: `CONFIG.PRINT_STATION` (ค่าตั้งต้น `false`) ใน `docs/config.js` พร้อมคอมเมนต์อธิบาย
- สร้าง: localStorage `print-auto` = `'1'` เมื่อเปิดโหมดพิมพ์ทุกใบ (ตั้งต้นปิด)

- [ ] **ขั้น 1: รับการสแกน:** `keydown` ที่ `document` (เฉพาะตอนอยู่หน้า `#/print` และโฟกัสไม่ได้อยู่ในช่องพิมพ์เลขที่) → ต่อ `scanChar(e.code, e.shiftKey)` ลง `printer.buf` · ห่างจากปุ่มก่อนเกิน 100 ms = เริ่มใหม่ · `Enter` (หรือ `NumpadEnter`) = จบ 1 การสแกน → `handleScan(buf, { manual: false })`
  ช่องพิมพ์เลขที่เอง (สำหรับเจ้าหน้าที่ เมื่อสแกนไม่ติดหรือใบเก่าไม่มีตั๋ว) → `handleScan(value, { manual: true })`
- [ ] **ขั้น 2: `handleScan(code, opts)`:** ตั๋วเดิมภายใน 60 วินาที (`printer.recent`) = ไม่ทำอะไร · ไม่เจอในข้อมูลที่โหลดไว้ = `syncFromSheet()` ใหม่ 1 ครั้งแล้วหาอีกรอบ · `findTicket` → `store.act('markArrived', { id }, { quiet: true })` → `printSlip(r)` → เสียงติ๊ง + ข้อความใหญ่ "WD69-012 · ICU · มาถึงแล้ว" (ถ้าใบถูกรวม: "ตั๋ว WD69-010 ถูกรวมในใบ WD69-012") + อ่านออกเสียงด้วย `speechSynthesis` ถ้ามีเสียงภาษาไทย
  error (ตั๋วไม่ถูกต้อง / ไม่พบ / รับของไปแล้ว) = เสียงเตือน + ข้อความสีแดงค้าง 10 วินาที ไม่พิมพ์
- [ ] **ขั้น 3: ส่วนอื่นของหน้า:** รายการคนที่สแกนวันนี้ (เวลา เลขที่ แผนก) พร้อมปุ่ม "พิมพ์ใหม่" · ปุ่ม "พิมพ์ทดสอบ" (พิมพ์ใบเบิกล่าสุด) · สวิตช์ "พิมพ์ใบใหม่ทุกใบอัตโนมัติ" (ตั้งต้นปิด เปิดแล้ว: ทุก 60 วินาที `syncFromSheet()` → `printQueue(state.db, today())` → พิมพ์ทีละใบเว้น 3 วินาที → `markPrinted`) · ทุก 60 วินาที `syncFromSheet()` อยู่แล้วเพื่อให้ตั๋วของใบใหม่หาเจอเร็ว · wake lock แบบ `keepAwake()`
- [ ] **ขั้น 4: เตือนเมื่อพร้อมใช้ไม่ได้:**
  - หน้าต่างไม่ได้อยู่ด้านหน้า (`blur` / `document.hasFocus() === false`) → จอแดงเต็มจอ "คลิกที่หน้าจอนี้ก่อน ไม่อย่างนั้นเครื่องสแกนจะพิมพ์ไปที่โปรแกรมอื่น" + เสียงเตือนทุก 30 วินาที จนกว่าจะกลับมา
  - ไม่ใช่เจ้าหน้าที่แล้ว (`!isAdmin()`) หรือ `syncFromSheet()` ล้มเหลว 3 ครั้งติด → จอแดง "หยุดรับการสแกน: กรุณาเข้าสู่ระบบใหม่ / ตรวจอินเทอร์เน็ต"
  - error `ไม่รู้จักคำสั่ง markArrived` → ข้อความให้อัปเดต Apps Script
- [ ] **ขั้น 5: กล่องวิธีตั้งเครื่อง** (พับได้) บนหน้านี้:
  shortcut Chrome `"C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing --user-data-dir=C:\print-station --app=<URL>/#/print` ·
  ตั้งปริ้นเตอร์ USB เป็นเครื่องพิมพ์หลักของ Windows (ปิด "ให้ Windows จัดการเครื่องพิมพ์เริ่มต้น") · ใส่ shortcut ในโฟลเดอร์ Startup ·
  แนะนำสร้างบัญชีเจ้าหน้าที่ `printer` ไว้เฉพาะเครื่องนี้ · เครื่องสแกน: แบบ 2D อ่านจอมือถือได้ สัญญาณ 2.4 GHz มีตัวรับ USB ตั้งให้ส่ง Enter ท้ายการสแกน ลองระยะจากเคาน์เตอร์ตอนปิดประตูก่อนใช้จริง
- [ ] **ขั้น 6: ข้อความผู้เบิก:** `CONFIG.PRINT_STATION === true` → ใน `showSuccess` แทนแถบ "สำคัญ! อย่าลืมบันทึกใบเบิก" ด้วย "ไม่ต้องพิมพ์ · มารับของแล้วยื่นตั๋วให้เครื่องสแกนที่เคาน์เตอร์" ปุ่ม "แสดงตั๋ว" เป็นปุ่มหลัก ปุ่ม PDF เป็นปุ่มรอง
- [ ] **ขั้น 7: ตรวจในโหมดทดลอง** (คอม 1366×800 แท็บเดียว เพราะ `demoDb` อยู่ในหน่วยความจำของแท็บ, stub `window.print` ให้นับจำนวนครั้ง):
  ส่งใบเบิก 2 ใบ จดตั๋ว → เข้าโหมดเจ้าหน้าที่ (admin/1234) → เปิด `#/print` →
  จำลองเครื่องสแกนด้วย `page.keyboard.press` ทีละปุ่มของ `ticketCode` แล้ว `Enter` → พิมพ์ 1 ครั้ง สถานะใบเป็น `arrived` ·
  จำลองแป้นไทย: `dispatchEvent(new KeyboardEvent('keydown', { key: 'ไ', code: 'KeyW' }))` ฯลฯ ต้องได้ผลเหมือนกัน ·
  สแกนซ้ำทันที → ไม่พิมพ์เพิ่ม · ตั๋วปลอม → ข้อความสีแดง ไม่พิมพ์ · พิมพ์เลขที่ในช่องเอง → พิมพ์ ·
  ทำให้หน้าต่างเสียโฟกัส (`window.dispatchEvent(new Event('blur'))`) → จอแดงขึ้น · `npm test` ผ่าน
- [ ] **ขั้น 8:** README หัวข้อใหม่ **ตั๋ว QR และเครื่องพิมพ์ใบเบิก** (ขั้นตอนตั้งเครื่องตามขั้น 5, ตั้ง `PRINT_STATION: true`, ข้อจำกัด: คอมต้องเปิดค้างและเปิดหน้านี้ไว้ด้านหน้า)
- [ ] **ขั้น 9: Commit** `git commit -am "Print station: scan a QR ticket with a wireless scanner to print the slip"`

---

## ส่วน C: เมนูเจ้าหน้าที่ใหม่ + หน้างานวันนี้

### Task C1: กฎ "งานวันนี้" ใน core

**ไฟล์:**
- แก้: `docs/core.js`
- ทดสอบ: `test/core.test.js`

**Interfaces:**
- ใช้: `requestStage` (A1)
- สร้าง: `BorrowCore.todayWork(db, todayYmd) -> { arrived: request[], toPrep: request[], ready: request[] }`
  `arrived` = stage `arrived` (สแกนตั๋วแล้ว ยังไม่รับของ) เรียงตามเวลาที่มาถึง · `toPrep` = stage `sent` / `printed` / `preparing` สร้างภายใน 7 วันถึง `todayYmd` เรียงเก่า → ใหม่ · `ready` = stage `ready`

- [ ] **ขั้น 1: เทสต์** `'core: today\'s work lists who is waiting at the counter, slips to prepare (last 7 days) and slips ready for pickup'` — สร้างใบเมื่อ 8 วันก่อน (ไม่อยู่), เมื่อวาน (อยู่ใน toPrep), วันนี้ตั้ง ready (อยู่ใน ready), วันนี้ markArrived (อยู่ใน arrived), วันนี้ markReceived (ไม่อยู่ทั้งสาม)
- [ ] **ขั้น 2: `npm test` ไม่ผ่าน → เขียน `todayWork` + export → `npm run build:gs` → `npm test` ผ่าน**
- [ ] **ขั้น 3: Commit** `git commit -am "todayWork rule"`

### Task C2: เมนู 6 ข้อ + หน้างานวันนี้ (`#/today`)

**ไฟล์:**
- แก้: `docs/app.js`, `README.md`

**Interfaces:**
- ใช้: `todayWork` (C1), `alertsView()`, `showAlerts()`, `receiveBatchForm('')`, `setStage` (A5), `setReceived()`
- แก้ `renderNav()` เมนู staff เป็น
  `[['today','งานวันนี้'], ['request','เบิกพัสดุ'], ['items','พัสดุคงเหลือ'], ['requests','ประวัติ','history'], ['reports','รายงาน','reports'], ['settings','ตั้งค่า','settings']]`
- แก้ `ROUTES`: เพิ่ม `today: { title: 'งานวันนี้', render: renderToday, admin: true }` · `dashboard`, `users` → `group: 'reports'` · `suppliers` → `group: 'settings'`
- แก้ `SUBTABS`: ลบ `dashboard` ·
  `reports: [['reports','รายงาน'], ['dashboard','ภาพรวม'], ['users','สถิติผู้ใช้งาน'], ['budget','งบประมาณแผนก']]` ·
  `settings: [['settings','รายการตัวเลือก'], ['suppliers','บริษัท'], ['sheet','Google Sheet']]`

- [ ] **ขั้น 1: `renderToday(page)`:** บนสุดตัวเลขวันนี้ (ใบเบิกวันนี้ · มารอที่เคาน์เตอร์ · ต้องจัด · พร้อมรับ) แล้ว 4 ส่วน:
  **มารอที่เคาน์เตอร์** (`arrived` บอกว่ารอมากี่นาที ปุ่ม รับของแล้ว) · **ต้องจัด** (`toPrep` ปุ่ม เริ่มจัด / พร้อมรับ ในแถว) · **รอผู้เบิกมารับ** (`ready` ปุ่ม รับของแล้ว) ·
  **เรื่องด่วน** (ล็อตหมดอายุหรือเหลือ ≤ 30 วัน, ใบส่งของชั่วคราว, ลิงก์ "ของใกล้หมด N รายการ" → `showAlerts('low')`)
  ปุ่มลัด: รับพัสดุเข้า (`receiveBatchForm('')`) · เบิกแทนผู้เบิก · Live board · เครื่องพิมพ์ใบเบิก
  ดึงข้อมูลใหม่ทุก 60 วินาทีเมื่อเปิดหน้าอยู่ (ให้เห็นคนที่เพิ่งสแกน)
- [ ] **ขั้น 2:** เข้าสู่ระบบสำเร็จแล้วไป `#/today` · `currentRoute()` สำหรับเจ้าหน้าที่ที่เปิด `#/` → แสดง `today` · ป๊อปอัปเข้าสู่ระบบ (บรรทัดที่มี `hud-tags`) เปลี่ยนป้ายเป็น งานวันนี้ · ประวัติ · รายงาน · ตั้งค่า
- [ ] **ขั้น 3: ตรวจในโหมดทดลอง** (คอม 1366×800 และ iPhone 13): เมนูเจ้าหน้าที่มี 6 ข้อ · หน้า รายงาน มีแท็บย่อย 4 แท็บ · หน้า ตั้งค่า มีแท็บ บริษัท · ลิงก์เก่า `#/dashboard`, `#/suppliers` ยังเปิดได้และเมนูที่ถูกต้องเป็นสีเลือก · ใบที่สแกนตั๋วแล้วขึ้นในส่วน มารอที่เคาน์เตอร์ · `npm test` ผ่าน
- [ ] **ขั้น 4:** README ส่วน **เมนูเจ้าหน้าที่** เขียนใหม่ตามเมนู 6 ข้อ
- [ ] **ขั้น 5: Commit** `git commit -am "Staff menu by task: Today page, reports and settings absorb dashboard and suppliers"`

### Task C3: รับพัสดุเข้าจากหน้าพัสดุคงเหลือ · กระดิ่งเฉพาะเรื่องด่วน · หน้าแรกผู้เบิก

**ไฟล์:**
- แก้: `docs/app.js` (`renderItems`, `updateBell`, `renderHome`)

- [ ] **ขั้น 1:** `renderItems` (เจ้าหน้าที่): ปุ่ม primary "รับพัสดุเข้า" ใน `head-actions` เรียก `receiveBatchForm('')`
- [ ] **ขั้น 2:** `updateBell`: `n = exp.filter((x) => x.expired || x.days <= 30).length + temp.length` (ของใกล้หมดไม่นับ แต่ยังอยู่ในแท็บของ `showAlerts`) · `aria-label` ปรับตาม
- [ ] **ขั้น 3:** `renderHome` (ผู้ใช้ทั่วไป): การ์ด "เบิกพัสดุ" ขึ้นก่อนแถบ "โปรดอ่านวิธีใช้งาน" และแถบนั้นย่อเป็นบรรทัดเดียวแบบแถบในหน้าเบิก ("ใช้งานครั้งแรก? … อ่านเลย ›") · เพิ่มการ์ด "ใบเบิกของฉัน" ถ้าเครื่องนี้มีใบที่จำไว้
- [ ] **ขั้น 4: ตรวจในโหมดทดลอง:** iPhone 13 หน้าแรกเห็นปุ่มเบิกพัสดุโดยไม่ต้องเลื่อน · กระดิ่งไม่ขึ้น 99+ จากของใกล้หมด · ปุ่มรับพัสดุเข้าที่หน้าพัสดุคงเหลือเปิดฟอร์มเดียวกับหน้าบริษัท · `npm test` ผ่าน
- [ ] **ขั้น 5: Commit แล้ว push** `git commit -am "Receive from the stock page, bell counts urgent items only, request button first on home" && git push -u origin claude/busy-ride-i0lcp1`

---

## หลังทำเสร็จ (เจ้าหน้าที่ทำเอง)

1. วาง `docs/apps-script/AllInOne.gs` ใหม่ใน Apps Script → บันทึก → Deploy → Manage deployments → New version (ไม่ต้องเปลี่ยน URL)
2. ลองบนเว็บทดสอบ (ลิงก์ preview ของ branch) ก่อนรวมเข้า branch หลัก
3. ซื้อเครื่องสแกน QR ไร้สาย (2D, 2.4 GHz มีตัวรับ USB, อ่านจอมือถือได้, มีโหมดเก็บข้อมูลเมื่อสัญญาณหลุด ประมาณ 800–2,000 บาท) จากร้านที่คืนได้ · ลองสแกนจากเคาน์เตอร์ตอนปิดประตูห้อง
4. ตั้งคอมห้องพัสดุตามกล่องวิธีตั้งเครื่องในหน้า `#/print` → กด "พิมพ์ทดสอบ" ต้องได้กระดาษโดยไม่มีหน้าต่างให้กด → ลองสแกนตั๋วจริงจากมือถือ
5. เปลี่ยน `PRINT_STATION: true` ใน `docs/config.js`
6. แจ้งแผนก: ไม่ต้องบันทึก/พิมพ์ PDF แล้ว ดูสถานะที่เมนู "ใบเบิกของฉัน" มารับของแล้วยื่นตั๋วให้เครื่องสแกนที่เคาน์เตอร์

## นอกขอบเขตรอบนี้ (ทำทีหลังได้)

- โหมดออฟไลน์ (ข้อมูลและลายเซ็นใน QR + service worker) · สแกนด้วยกล้อง webcam
- แจ้ง LINE เมื่อใบเบิก "พร้อมรับ" · ดูใบเบิกทั้งแผนก · เบิกเหมือนครั้งก่อน / รายการที่แผนกเบิกบ่อย · ใบจัดของเรียงตามสถานที่เก็บ · รายการสั่งซื้อแยกตามบริษัท

## วิธีเปิดโหมดทดลองบนเครื่อง (ไม่แตะชีตจริง)

เขียนสคริปต์ Node ใน scratchpad (ไม่ใส่ในโปรเจกต์) ที่เสิร์ฟ `docs/` ด้วย `http` แล้ว:
- ตอบ `/config.js` โดยแทน `API_URL: '…'` เป็น `API_URL: ''` (ห้ามแก้ไฟล์ `docs/config.js` จริง)
- ส่ง header `Content-Security-Policy` และ `Permissions-Policy` ตามค่าใน `netlify.toml` ทุกไฟล์ เพื่อให้เจอปัญหา CSP แบบเดียวกับเว็บจริง

เปิดด้วย Playwright (`require('playwright')` มีในเครื่องแล้ว) · เจ้าหน้าที่ในโหมดทดลอง: ชื่อผู้ใช้ `admin` รหัส `1234`
