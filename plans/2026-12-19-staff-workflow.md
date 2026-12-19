# แผน: ใบเบิกของฉัน · เครื่องพิมพ์ใบเบิกอัตโนมัติ · เมนูเจ้าหน้าที่ใหม่

> **สำหรับผู้ลงมือทำ:** ทำทีละ task ตามลำดับ ติ๊ก `- [ ]` เมื่อเสร็จแต่ละขั้น · ส่วน A → B → C (B ใช้คอลัมน์จาก A, C ใช้สถานะจาก A และหน้าเครื่องพิมพ์จาก B)
> แต่ละส่วนขึ้นเว็บจริงแยกกันได้

**เป้าหมาย:** ลดงานซ้ำของผู้เบิกและเจ้าหน้าที่ ผู้เบิกดูสถานะใบเบิกได้เองโดยไม่ต้องพิมพ์ PDF ส่วนเจ้าหน้าที่ได้หน้า "งานวันนี้" และเมนูที่แบ่งตามงาน

**แนวทาง:** กฎทั้งหมดอยู่ใน `docs/core.js` (`BorrowCore`) ซึ่งรันทั้งใน Apps Script และในเบราว์เซอร์ (โหมดทดลอง) จึงทดสอบด้วย `node --test` ได้
ฝั่ง Apps Script (`docs/apps-script/Code.gs`) เพิ่มแค่ทางเรียกแบบอ่านอย่างเดียว ส่วนหน้าเว็บ (`docs/app.js`, `docs/pdf.js`) เพิ่มหน้าใหม่ 3 หน้า: `#/mine` `#/print` `#/today`

**เครื่องมือ:** JavaScript ล้วน (ไม่มี build) · Google Apps Script + Google Sheets · html2pdf.js (มีอยู่แล้วใน `docs/vendor/`) · ทดสอบด้วย `node:test`

**ที่มา (spec):** บทสนทนาวันที่ 16–19 ธ.ค. 2569 สรุปเป็นข้อกำหนดด้านล่าง

## ข้อกำหนด (สรุปจากที่ตกลงกัน)

1. **ใบเบิกของฉัน:** จำใบเบิกตามเครื่องที่ส่ง (เลขที่ใบ + รหัสลับ) และค้นด้วย **เลขที่ใบเบิก + นามสกุล** ได้ถ้าเปลี่ยนเครื่อง
   สถานะ: ส่งแล้ว → ห้องพัสดุได้รับใบแล้ว (พิมพ์แล้ว) → กำลังจัด → พร้อมรับ → รับของแล้ว · แสดงเฉพาะใบใน 30 วันล่าสุด
2. **เจ้าหน้าที่เปลี่ยนสถานะ:** ปุ่ม "เริ่มจัด" และ "พร้อมรับ" (ส่วน "รับของแล้ว" ใช้ติ๊ก `markReceived` เดิม)
3. **เครื่องพิมพ์ใบเบิกอัตโนมัติ:** หน้า `#/print` เปิดค้างไว้บนคอมในห้องพัสดุที่ต่อปริ้นเตอร์ USB ใบใหม่พิมพ์เอง (Chrome `--kiosk-printing` = ไม่มีหน้าต่างยืนยัน)
   จำว่าใบไหนพิมพ์แล้ว มีปุ่มพิมพ์ใหม่ · ผู้เบิกไม่ต้องบันทึก PDF อีก
4. **ปุ่ม "พิมพ์" ตรง ๆ** บนคอม (สำหรับแผนกที่กรอกบนคอมที่ต่อปริ้นเตอร์) นอกจากปุ่มดาวน์โหลด PDF
5. **เมนูเจ้าหน้าที่ 8 → 6:** งานวันนี้ · เบิกพัสดุ · พัสดุคงเหลือ · ประวัติ · รายงาน (+ภาพรวม สถิติ งบ) · ตั้งค่า (+บริษัท Google Sheet)
   ปุ่ม "รับพัสดุเข้า" อยู่ที่หน้าพัสดุคงเหลือด้วย · กระดิ่งนับเฉพาะเรื่องด่วน · ชื่อในป๊อปอัปเข้าสู่ระบบตรงกับเมนู
6. **หน้าแรกของผู้เบิกบนมือถือ:** ปุ่มเบิกพัสดุอยู่บนสุด แถบวิธีใช้ย่อลง

## ข้อบังคับทั้งโปรเจกต์

- `docs/core.js`, `docs/apps-script/*.gs` เขียนแบบ ES5 ตามไฟล์เดิม (`var`, `function`, ไม่มี arrow function / template string) เพราะวางใน Apps Script และรันในเบราว์เซอร์ทุกรุ่น
- แก้ `Code.gs` / `Line.gs` / `core.js` แล้วต้องรัน `npm run build:gs` ทุกครั้ง (สร้าง `docs/apps-script/AllInOne.gs` ใหม่) และ commit ไฟล์นั้นด้วย
- **ห้ามทดสอบบนเครื่องกับ `API_URL` จริง** (ใน `docs/config.js` เป็นชีตจริงของโรงพยาบาล) ทดสอบหน้าเว็บด้วยโหมดทดลองเท่านั้น: เสิร์ฟ `docs/` โดยแทน `API_URL` เป็น `''` (ดู "วิธีเปิดโหมดทดลอง" ท้ายไฟล์)
- คอลัมน์ใหม่ของใบเบิก **ต่อท้าย** `TABLES.requests` เท่านั้น ห้ามแทรกกลาง
- **ห้ามใช้คอลัมน์ `status`** เก็บสถานะใหม่: `normalize()` ใน `core.js` ตั้ง `r.status = 'issued'` ทุกครั้งที่โหลด
- ผู้ใช้ทั่วไป (ไม่มี PIN) ต้องไม่ได้รับชื่อผู้เบิกของคนอื่น: คำสั่งสาธารณะใหม่ตอบกลับเฉพาะเลขที่ วันที่ แผนก จำนวนรายการ และสถานะ
- หน้าเว็บต้องรับมือ Apps Script รุ่นเก่า: ถ้าได้ error `ไม่รู้จักคำสั่ง …` ให้แสดงข้อความบอกเจ้าหน้าที่ให้วาง AllInOne.gs ใหม่ ห้ามหน้าพัง
- ข้อความบนหน้าจอเป็นภาษาไทย · ทดสอบทั้งหมดด้วย `npm test` ต้องผ่านก่อน commit ทุกครั้ง
- งานอยู่ที่ branch `claude/busy-ride-i0lcp1` · เว็บจริงอัปเดตเมื่อรวมเข้า branch หลักเท่านั้น

## จุดที่ต้องระวัง (Review Focus)

1. **ใบเบิกที่ส่งก่อนมีระบบนี้ไม่มีรหัสลับ:** ค้นด้วยเลขที่ + นามสกุลต้องเจอ (ทดสอบใน Task A2)
2. **ใบที่ถูกรวม (`mergeRequests`) หรือถูกลบ:** เครื่องที่จำเลขนั้นไว้ต้องเห็น "ถูกรวมเข้าใบ WD69-xxx" หรือ "ไม่พบใบนี้" ไม่ใช่ error (Task A2)
3. **คอมเครื่องพิมพ์รีสตาร์ต / เปิดหน้าใหม่:** ต้องไม่พิมพ์ใบย้อนหลังทั้งหมด พิมพ์เฉพาะใบที่ยังไม่พิมพ์และสร้างตั้งแต่ 00:00 ของวันนี้ ถ้ารหัสหลุด (PIN อยู่ใน sessionStorage) ต้องขึ้นจอให้เข้าสู่ระบบใหม่ ไม่เงียบไปเฉย ๆ (Task B2, B3)
4. **นามสกุลมีช่องว่างเกิน หรือพิมพ์ไม่ตรงทุกตัว:** ตัดช่องว่างหัวท้ายและช่องว่างซ้ำก่อนเทียบ (Task A2)
5. **เว็บรุ่นใหม่คู่กับ Apps Script รุ่นเก่า:** หน้า `#/mine` แสดงข้อความแนะนำ ไม่พัง และปุ่มเปลี่ยนสถานะของเจ้าหน้าที่แจ้งให้อัปเดต Apps Script (Task A4, A5)

---

## ส่วน A: ใบเบิกของฉัน + สถานะใบเบิก

### Task A1: คอลัมน์ใหม่ รหัสลับ และคำสั่งเปลี่ยนสถานะ

**ไฟล์:**
- แก้: `docs/core.js`
- ทดสอบ: `test/core.test.js`

**Interfaces:**
- สร้าง: คอลัมน์ `TABLES.requests` ต่อท้าย `'token', 'prep', 'prep_at', 'prep_by', 'printed_at'`
- สร้าง: `BorrowCore.STAGE = { sent: 'ส่งแล้ว', printed: 'ห้องพัสดุได้รับใบแล้ว', preparing: 'กำลังจัด', ready: 'พร้อมรับ', received: 'รับของแล้ว' }`
- สร้าง: `BorrowCore.requestStage(r) -> { stage: string, at: string }` ลำดับความสำคัญ: `received_at` → `prep === 'ready'` → `prep === 'preparing'` → `printed_at` → `sent` (`at` = `created_at`)
- สร้าง: action `setStage` `{ ids: number[], stage: 'preparing' | 'ready' | '' }` (เจ้าหน้าที่) → ตั้ง `prep`, `prep_at`, `prep_by = ctx.user` · คืนจำนวนใบ
- สร้าง: action `markPrinted` `{ ids: number[], printed?: boolean }` (เจ้าหน้าที่) → `printed_at = stamp(now)` ถ้ายังว่าง · `printed: false` = ล้าง (ให้พิมพ์ใหม่)
- แก้: `run()` ส่ง `token: str(ctx.token)` ต่อใน ctx · `createRequest` ตั้ง `r.token = ctx.token || randomToken()` (`randomToken()` = สุ่ม base36 ยาว ≥ 20 ตัวด้วย `Math.random`)

- [ ] **ขั้น 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```js
test('core: requests get a secret token and a preparation stage', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, { now: new Date('2026-12-19T09:00:00'), token: 'tok-abc' });
  const r = db.requests.find((x) => x.id === id);
  assert.equal(r.token, 'tok-abc');
  assert.deepEqual(Core.requestStage(r), { stage: 'sent', at: r.created_at });
  const id2 = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, { now: new Date() });
  assert.ok(db.requests.find((x) => x.id === id2).token.length >= 20, 'ไม่มี token จากผู้เรียก = สุ่มให้เอง');
  Core.run(db, 'markPrinted', { ids: [id] }, { ...admin, now: new Date('2026-12-19T09:01:00') });
  assert.equal(Core.requestStage(r).stage, 'printed');
  Core.run(db, 'setStage', { ids: [id], stage: 'preparing' }, { ...admin, user: 'สมศรี', now: new Date('2026-12-19T09:05:00') });
  assert.deepEqual([r.prep, r.prep_at, r.prep_by], ['preparing', '2026-12-19 09:05:00', 'สมศรี']);
  Core.run(db, 'setStage', { ids: [id], stage: 'ready' }, { ...admin, now: new Date() });
  assert.equal(Core.requestStage(r).stage, 'ready');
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
- [ ] **ขั้น 5: Commit** `git add docs/core.js test/core.test.js && git commit -m "Request stages (preparing/ready/printed) and a secret token per request"`

### Task A2: คำสั่งสาธารณะ `myRequests`

**ไฟล์:**
- แก้: `docs/core.js`
- ทดสอบ: `test/core.test.js`

**Interfaces:**
- ใช้: `requestStage`, `STAGE` จาก A1
- สร้าง: `BorrowCore.myRequests(db, payload, now) -> MyRow[]` (ฟังก์ชันอ่านอย่างเดียว **ไม่ใช่** action ใน `run`)
  - `payload.keys = [{ request_no, token }]` (สูงสุด 20 รายการ ที่เกินตัดทิ้ง) — ตรงทั้งเลขที่และ token จึงตอบ
  - `payload.lookup = { request_no, last_name }` — นามสกุล = คำสุดท้ายของ `borrower_name` (ตัดช่องว่างหัวท้าย รวมช่องว่างซ้ำ)
  - `MyRow = { request_no, created_at, department, item_count, stage, stage_label, stage_at, merged_into }`
  - ไม่เจอ: `{ request_no, stage: 'missing' }` · ถูกรวม (มีใบอื่นที่ `merged_from` มีเลขนี้): `{ request_no, stage: 'merged', merged_into }`
  - ตัดใบที่ `created_at` เก่ากว่า 30 วันจาก `now` ออก · token ผิด = ตอบ `missing` (ไม่บอกว่ามีใบนี้)
  - เลขที่ของใบที่ถูกรวมถูกนำกลับมาใช้กับใบใหม่ได้ จึงต้องเทียบ token (หรือนามสกุล) ก่อน ไม่ตรงค่อยดู `merged_from` ของใบอื่น ไม่เจอทั้งคู่ = `missing`

- [ ] **ขั้น 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```js
test('core: myRequests answers status only, by token or by request number + last name', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const now = new Date('2026-12-19T10:00:00');
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }, { item_id: 2, qty: 1 }] }, { now, token: 't1' });
  const r = db.requests.find((x) => x.id === id);
  const [row] = Core.myRequests(db, { keys: [{ request_no: r.request_no, token: 't1' }] }, now);
  assert.deepEqual(row, { request_no: r.request_no, created_at: r.created_at, department: 'งานธุรการ', item_count: 2, stage: 'sent', stage_label: 'ส่งแล้ว', stage_at: r.created_at, merged_into: '' });
  assert.equal(JSON.stringify(row).includes('สมชาย'), false, 'ห้ามส่งชื่อผู้เบิก');
  assert.equal(Core.myRequests(db, { keys: [{ request_no: r.request_no, token: 'wrong' }] }, now)[0].stage, 'missing');
  assert.equal(Core.myRequests(db, { lookup: { request_no: r.request_no, last_name: '  ใจดี ' } }, now)[0].stage, 'sent');
  assert.equal(Core.myRequests(db, { lookup: { request_no: r.request_no, last_name: 'ใจร้าย' } }, now)[0].stage, 'missing');
  r.token = ''; // ใบที่ส่งก่อนมีระบบนี้
  assert.equal(Core.myRequests(db, { lookup: { request_no: r.request_no, last_name: 'ใจดี' } }, now)[0].stage, 'sent');
  assert.equal(Core.myRequests(db, { keys: [{ request_no: r.request_no, token: 't1' }] }, new Date('2027-01-30T10:00:00'))[0].stage, 'missing', 'เกิน 30 วัน');
  assert.equal(Core.myRequests(db, { keys: Array.from({ length: 25 }, () => ({ request_no: 'x', token: 'y' })) }, now).length, 20);
});

test('core: myRequests tells a merged slip which slip it went into', () => {
  // สร้าง 2 ใบแผนกเดียวกัน ใช้ mergeRequests (ดูเทสต์ "รวมใบเบิก" เดิมใน test/core.test.js สำหรับ payload)
  // แล้วถามด้วย token ของใบที่ถูกรวม → { stage: 'merged', merged_into: <เลขที่ใบหลัก> }
});
```

- [ ] **ขั้น 2: รัน `npm test` ต้องไม่ผ่าน** · เติมเทสต์ merged ให้ครบโดยใช้ payload ของ `mergeRequests` จากเทสต์เดิม
- [ ] **ขั้น 3: เขียน `myRequests(db, payload, now)` ใน `core.js` แล้ว export**
- [ ] **ขั้น 4: รัน `npm test` ต้องผ่านทั้งหมด**
- [ ] **ขั้น 5: Commit** `git commit -am "myRequests: public status lookup without names"`

### Task A3: Apps Script ตอบ `myRequests` แบบอ่านอย่างเดียว

**ไฟล์:**
- แก้: `docs/apps-script/Code.gs` (ฟังก์ชัน `handle_`), สร้างใหม่ `docs/apps-script/AllInOne.gs` ด้วย `npm run build:gs`
- ทดสอบ: `test/core.test.js` (ใช้ `mockAppsScript()` แบบเทสต์ "public load reads only …")

**Interfaces:**
- ใช้: `BorrowCore.myRequests` จาก A2
- สร้าง: `POST { action: 'myRequests', payload }` → `{ ok: true, result: MyRow[] }` **ไม่มี** `state` · ไม่เข้าคิว (ไม่ใช้ `LockService`) · อ่านเฉพาะแท็บ `requests`, `request_items`
- แก้: `createRequest` ส่ง `token: Utilities.getUuid()` ใน ctx ของ `BorrowCore.run`

- [ ] **ขั้น 1: เขียนเทสต์ที่ยังไม่ผ่าน** — ชื่อ `'Apps Script: myRequests reads only the request tabs and never returns state'`
  ส่ง `createRequest` → อ่าน `made.state.requests[0].token` → ส่ง `myRequests` ด้วย keys นั้น
  ตรวจ: `res.result[0].stage === 'sent'`, `res.state === undefined`, แท็บที่ถูกอ่านมีแค่ `ประวัติการเบิก` และแท็บรายการของใบเบิก (ดูชื่อจริงใน `SHEET_NAMES`)
  (mock ต้องมี `Utilities.getUuid` ถ้ายังไม่มี ให้เพิ่มใน `mockAppsScript()`)
- [ ] **ขั้น 2: รัน `npm test` ต้องไม่ผ่าน**
- [ ] **ขั้น 3: แก้ `handle_`:** ถ้า `body.action === 'myRequests'` → `loadDb_(['requests', 'request_items'])` → `json_({ ok: true, result: BorrowCore.myRequests(db, body.payload || {}, new Date()) })` ก่อนถึงส่วนเข้าคิว
- [ ] **ขั้น 4: `npm run build:gs` แล้ว `npm test` ต้องผ่านทั้งหมด**
- [ ] **ขั้น 5: Commit** `git add docs/apps-script test && git commit -m "Apps Script: read-only myRequests"`

### Task A4: หน้า "ใบเบิกของฉัน" (`#/mine`)

**ไฟล์:**
- แก้: `docs/app.js`, `README.md`

**Interfaces:**
- ใช้: `myRequests` (A2/A3), `STAGE`
- สร้าง: `MINE_KEY = 'my-requests'` ใน localStorage = `[{ request_no, token, at }]` เก็บล่าสุด 30 ใบ ใบใหม่อยู่บน
- สร้าง: `rememberMine(r)` เรียกหลัง `createRequest` สำเร็จ (ใน flow ส่งใบเบิก ก่อน `showSuccess`) · ไม่เก็บถ้าเป็นเจ้าหน้าที่ลงย้อนหลัง
- สร้าง: `store.query(action, payload) -> result` ไม่แตะ `state.db` · โหมดทดลองเรียก `BorrowCore.myRequests(demoDb, payload, new Date())`
- สร้าง: route `mine: { title: 'ใบเบิกของฉัน', render: renderMine }` (ไม่ต้อง PIN) และเพิ่มในเมนู `pub` ของ `renderNav()` ต่อจาก "เบิกพัสดุ"

- [ ] **ขั้น 1: `renderMine(page)`** แสดงการ์ดต่อใบ: เลขที่ · วันเวลา · แผนก · จำนวนรายการ · แถบสถานะ 4 ขั้น (ขั้นปัจจุบันเน้นสี, `ready` สีเขียว "พร้อมรับ มารับได้เลย")
  `missing` = "ไม่พบใบนี้ (อาจถูกลบ)" พร้อมปุ่มลบออกจากเครื่อง · `merged` = "ถูกรวมเข้าใบ {merged_into}"
  ด้านล่าง: ฟอร์ม "เปลี่ยนเครื่อง? ค้นด้วยเลขที่ใบเบิก + นามสกุล" · ปุ่มรีเฟรช + รีเฟรชเองทุก 60 วินาทีเมื่อเปิดหน้าอยู่
  ไม่มีใบในเครื่อง = ข้อความว่าง + ปุ่ม "เบิกพัสดุ"
- [ ] **ขั้น 2:** error `ไม่รู้จักคำสั่ง` → แสดง "ระบบยังไม่รองรับการดูสถานะ (เจ้าหน้าที่ต้องอัปเดต Apps Script)" แทนหน้าพัง
- [ ] **ขั้น 3:** ใน `showSuccess` เพิ่มปุ่ม "ดูสถานะใบเบิก" ไป `#/mine`
- [ ] **ขั้น 4: ตรวจในโหมดทดลอง** (มือถือ iPhone 13 ใน Playwright): ส่งใบเบิก → เปิด `#/mine` เห็นใบ สถานะ "ส่งแล้ว" → เข้าโหมดเจ้าหน้าที่ (admin / 1234) ตั้ง "พร้อมรับ" ผ่าน console `store.act('setStage', …)` → ออก → `#/mine` เห็น "พร้อมรับ" · ค้นด้วยเลขที่ + นามสกุลเจอ · `npm test` ผ่าน
- [ ] **ขั้น 5:** README ส่วน "ความสามารถ" เพิ่มหัวข้อ **ใบเบิกของฉัน** (จำตามเครื่อง + ค้นด้วยเลขที่และนามสกุล · ต้องวาง AllInOne.gs ใหม่และ Deploy → New version)
- [ ] **ขั้น 6: Commit** `git commit -am "My requests page: status by device, lookup by number + last name"`

### Task A5: ปุ่มสถานะของเจ้าหน้าที่

**ไฟล์:**
- แก้: `docs/app.js` (`renderRequests`, หน้ารายละเอียดใบเบิกที่มี `#rq-pdf`)

**Interfaces:**
- ใช้: `setStage`, `markPrinted`, `requestStage`, `STAGE`

- [ ] **ขั้น 1:** หน้ารายละเอียดใบเบิก: ปุ่ม "เริ่มจัด" / "พร้อมรับ" / "ยกเลิกสถานะ" ตามสถานะปัจจุบัน เรียก `store.act('setStage', { ids: [r.id], stage }, { quiet: true })` แบบเดียวกับ `setReceived()` (เปลี่ยนบนจอทันที บันทึกเบื้องหลัง)
- [ ] **ขั้น 2:** รายการใน `renderRequests`: ป้ายสถานะเล็กข้างชื่อ (ใช้ `STAGE`) และตัวกรองเพิ่ม "ต้องจัด" (stage = sent / printed / preparing) ต่อจากตัวกรอง ทั้งหมด / ยังไม่รับ / รับแล้ว ที่มีอยู่
- [ ] **ขั้น 3: ตรวจในโหมดทดลอง:** ตั้งสถานะจากหน้ารายละเอียด → ป้ายในรายการเปลี่ยน → ตัวกรอง "ต้องจัด" นับถูก · `npm test` ผ่าน
- [ ] **ขั้น 4: Commit** `git commit -am "Staff can mark requests preparing / ready"`

---

## ส่วน B: เครื่องพิมพ์ใบเบิกอัตโนมัติ + ปุ่มพิมพ์ตรง

### Task B1: `PdfDoc.print(blob)` และปุ่ม "พิมพ์" บนคอม

**ไฟล์:**
- แก้: `docs/pdf.js`, `docs/app.js` (`downloadPdf` ข้างเคียง, หน้ารายละเอียดใบเบิก, `showSuccess`)

**Interfaces:**
- สร้าง: `PdfDoc.print(blob) -> Promise<void>` ใส่ blob URL ใน `<iframe>` ที่ซ่อนอยู่ → `onload` → `iframe.contentWindow.print()` → ลบ iframe และ `URL.revokeObjectURL` หลัง 60 วินาที · export ในบรรทัด `return { build, … }` ท้าย `pdf.js`
- สร้าง: `canPrintDirect = matchMedia('(pointer: fine)').matches && !PdfDoc.isIOS` (มือถือ/แท็บเล็ตไม่แสดงปุ่ม)

- [ ] **ขั้น 1:** เขียน `PdfDoc.print`
- [ ] **ขั้น 2:** ปุ่ม "พิมพ์" ข้าง "ดาวน์โหลด PDF" ในหน้ารายละเอียดใบเบิก และในป๊อปอัป `showSuccess` (เฉพาะ `canPrintDirect`) → `PdfDoc.build(r, CONFIG.HOSPITAL_NAME, CONFIG.STAFF_NAME)` → `PdfDoc.print`
- [ ] **ขั้น 3: ตรวจ:** Chromium บนคอม (Playwright viewport 1366×800) กด "พิมพ์" ต้องมี iframe ที่ `src` ขึ้นต้น `blob:` และไม่มี error ใน console · iPhone 13 ต้องไม่เห็นปุ่ม · `npm test` ผ่าน
- [ ] **ขั้น 4: Commit** `git commit -am "Print button on computers (no need to save the PDF first)"`

### Task B2: คิวพิมพ์ (กฎใน core)

**ไฟล์:**
- แก้: `docs/core.js`
- ทดสอบ: `test/core.test.js`

**Interfaces:**
- ใช้: `printed_at` จาก A1
- สร้าง: `BorrowCore.printQueue(db, sinceYmd) -> request[]` = ใบที่ `printed_at` ว่าง และ `created_at >= sinceYmd` เรียงเก่า → ใหม่ (ใบที่เจ้าหน้าที่ลงย้อนหลังวันก่อน ๆ ไม่อยู่ในคิว เพราะ `created_at` เป็นวันก่อน)

- [ ] **ขั้น 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```js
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

- [ ] **ขั้น 2: `npm test` ไม่ผ่าน → เขียน `printQueue` + export → `npm run build:gs` → `npm test` ผ่าน**
- [ ] **ขั้น 3: Commit** `git commit -am "Print queue rule"`

### Task B3: หน้า "เครื่องพิมพ์ใบเบิก" (`#/print`)

**ไฟล์:**
- แก้: `docs/app.js`, `docs/config.js`, `README.md`

**Interfaces:**
- ใช้: `printQueue` (B2), `PdfDoc.print` (B1), `markPrinted` (A1), `syncFromSheet()` เดิม
- สร้าง: route `print: { title: 'เครื่องพิมพ์ใบเบิก', render: renderPrintStation, admin: true }` · ตัวแปร `printer = { timers: [], busy: false, log: [] }` และ `leavePrinter()` เรียกใน `render()` แบบเดียวกับ `leaveBoard()`
- สร้าง: `CONFIG.PRINT_STATION` (ค่าตั้งต้น `false`) ใน `docs/config.js` พร้อมคอมเมนต์อธิบาย

- [ ] **ขั้น 1: `renderPrintStation(page)`:** สถานะใหญ่ ("พร้อมพิมพ์ · ตรวจใบใหม่ทุก 1 นาที" / "กำลังพิมพ์ WD69-012") · รายการที่พิมพ์วันนี้พร้อมปุ่ม "พิมพ์ใหม่" (`markPrinted { printed: false }`) · ปุ่ม "พิมพ์ทดสอบ"
  · กล่องวิธีตั้งเครื่อง (shortcut Chrome: `chrome.exe --kiosk-printing --user-data-dir=C:\print-station --app=<URL>/#/print` ตั้งปริ้นเตอร์ USB เป็นเครื่องพิมพ์หลักของ Windows แนะนำสร้างบัญชีเจ้าหน้าที่ `printer` ไว้เฉพาะเครื่องนี้)
- [ ] **ขั้น 2: วนพิมพ์:** ทุก 60 วินาที `syncFromSheet()` → `printQueue(state.db, today())` → พิมพ์ทีละใบ (เว้น 3 วินาที) → `markPrinted` ทีละใบหลังพิมพ์ · `printer.busy` กันรอบซ้อน · เปิด wake lock แบบ `keepAwake()` ของ Live board
- [ ] **ขั้น 3: รหัสหลุด:** ถ้าไม่ใช่เจ้าหน้าที่แล้ว (`!isAdmin()`) หรือ sync ล้มเหลว 3 ครั้งติด → จอเปลี่ยนเป็นสีแดง "หยุดพิมพ์: กรุณาเข้าสู่ระบบใหม่ / ตรวจอินเทอร์เน็ต" ห้ามเงียบ
- [ ] **ขั้น 4: ข้อความผู้เบิก:** `CONFIG.PRINT_STATION === true` → ใน `showSuccess` แทนแถบ "สำคัญ! อย่าลืมบันทึกใบเบิก" ด้วย "ไม่ต้องพิมพ์ · ใบเบิกจะพิมพ์ที่ห้องพัสดุ" และปุ่ม PDF เป็นปุ่มรอง
- [ ] **ขั้น 5: ตรวจในโหมดทดลอง** (แท็บเดียว เพราะ `demoDb` อยู่ในหน่วยความจำของแท็บ): ส่งใบเบิก 2 ใบ → เข้าโหมดเจ้าหน้าที่ (admin/1234) → เปิด `#/print` โดย stub `PdfDoc.print` ให้นับจำนวนครั้ง → พิมพ์ 2 ครั้ง · `#/mine` เป็น "ห้องพัสดุได้รับใบแล้ว" · รีโหลด `#/print` แล้วไม่พิมพ์ซ้ำ · `npm test` ผ่าน
- [ ] **ขั้น 6:** README หัวข้อใหม่ **เครื่องพิมพ์ใบเบิกอัตโนมัติ** (วิธีสร้าง shortcut Chrome, ตั้ง `PRINT_STATION: true`, ข้อจำกัด: คอมต้องเปิดค้าง)
- [ ] **ขั้น 7: Commit** `git commit -am "Print station page: auto-print new slips on the supply-room PC"`

---

## ส่วน C: เมนูเจ้าหน้าที่ใหม่ + หน้างานวันนี้

### Task C1: กฎ "งานวันนี้" ใน core

**ไฟล์:**
- แก้: `docs/core.js`
- ทดสอบ: `test/core.test.js`

**Interfaces:**
- ใช้: `requestStage` (A1)
- สร้าง: `BorrowCore.todayWork(db, todayYmd) -> { toPrep: request[], ready: request[] }`
  `toPrep` = stage `sent` / `printed` / `preparing` สร้างภายใน 7 วันถึง `todayYmd` เรียงเก่า → ใหม่ · `ready` = stage `ready` (ทุกวัน ยังไม่รับของ)

- [ ] **ขั้น 1: เทสต์** `'core: today\'s work lists slips to prepare (last 7 days) and slips waiting for pickup'` — สร้างใบเมื่อ 8 วันก่อน (ไม่อยู่), เมื่อวาน (อยู่ใน toPrep), วันนี้ตั้ง ready (อยู่ใน ready), วันนี้ markReceived (ไม่อยู่ทั้งสอง)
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

- [ ] **ขั้น 1: `renderToday(page)`:** บนสุดตัวเลขวันนี้ (ใบเบิกวันนี้ · ต้องจัด · พร้อมรับ) แล้ว 3 ส่วน:
  **ต้องจัด** (`toPrep` ปุ่ม เริ่มจัด / พร้อมรับ ในแถว) · **รอผู้เบิกมารับ** (`ready` ปุ่ม รับของแล้ว) · **เรื่องด่วน** (ล็อตหมดอายุหรือเหลือ ≤ 30 วัน, ใบส่งของชั่วคราว, ลิงก์ "ของใกล้หมด N รายการ" → `showAlerts('low')`)
  ปุ่มลัด: รับพัสดุเข้า (`receiveBatchForm('')`) · เบิกแทนผู้เบิก · Live board · เครื่องพิมพ์ใบเบิก
- [ ] **ขั้น 2:** เข้าสู่ระบบสำเร็จแล้วไป `#/today` · `currentRoute()` สำหรับเจ้าหน้าที่ที่เปิด `#/` → แสดง `today` · ป๊อปอัปเข้าสู่ระบบ (บรรทัดที่มี `hud-tags`) เปลี่ยนป้ายเป็น งานวันนี้ · ประวัติ · รายงาน · ตั้งค่า
- [ ] **ขั้น 3: ตรวจในโหมดทดลอง** (คอม 1366×800 และ iPhone 13): เมนูเจ้าหน้าที่มี 6 ข้อ · หน้า รายงาน มีแท็บย่อย 4 แท็บ · หน้า ตั้งค่า มีแท็บ บริษัท · ลิงก์เก่า `#/dashboard`, `#/suppliers` ยังเปิดได้และเมนูที่ถูกต้องเป็นสีเลือก · `npm test` ผ่าน
- [ ] **ขั้น 4:** README ส่วน **เมนูเจ้าหน้าที่** เขียนใหม่ตามเมนู 6 ข้อ
- [ ] **ขั้น 5: Commit** `git commit -am "Staff menu by task: Today page, reports and settings absorb dashboard and suppliers"`

### Task C3: รับพัสดุเข้าจากหน้าพัสดุคงเหลือ · กระดิ่งเฉพาะเรื่องด่วน · หน้าแรกผู้เบิก

**ไฟล์:**
- แก้: `docs/app.js` (`renderItems`, `updateBell`, `renderHome`)

- [ ] **ขั้น 1:** `renderItems` (เจ้าหน้าที่): ปุ่ม primary "รับพัสดุเข้า" ใน `head-actions` เรียก `receiveBatchForm('')`
- [ ] **ขั้น 2:** `updateBell`: `n = exp.filter((x) => x.expired || x.days <= 30).length + temp.length` (ของใกล้หมดไม่นับ แต่ยังอยู่ในแท็บของ `showAlerts`) · `aria-label` ปรับตาม
- [ ] **ขั้น 3:** `renderHome` (ผู้ใช้ทั่วไป): การ์ด "เบิกพัสดุ" ขึ้นก่อนแถบ "โปรดอ่านวิธีใช้งาน" และแถบนั้นย่อเป็นบรรทัดเดียวแบบแถบในหน้าเบิก ("ใช้งานครั้งแรก? … อ่านเลย ›")
- [ ] **ขั้น 4: ตรวจในโหมดทดลอง:** iPhone 13 หน้าแรกเห็นปุ่มเบิกพัสดุโดยไม่ต้องเลื่อน · กระดิ่งไม่ขึ้น 99+ จากของใกล้หมด · ปุ่มรับพัสดุเข้าที่หน้าพัสดุคงเหลือเปิดฟอร์มเดียวกับหน้าบริษัท · `npm test` ผ่าน
- [ ] **ขั้น 5: Commit แล้ว push** `git commit -am "Receive from the stock page, bell counts urgent items only, request button first on home" && git push -u origin claude/busy-ride-i0lcp1`

---

## หลังทำเสร็จ (เจ้าหน้าที่ทำเอง)

1. วาง `docs/apps-script/AllInOne.gs` ใหม่ใน Apps Script → บันทึก → Deploy → Manage deployments → New version (ไม่ต้องเปลี่ยน URL)
2. ลองบนเว็บทดสอบ (ลิงก์ preview ของ branch) ก่อนรวมเข้า branch หลัก
3. ตั้งคอมห้องพัสดุตามกล่องวิธีตั้งเครื่องในหน้า `#/print` แล้วเปลี่ยน `PRINT_STATION: true` ใน `docs/config.js`
4. แจ้งแผนก: ไม่ต้องบันทึก/พิมพ์ PDF แล้ว ดูสถานะที่เมนู "ใบเบิกของฉัน"

## นอกขอบเขตรอบนี้ (ทำทีหลังได้)

- แจ้ง LINE เมื่อใบเบิก "พร้อมรับ" · ดูใบเบิกทั้งแผนก · เบิกเหมือนครั้งก่อน / รายการที่แผนกเบิกบ่อย · ใบจัดของเรียงตามสถานที่เก็บ · รายการสั่งซื้อแยกตามบริษัท

## วิธีเปิดโหมดทดลองบนเครื่อง (ไม่แตะชีตจริง)

เสิร์ฟ `docs/` ด้วย Node `http` แล้วตอบ `/config.js` โดยแทน `API_URL: '…'` เป็น `API_URL: ''` (ห้ามแก้ไฟล์ `docs/config.js` จริง)
แล้วเปิดด้วย Playwright (`require('playwright')` มีในเครื่องแล้ว) · เจ้าหน้าที่ในโหมดทดลอง: ชื่อผู้ใช้ `admin` รหัส `1234`
