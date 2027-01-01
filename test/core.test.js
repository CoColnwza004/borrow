const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../docs/core.js');
const SEED = require('../docs/seed-data.js');
// ข้อมูลพัสดุจริง (docs/seed-data.js): จำนวนรายการ และยอดตั้งต้นของพัสดุตาม id
const N = SEED.items.length;
const Q = (id) => SEED.items[id - 1][4];

const admin = { isAdmin: true };
const user = { isAdmin: false };

const person = { borrower_name: 'สมชาย ใจดี', department: 'งานธุรการ' };
// ข้อมูลเล็ก ๆ สำหรับทดสอบกฎ (แยกจากข้อมูลจริงใน docs/seed-data.js)
const FIXTURE = {
  departments: [['งานธุรการ', ''], ['ICU', 'งานการพยาบาลผู้ป่วยหนัก']],
  categories: ['ทั่วไป'],
  items: [
    ['OF-001', 'กระดาษ A4', 'ทั่วไป', 'รีม', 120, 20, 'คลัง'],
    ['MD-005', 'ถุงมือ M', 'ทั่วไป', 'กล่อง', 6, 1, 'คลัง'],
    ['MD-006', 'ผ้าก๊อซ', 'ทั่วไป', 'ห่อ', 3, 1, 'คลัง'],
  ],
};

test('core: withdraw deducts stock immediately and records the time to the second', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 5 }] }, { now: new Date('2026-10-24T09:15:42') });
  const r = db.requests.find((x) => x.id === id);
  assert.equal(r.status, 'issued');
  assert.match(r.request_no, /^WD69-001$/);
  assert.equal(r.created_at, '2026-10-24 09:15:42');
  assert.equal(paper.available_qty, 115);
  assert.deepEqual([db.movements.at(-1).type, db.movements.at(-1).qty, db.movements.at(-1).created_at], ['withdraw', -5, '2026-10-24 09:15:42']);
  assert.equal(Core.thaiStamp(r.created_at), '24/10/2569 09:15:42');
  assert.equal(Core.thaiStamp('2026-10-01 08:05'), '1/10/2569 08:05'); // ข้อมูลเก่าไม่มีวินาที
});

test('core: borrowing is gone — no due date, no borrow request numbers, no return/approve actions', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const gloves = db.items.find((i) => i.code === 'MD-005');
  // ส่ง type/due_date แบบระบบเดิมมาก็ได้ใบเบิกธรรมดา
  const id = Core.run(db, 'createRequest', { ...person, type: 'borrow', due_date: '2099-12-31', items: [{ item_id: gloves.id, qty: 2 }] }, user);
  const r = db.requests.find((x) => x.id === id);
  assert.match(r.request_no, /^WD/);
  assert.deepEqual(Object.keys(r).sort(), [...Core.TABLES.requests].sort());
  assert.equal(gloves.available_qty, 4);
  for (const a of ['returnItems', 'approve', 'reject', 'cancelRequest']) assert.throws(() => Core.run(db, a, { id }, admin), /ไม่รู้จักคำสั่ง/);
  assert.equal(Core.TYPES, undefined);
  assert.equal(Core.KINDS, undefined);
  assert.equal(Core.autoReturnDue, undefined);
  assert.ok(!Core.TABLES.items.includes('total_qty') && !Core.TABLES.items.includes('kind'));
  assert.ok(!Core.TABLES.requests.some((c) => /due|return|borrow_date|type|approved/.test(c)));
});

test('core: validation for department, name, items and inactive items', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const w = { ...person, items: [{ item_id: paper.id, qty: 1 }] };
  assert.throws(() => Core.run(db, 'createRequest', { ...w, borrower_name: ' ' }, user), /ชื่อผู้เบิก/);
  assert.throws(() => Core.run(db, 'createRequest', { ...w, department: 'แผนกที่ไม่มี' }, user), /แผนกจากรายการ/);
  assert.throws(() => Core.run(db, 'createRequest', { ...w, items: [] }, user), /อย่างน้อย 1/);
  assert.throws(() => Core.run(db, 'createRequest', { ...w, items: [{ item_id: paper.id, qty: 0 }] }, user), /จำนวน/);
  paper.active = 0;
  assert.throws(() => Core.run(db, 'createRequest', w, user), /ปิดใช้งาน/);
  assert.equal(db.requests.length, 0);
  assert.equal(paper.available_qty, 120);
});

test('core: receiving stock records the company, expiry date and delivery note; companies are managed like departments', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  Core.run(db, 'addMaster', { table: 'suppliers', name: 'บริษัท เอ บี ซี จำกัด' }, admin);
  assert.deepEqual(db.suppliers, [{ name: 'บริษัท เอ บี ซี จำกัด' }]);
  assert.throws(() => Core.run(db, 'addMaster', { table: 'suppliers', name: 'บริษัท เอ บี ซี จำกัด' }, admin), /มีชื่อนี้อยู่แล้ว/);
  assert.throws(() => Core.run(db, 'addMaster', { table: 'suppliers', name: 'x' }, user), /PIN/);
  assert.equal(db.departments.length, 2, 'ไม่ไปเพิ่มเป็นแผนก');
  Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 30, supplier: 'บริษัท เอ บี ซี จำกัด', expiry_date: '2027-06-30', delivery_no: 'IV-2569/0012' }, admin);
  const m = db.movements.at(-1);
  assert.deepEqual([m.type, m.qty, m.supplier, m.expiry_date, m.delivery_no], ['receive', 30, 'บริษัท เอ บี ซี จำกัด', '2027-06-30', 'IV-2569/0012']);
  assert.equal(paper.available_qty, 150);
  assert.throws(() => Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 1, expiry_date: '30/06/2570' }, admin), /วันหมดอายุไม่ถูกต้อง/);
  // ไม่ใส่ก็รับเข้าได้ (ไม่บังคับ)
  Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 1 }, admin);
  assert.deepEqual([db.movements.at(-1).supplier, db.movements.at(-1).expiry_date, db.movements.at(-1).delivery_no], ['', '', '']);
  Core.run(db, 'removeMaster', { table: 'suppliers', name: 'บริษัท เอ บี ซี จำกัด' }, admin);
  assert.equal(db.suppliers.length, 0);
  // ข้อมูลเดิมที่ยังไม่มีคอลัมน์บริษัท/วันหมดอายุ อ่านได้
  const old = Core.normalize({ movements: [{ id: 1, created_at: '2026-01-01 08:00', item_id: 1, type: 'receive', qty: 5, available_after: 5 }] });
  assert.deepEqual([old.movements[0].supplier, old.movements[0].expiry_date, old.suppliers.length], ['', '', 0]);
});

test('core: new items get the next item code automatically (NSO-301 → NSO-302), with the first receive lot', () => {
  const db = Core.seed(new Date(), SEED);
  assert.equal(Core.nextItemCode(db.items), 'NSO-302');
  const id = Core.run(db, 'saveItem', { name: 'ถุงมือไนไตรล์ S', unit: 'กล่อง', initial_qty: 20, supplier: 'บ.ทดสอบ', expiry_date: '2028-01-31', delivery_no: 'DN-77' }, admin);
  const it = db.items.find((i) => i.id === id);
  assert.equal(it.code, 'NSO-302');
  assert.equal(it.available_qty, 20);
  assert.deepEqual([db.movements.at(-1).supplier, db.movements.at(-1).expiry_date, db.movements.at(-1).delivery_no], ['บ.ทดสอบ', '2028-01-31', 'DN-77']);
  assert.equal(Core.run(db, 'saveItem', { name: 'ถัดไป' }, admin) && db.items.at(-1).code, 'NSO-303');
  assert.throws(() => Core.run(db, 'saveItem', { code: 'NSO-001', name: 'ซ้ำ' }, admin), /มีอยู่แล้ว/);
  assert.equal(Core.nextItemCode([]), 'NSO-001');
  assert.equal(Core.nextItemCode([{ code: 'A-9' }, { code: 'A-10' }, { code: 'X' }]), 'A-11');
  // แถวที่พิมพ์ในชีตเองโดยไม่ใส่รหัส ได้รหัสถัดไปให้
  const loaded = Core.normalize({ items: [{ id: 1, code: 'NSO-007', name: 'a', available_qty: 1 }, { name: 'ของใหม่', available_qty: 3 }] });
  assert.equal(loaded.items[1].code, 'NSO-008');
});

test('core: staff can delete a withdraw slip, optionally returning its stock; the slip number is never reused', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const gloves = db.items.find((i) => i.code === 'MD-005');
  const a = Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 10 }, { item_id: gloves.id, qty: 2 }] }, user);
  const b = Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 5 }] }, user);
  assert.throws(() => Core.run(db, 'deleteRequest', { id: a }, user), /PIN/);
  // ลบพร้อมคืนสต็อก
  assert.match(Core.run(db, 'deleteRequest', { id: a, restock: true }, admin), /^WD\d\d-001$/);
  assert.deepEqual([paper.available_qty, gloves.available_qty], [115, 6]);
  assert.deepEqual(db.movements.slice(-2).map((m) => [m.type, m.qty, m.note]), [['cancel', 10, 'ลบใบเบิก ' + db.movements.at(-1).request_no], ['cancel', 2, 'ลบใบเบิก ' + db.movements.at(-1).request_no]]);
  assert.equal(db.requests.length, 1);
  assert.ok(!db.request_items.some((l) => l.request_id === a));
  // ลบโดยไม่คืนสต็อก
  Core.run(db, 'deleteRequest', { id: b }, admin);
  assert.equal(paper.available_qty, 115);
  assert.equal(db.requests.length, 0);
  assert.throws(() => Core.run(db, 'deleteRequest', { id: b }, admin), /ไม่พบใบเบิก/);
  // ใบใหม่ไม่ใช้เลขที่ของใบที่ลบไปแล้ว
  const c = Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 1 }] }, user);
  assert.match(db.requests.find((r) => r.id === c).request_no, /-003$/);
});

test('core: withdrawing more than stock goes negative; receiving new stock offsets it', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const admin = { isAdmin: true };
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 125 }] }, user);
  assert.equal(db.requests.find((r) => r.id === id).status, 'issued');
  assert.equal(paper.available_qty, -5);
  // เบิกตอนของหมด (ติดลบอยู่แล้ว) ก็ยังได้
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 3 }] }, user);
  assert.equal(paper.available_qty, -8);
  // ติดลบต้องอยู่หลังโหลดจากชีต (ไม่ถูกปัดเป็น 0)
  const reloaded = Core.normalize(JSON.parse(JSON.stringify(db)));
  assert.equal(reloaded.items.find((i) => i.id === paper.id).available_qty, -8);
  // รับเข้า 20 หักล้างยอดค้าง เหลือ 12
  Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 20 }, admin);
  assert.equal(paper.available_qty, 12);
  // ตัดชำรุดเกินยอดในระบบได้ (ยอดติดลบ)
  Core.run(db, 'stock', { item_id: paper.id, type: 'lost', qty: 13 }, admin);
  assert.equal(paper.available_qty, -1);
});

test('core: withdrawing beyond stock (negative) is charged in full on the slip and in reports', () => {
  const db = Core.seed(new Date('2026-10-01T08:00:00'), FIXTURE);
  const gauze = db.items.find((i) => i.code === 'MD-006'); // คงเหลือ 3
  const paper = db.items.find((i) => i.code === 'OF-001'); // คงเหลือ 120
  Core.run(db, 'saveItem', { ...gauze, price: 10 }, admin);
  Core.run(db, 'saveItem', { ...paper, price: 100 }, admin);
  const at = (d) => ({ isAdmin: true, now: new Date(d + 'T09:00:00') });
  // เหลือ 3 เบิก 5: คิดเงินครบ 5 ห่อ (บันทึกว่าเกินยอดคงเหลือ 2 ห่อ) · กระดาษมีของพอ
  const a = Core.run(db, 'createRequest', { ...person, items: [{ item_id: gauze.id, qty: 5 }, { item_id: paper.id, qty: 1 }] }, at('2026-10-02'));
  assert.equal(gauze.available_qty, -2);
  const line = (id, item) => Core.lines(db, id).find((l) => l.item_id === item.id);
  assert.deepEqual([line(a, gauze).short_qty, line(a, paper).short_qty], [2, 0]);
  assert.equal(Core.requestValue(db, a), 150);
  // ติดลบอยู่แล้ว: ยังคิดเงินเต็ม
  const b = Core.run(db, 'createRequest', { ...person, items: [{ item_id: gauze.id, qty: 4 }] }, at('2026-10-03'));
  assert.equal(Core.requestValue(db, b), 40);
  // รายงานใช้มูลค่าเดียวกัน
  const m = Core.monthlySummary(db, '2026-10');
  assert.equal(m.totals.withdraw_value, 190);
  assert.equal(Core.stockSummary(db, '2026-10').items.find((x) => x.code === 'MD-006').issued_value, 90);
  const L = Core.ledgerSummary(db, '2026-10-01', '2026-10-31').items.find((x) => x.code === 'MD-006');
  assert.deepEqual([L.open_value, L.out_qty, L.out_value, L.close_qty, L.close_value], [30, 9, 90, -6, -60]);
  // (1) + (2) − (3) = (4)
  assert.equal(L.open_value + L.in_value - L.out_value, L.close_value);
  const log = Core.sheetData(db).log.rows.find((r) => r[1] === db.requests[0].request_no && r[4] === 'MD-006');
  assert.equal(log[9], 50);
  // แก้ใบ: ลดจาก 5 เหลือ 4 = คืนส่วนที่ติดลบก่อน (คิดเงินตามจำนวนใหม่)
  Core.run(db, 'editRequest', { id: a, ...person, items: [{ item_id: gauze.id, qty: 4 }, { item_id: paper.id, qty: 1 }] }, admin);
  assert.equal(line(a, gauze).short_qty, 1);
  assert.equal(Core.requestValue(db, a), 140);
  Core.run(db, 'editRequest', { id: a, ...person, items: [{ item_id: gauze.id, qty: 2 }, { item_id: paper.id, qty: 1 }] }, admin);
  assert.equal(Core.requestValue(db, a), 120);
  // เพิ่มจำนวนตอนยอดติดลบ = บันทึกส่วนที่เกินยอด แต่คิดเงินเต็ม
  Core.run(db, 'editRequest', { id: a, ...person, items: [{ item_id: gauze.id, qty: 3 }, { item_id: paper.id, qty: 2 }] }, admin);
  assert.deepEqual([line(a, gauze).short_qty, line(a, paper).short_qty], [1, 0]);
  assert.equal(Core.requestValue(db, a), 230);
  // รวมใบ: คงรายการที่เลือกไว้
  Core.run(db, 'mergeRequests', { id: a, ids: [b] }, admin);
  assert.equal(Core.requestValue(db, a), 230);
  // บันทึกลงชีตแล้วโหลดกลับ: ค่าเดิม
  const back = Core.normalize(JSON.parse(JSON.stringify(db)));
  assert.equal(Core.requestValue(back, a), 230);
});

test('core: material ledger balances when a negative balance is refilled in the same period', () => {
  const db = Core.seed(new Date('2026-10-01T08:00:00'), FIXTURE);
  const gauze = db.items.find((i) => i.code === 'MD-006'); // คงเหลือ 3
  Core.run(db, 'saveItem', { ...gauze, price: 25 }, admin);
  const at = (d) => ({ isAdmin: true, now: new Date(d + 'T09:00:00') });
  // เหลือ 3 เบิก 5 = 125 บาท (ไม่ใช่ 75) · รับเข้า 10 @25 = 250 · คงเหลือ 8 = 200
  const a = Core.run(db, 'createRequest', { ...person, items: [{ item_id: gauze.id, qty: 5 }] }, at('2026-10-02'));
  assert.equal(Core.requestValue(db, a), 125);
  Core.run(db, 'stock', { item_id: gauze.id, type: 'receive', qty: 10, price: 25, supplier: 'บริษัท ก', delivery_no: 'D1' }, at('2026-10-05'));
  const L = Core.ledgerSummary(db, '2026-10-01', '2026-10-31');
  const r = L.items.find((x) => x.code === 'MD-006');
  assert.deepEqual([r.open_value, r.in_value, r.out_value, r.close_value], [75, 250, 125, 200]);
  const t = L.totals;
  assert.equal(Math.round((t.open_value + t.in_value - t.out_value) * 100) / 100, t.close_value);
});

test('core: slips saved before the short_qty column get it from stock history', () => {
  const db = Core.seed(new Date('2026-10-01T08:00:00'), FIXTURE);
  const gauze = db.items.find((i) => i.code === 'MD-006'); // คงเหลือ 3
  Core.run(db, 'saveItem', { ...gauze, price: 10 }, admin);
  const a = Core.run(db, 'createRequest', { ...person, items: [{ item_id: gauze.id, qty: 5 }] }, user);
  const b = Core.run(db, 'createRequest', { ...person, items: [{ item_id: gauze.id, qty: 1 }] }, user);
  Core.run(db, 'editRequest', { id: a, ...person, items: [{ item_id: gauze.id, qty: 4 }] }, admin);
  const old = JSON.parse(JSON.stringify(db));
  old.request_items.forEach((l) => { delete l.short_qty; });
  const back = Core.normalize(old);
  assert.deepEqual(back.request_items.map((l) => l.short_qty), [1, 1]);
  assert.equal(Core.requestValue(back, a), 40);
  assert.equal(Core.requestValue(back, b), 10);
});

test('core: rows from the old borrow system still load as withdrawals', () => {
  const db = Core.normalize({
    items: [{ id: 1, code: 'X', name: 'old', total_qty: 5, available_qty: 2, active: 1, kind: 'borrow' }],
    requests: [{ id: 1, request_no: 'BR2601-0001', borrower_name: 'a', department: 'b', status: 'borrowed', type: 'borrow', due_date: '2026-01-31' }],
    request_items: [{ request_id: 1, item_id: 1, qty: 3, returned_qty: 0, lost_qty: 0 }],
  });
  assert.deepEqual(db.items[0], { id: 1, code: 'X', name: 'old', category: '', unit: 'ชิ้น', available_qty: 2, min_qty: 0, location: '', active: 1, price: 0, pack_qty: '', pack_unit: '' });
  assert.equal(db.requests[0].status, 'issued');
  assert.equal(db.requests[0].due_date, undefined);
  assert.deepEqual(db.request_items[0], { request_id: 1, item_id: 1, qty: 3, price: 0, short_qty: 0 });
  assert.equal(Core.fieldOf('requests', 'ผู้เบิก/ผู้ยืม'), 'borrower_name'); // หัวคอลัมน์เดิมในชีต
  assert.equal(Core.fieldOf('requests', 'ผู้เบิก'), 'borrower_name');
});

function mockAppsScript() {
  const sheets = {};
  const logs = [];
  const mkSheet = (name) => {
    const sh = {
      data: [],
      writes: 0,
      getLastRow: () => sh.data.length,
      // เหมือน Sheets จริง: ได้ตารางสี่เหลี่ยม ช่องว่าง = ''
      getDataRange: () => {
        sh.reads = (sh.reads || 0) + 1;
        const w = Math.max(0, ...sh.data.map((r) => r.length));
        return { getValues: () => (sh.data.length ? sh.data : [[]]).map((r) => Array.from({ length: Math.max(w, 1) }, (_, j) => r[j] ?? '')) };
      },
      clearContents: () => { sh.data = []; },
      clear: () => { sh.data = []; sh.cleared = (sh.cleared || 0) + 1; },
      insertRowsAfter: (pos, k) => { sh.data.splice(pos, 0, ...Array.from({ length: k }, () => [])); sh.inserts = (sh.inserts || 0) + 1; },
      getRange: (r, c, nr) => ({
        setNumberFormat() { return this; },
        setFontWeight() { return this; },
        setBackground() { return this; },
        setFontColor() { return this; },
        setVerticalAlignment() { return this; },
        setWrap() { return this; },
        // เขียนทับเฉพาะช่วงที่กำหนด แถว/คอลัมน์นอกช่วงยังอยู่ (เหมือน Sheets จริง)
        setValues: (rows) => {
          sh.writes++;
          sh.rowsWritten = (sh.rowsWritten || 0) + rows.length;
          rows.forEach((row, i) => { const t = sh.data[r - 1 + i] || []; row.forEach((v, j) => { t[c - 1 + j] = v; }); sh.data[r - 1 + i] = t; });
        },
      }),
      setFrozenRows() {},
      setFrozenColumns() {},
      autoResizeColumns() {},
      setColumnWidth() {},
      setName: (n) => { delete sheets[name]; sheets[n] = sh; name = n; },
    };
    sheets[name] = sh;
    return sh;
  };
  const triggers = [];
  const cache = new Map();
  const props = new Map();
  const fetched = [];
  // LINE API จำลอง: fail(url, body) คืน true = ตอบ 400 · สร้าง rich menu ได้ id RM1 · list มีเมนูเก่า 1 อัน + เมนูอื่น 1 อัน
  const line = { fail: null };
  const ScriptApp = {
    getProjectTriggers: () => triggers.slice(),
    deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
    newTrigger: (fn) => {
      const b = { timeBased: () => b, everyDays: () => b, everyHours: () => b, atHour: () => b, nearMinute: () => b,
        create: () => { const t = { getHandlerFunction: () => fn }; triggers.push(t); return t; } };
      return b;
    },
  };
  const order = [];
  const ss = {
    setActiveSheet: (sh) => { ss.active = sh; },
    moveActiveSheet: (pos) => { const name = Object.keys(sheets).find((k) => sheets[k] === ss.active); order.splice(pos - 1, 0, name); },
    getSheetByName: (n) => sheets[n] || null, insertSheet: mkSheet, getSpreadsheetTimeZone: () => 'Asia/Bangkok',
    deleteSheet: (sh) => { delete sheets[Object.keys(sheets).find((k) => sheets[k] === sh)]; },
    getUrl: () => 'https://docs.google.com/spreadsheets/d/TEST/edit', getName: () => 'พัสดุ รพ.' };
  const ctx = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush: () => {} },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ScriptApp,
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ body: s, setMimeType() { return this; } }) },
    Utilities: { formatDate: (d) => d.toISOString().slice(0, 10), base64Decode: (s) => [...Buffer.from(s, 'base64')], getUuid: () => require('crypto').randomUUID() },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => { props.set(k, String(v)); } }) },
    UrlFetchApp: {
      fetch: (url, opt) => {
        const body = typeof opt.payload === 'string' ? JSON.parse(opt.payload) : opt.payload;
        fetched.push({ url, opt, body });
        const bad = line.fail && line.fail(url, body);
        const text = bad ? '{"message":"invalid"}' : url.endsWith('/richmenu') ? '{"richMenuId":"RM1"}'
          : url.endsWith('/richmenu/list') ? '{"richmenus":[{"richMenuId":"OLD","name":"เมนูพัสดุ"},{"richMenuId":"KEEP","name":"เมนูอื่น"}]}' : '{}';
        return { getResponseCode: () => (bad ? 400 : 200), getContentText: () => text };
      },
    },
    Logger: { log: (m) => { logs.push(m); } },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => { cache.set(k, v); }, remove: (k) => { cache.delete(k); } }) },
  });
  return { sheets, ctx, triggers, order, logs, cache, props, fetched, line };
}

test('Apps Script: only changed tabs are rewritten, shrinking tabs leave no stale rows', () => {
  const { sheets, ctx } = mockAppsScript();
  for (const f of ['core.js', 'apps-script/Code.gs', 'apps-script/Line.gs', 'seed-data.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs', f), 'utf8'), ctx);
  ctx.setup();
  const writes = () => Object.fromEntries(Object.entries(sheets).map(([k, v]) => [k, v.writes]));
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  let before = writes();
  assert.equal(post({ action: 'load' }).ok, true);
  assert.deepEqual(writes(), before, 'load ไม่เขียนชีต');
  before = writes();
  assert.equal(post({ action: 'createRequest', payload: { borrower_name: 'ก ข', department: 'ICU', items: [{ item_id: 2, qty: 1 }] } }).ok, true);
  const after = writes();
  for (const t of ['อุปกรณ์', 'ประวัติการเบิก', 'รายการในคำขอ', 'ประวัติสต็อก', 'รายการเบิก']) assert.equal(after[t], before[t] + 1, t);
  for (const t of ['หน่วยงาน', 'หมวดหมู่']) assert.equal(after[t], before[t], t + ' ไม่ต้องเขียนใหม่');
  assert.deepEqual(Object.keys(sheets).sort(), ['บริษัท', 'หน่วยนับ', 'สถานที่เก็บ', 'งบประมาณแผนก', 'ประวัติการเบิก', 'ประวัติสต็อก', 'รายการในคำขอ', 'รายการเบิก', 'หน่วยงาน', 'หมวดหมู่', 'อุปกรณ์'].sort());
  // ลบแผนก: แท็บสั้นลง ต้องไม่มีแถวเก่าค้าง
  assert.equal(post({ action: 'removeMaster', payload: { table: 'departments', name: 'ICU' }, pin: '1234' }).ok, true);
  assert.equal(sheets['หน่วยงาน'].data.length, 22);
  assert.ok(!sheets['หน่วยงาน'].data.some((r) => r[0] === 'ICU'));
  const reloaded = post({ action: 'load', pin: '1234' }).state;
  assert.equal(reloaded.departments.length, 21);
  assert.equal(reloaded.items.find((i) => i.id === 2).available_qty, Q(2) - 1);
});

test('Apps Script: old "คำขอยืม" tab is renamed to "ประวัติการเบิก" and keeps its data', () => {
  const { sheets, ctx } = mockAppsScript();
  for (const f of ['core.js', 'apps-script/Code.gs', 'apps-script/Line.gs', 'seed-data.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs', f), 'utf8'), ctx);
  ctx.setup();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  post({ action: 'createRequest', payload: { borrower_name: 'ผู้เบิกเดิม', department: 'ICU', items: [{ item_id: 2, qty: 1 }] } });
  // จำลองชีตเวอร์ชันก่อน: แท็บชื่อ คำขอยืม หัวคอลัมน์อังกฤษ
  const C = require('../docs/core.js');
  const old = sheets['ประวัติการเบิก'];
  const hdr = old.data[0].map((h) => C.fieldOf('requests', h));
  old.data[0] = hdr;
  old.setName('คำขอยืม');
  assert.ok(sheets['คำขอยืม'] && !sheets['ประวัติการเบิก']);
  const st = post({ action: 'load', pin: '1234' }).state;
  assert.ok(sheets['ประวัติการเบิก'] && !sheets['คำขอยืม'], 'tab renamed');
  assert.equal(st.requests.length, 1);
  assert.equal(st.requests[0].borrower_name, 'ผู้เบิกเดิม');
  // บันทึกครั้งถัดไปเขียนหัวคอลัมน์ภาษาไทย
  post({ action: 'createRequest', payload: { borrower_name: 'คนใหม่', department: 'ER', items: [{ item_id: 2, qty: 1 }] } });
  assert.equal(sheets['ประวัติการเบิก'].data[0][0], 'เลขที่');
  assert.equal(post({ action: 'load', pin: '1234' }).state.requests.length, 2);
});

test('Apps Script: public load reads only the items/departments/categories tabs, staff load and saves read everything and report timings', () => {
  const { sheets, ctx, cache } = mockAppsScript();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/core.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/Code.gs'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/seed-data.js'), 'utf8'), ctx);
  ctx.setup();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  const made = post({ action: 'createRequest', payload: { borrower_name: 'ก', department: 'ICU', items: [{ item_id: 2, qty: 1 }, { item_id: 200, qty: 1 }] } });
  assert.equal(made.ok, true);
  assert.deepEqual(Object.keys(made.ms).sort(), ['read', 'run', 'total', 'wait', 'write']);
  assert.equal(made.sheet, undefined, 'บันทึกไม่ต้องส่งลิงก์ชีต/สถานะ LINE');
  cache.clear();
  Object.values(sheets).forEach((sh) => { sh.reads = 0; });
  const pub = post({ action: 'load' });
  assert.equal(pub.ok, true);
  assert.equal(pub.state.items.length, N);
  assert.ok(pub.state.departments.length > 0);
  assert.deepEqual(pub.state.requests, []);
  assert.deepEqual(Object.keys(sheets).filter((n) => sheets[n].reads).sort(), ['หน่วยงาน', 'หมวดหมู่', 'อุปกรณ์'].sort());
  const staff = post({ action: 'load', pin: '1234' });
  assert.equal(staff.state.requests.length, 1);
  assert.equal(staff.sheet.name, 'พัสดุ รพ.');
  // แก้หลายแถวที่อยู่ห่างกันในแท็บพัสดุ = เขียนเป็นช่วงเดียว
  const before = sheets['อุปกรณ์'].writes;
  post({ action: 'createRequest', payload: { borrower_name: 'ข', department: 'ICU', items: [3, 50, 150, 250].map((id) => ({ item_id: id, qty: 1 })) } });
  assert.equal(sheets['อุปกรณ์'].writes - before, 1);
});

test('Apps Script: setup + doPost round-trip through mocked Google Sheets', () => {
  const { sheets, ctx } = mockAppsScript();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/core.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/Code.gs'), 'utf8'), ctx);
  assert.throws(() => ctx.setup(), /SeedData/);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/seed-data.js'), 'utf8'), ctx);
  ctx.setup();
  assert.equal(sheets['อุปกรณ์'].data.length, N + 1);
  assert.equal(sheets['หน่วยงาน'].data.length, 23);
  assert.equal(sheets['พัสดุที่ถูกยืมอยู่'], undefined);
  ctx.setup(); // ยังไม่มีการเบิก รันซ้ำได้

  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  const icu = { borrower_name: 'สมชาย ใจดี', department: 'ICU' };
  const create = post({ action: 'createRequest', payload: { ...icu, items: [{ item_id: 2, qty: 2 }] } });
  assert.equal(create.ok, true);
  assert.throws(() => ctx.setup(), /มีรายการเบิกในชีตแล้ว/);
  const second = post({ action: 'createRequest', payload: { ...icu, items: [{ item_id: 4, qty: 1 }] } });
  assert.equal(second.ok, true);
  assert.equal(post({ action: 'stock', payload: { item_id: 4, type: 'receive', qty: 1 }, pin: 'wrong' }).ok, false);
  // ผู้ใช้ทั่วไป (ไม่มี PIN) ไม่เห็นประวัติ เห็นเฉพาะใบที่ตัวเองเพิ่งส่ง
  assert.deepEqual(create.state.requests.map((r) => r.id), [create.result]);
  assert.equal(create.state.request_items.length, 1);
  assert.equal(create.state.movements.length, 0);
  const pub = JSON.parse(ctx.doGet().body).state;
  assert.equal(pub.requests.length, 0);
  assert.equal(pub.items.length, N);
  assert.equal(pub.departments.length, 22);
  assert.equal(post({ action: 'load', pin: 'wrong' }).state.requests.length, 0);
  // ลิงก์ Google Sheet ส่งให้เฉพาะเจ้าหน้าที่
  assert.equal(post({ action: 'load', pin: 'wrong' }).sheet, undefined);
  assert.equal(post({ action: 'load', pin: '1234' }).sheet.url, 'https://docs.google.com/spreadsheets/d/TEST/edit');
  // reload from "sheet" text values (เจ้าหน้าที่เห็นครบ)
  const loaded = post({ action: 'load', pin: '1234' }).state;
  assert.equal(loaded.items.find((i) => i.id === 2).available_qty, Q(2) - 2);
  assert.equal(loaded.items.find((i) => i.id === 2).kind, undefined);
  assert.equal(loaded.items.find((i) => i.id === 4).available_qty, Q(4) - 1);
  assert.equal(loaded.departments.find((d) => d.name === 'ICU').full_name, 'งานการพยาบาลผู้ป่วยหนัก');
  assert.deepEqual(loaded.requests.sort((a, b) => a.id - b.id).map((r) => [r.request_no.slice(0, 2), r.status]), [['WD', 'issued'], ['WD', 'issued']]);
  assert.match(loaded.requests[0].created_at, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
});

test('Apps Script: saves write only the rows that changed, and the sheet matches a full rewrite', () => {
  const { sheets, ctx } = mockAppsScript();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/AllInOne.gs'), 'utf8'), ctx);
  ctx.setup();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  for (let k = 0; k < 30; k++) assert.equal(post({ action: 'createRequest', payload: { borrower_name: 'คน ' + k, department: 'ICU', items: [{ item_id: 1 + (k % 5), qty: 1 }, { item_id: 9, qty: 2 }] } }).ok, true);
  const rows = (t) => Object.fromEntries(Object.entries(sheets).map(([n, sh]) => [n, sh.rowsWritten || 0]));
  const before = rows();
  assert.equal(post({ action: 'createRequest', payload: { borrower_name: 'คนล่าสุด', department: 'ER', items: [{ item_id: 2, qty: 3 }] } }).ok, true);
  const after = rows();
  const wrote = (n) => after[n] - before[n];
  assert.equal(wrote('อุปกรณ์'), 1, 'แก้เฉพาะแถวพัสดุที่ถูกเบิก');
  assert.equal(wrote('ประวัติสต็อก'), 1, 'ต่อท้าย 1 แถว');
  assert.equal(wrote('รายการในคำขอ'), 1);
  assert.equal(wrote('ประวัติการเบิก'), 1, 'แทรกใบใหม่บนสุด');
  assert.equal(wrote('รายการเบิก'), 1);
  assert.equal(sheets['ประวัติการเบิก'].data[1][2], 'คนล่าสุด');
  // เนื้อหาในชีตต้องเหมือนการเขียนใหม่ทั้งแท็บทุกตัวอักษร
  const st = post({ action: 'load', pin: '1234' }).state;
  const full = Core.sheetData(Core.normalize(st));
  const names = { items: 'อุปกรณ์', requests: 'ประวัติการเบิก', request_items: 'รายการในคำขอ', movements: 'ประวัติสต็อก', log: 'รายการเบิก', departments: 'หน่วยงาน' };
  for (const [t, n] of Object.entries(names)) {
    assert.deepEqual(JSON.parse(JSON.stringify(sheets[n].data)), [full[t].header, ...full[t].rows].map((r) => r.map(String)), n);
  }
});

test('Apps Script: บริษัท tab, receive lot columns and deleting a slip round-trip through the sheet', () => {
  const { sheets, ctx } = mockAppsScript();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/AllInOne.gs'), 'utf8'), ctx);
  ctx.setup();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  assert.equal(post({ action: 'addMaster', payload: { table: 'suppliers', name: 'บริษัท ก จำกัด' }, pin: '1234' }).ok, true);
  assert.deepEqual(sheets['บริษัท'].data, [['name', 'contact', 'phone', 'email', 'note', 'active'], ['บริษัท ก จำกัด', '', '', '', '', '']]);
  assert.equal(post({ action: 'stock', payload: { item_id: 3, type: 'receive', qty: 7, supplier: 'บริษัท ก จำกัด', expiry_date: '2027-03-31', delivery_no: 'IV-1' }, pin: '1234' }).ok, true);
  const mv = sheets['ประวัติสต็อก'];
  const h = mv.data[0];
  const last = mv.data.at(-1);
  assert.deepEqual([last[h.indexOf('supplier')], last[h.indexOf('expiry_date')], last[h.indexOf('delivery_no')]], ['บริษัท ก จำกัด', '2027-03-31', 'IV-1']);
  const w = post({ action: 'createRequest', payload: { borrower_name: 'ก', department: 'ICU', items: [{ item_id: 3, qty: 2 }] } });
  const del = post({ action: 'deleteRequest', payload: { id: w.result, restock: true }, pin: '1234' });
  assert.equal(del.ok, true, del.error);
  const st = post({ action: 'load', pin: '1234' }).state;
  assert.equal(st.requests.length, 0);
  assert.equal(st.items.find((i) => i.id === 3).available_qty, Q(3) + 7);
  assert.equal(sheets['ประวัติการเบิก'].data.length, 1, 'แท็บประวัติการเบิกไม่มีแถวค้าง');
  assert.equal(sheets['รายการเบิก'].data.length, 1);
  assert.equal(st.suppliers[0].name, 'บริษัท ก จำกัด');
  assert.equal(post({ action: 'deleteRequest', payload: { id: 1 } }).ok, false, 'ผู้ใช้ทั่วไปลบไม่ได้');
});

test('Apps Script: public stock loads come from a short cache (no sheet reads, no lock queue) and refresh after a save', () => {
  const { sheets, ctx, cache } = mockAppsScript();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/AllInOne.gs'), 'utf8'), ctx);
  ctx.setup();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  const reads = () => Object.values(sheets).reduce((s, sh) => s + (sh.reads || 0), 0);
  assert.ok(cache.size, 'setup ใส่แคชไว้แล้ว');
  let r0 = reads();
  const a = JSON.parse(ctx.doGet().body);
  assert.equal(a.ok, true);
  assert.equal(a.state.items.length, N);
  assert.equal(reads(), r0, 'โหลดจากแคช ไม่อ่านชีต');
  // ใบเบิก: แคชได้ยอดใหม่ทันที
  post({ action: 'createRequest', payload: { borrower_name: 'ก', department: 'ICU', items: [{ item_id: 2, qty: 4 }] } });
  const b = post({ action: 'load' });
  assert.equal(b.state.items.find((i) => i.id === 2).available_qty, Q(2) - 4);
  assert.equal(b.state.requests.length, 0, 'แคชสาธารณะไม่มีชื่อผู้เบิก');
  assert.ok(!JSON.stringify(cache.get('public-state-v2')).includes('borrower_name') || JSON.parse(cache.get('public-state-v2')).requests.length === 0);
  // เจ้าหน้าที่ (PIN) อ่านจากชีตเสมอ
  r0 = reads();
  assert.equal(post({ action: 'load', pin: '1234' }).state.requests.length, 1);
  assert.ok(reads() > r0);
  // แคชหมดอายุ → อ่านจากชีตแล้วใส่แคชใหม่
  cache.clear();
  r0 = reads();
  assert.equal(post({ action: 'load' }).state.items.length, N);
  assert.ok(reads() > r0 && cache.size === 1);
});

test('seed data: stock list from the 21 Oct 2569 file and departments', () => {
  const db = Core.seed(new Date(), SEED);
  assert.equal(db.items.length, 301);
  assert.equal(db.departments.length, 22);
  assert.equal(new Set(db.items.map((i) => i.code)).size, 301);
  assert.equal(new Set(db.items.map((i) => i.name)).size, 301);
  assert.equal(db.items.reduce((s, i) => s + i.available_qty, 0), 14690);
  assert.deepEqual([db.items[0].code, db.items[300].code], ['NSO-001', 'NSO-301']);
  const byName = (n) => db.items.find((i) => i.name === n);
  assert.equal(byName('3 -ways').available_qty, 50);
  assert.equal(byName('Bag Suction Liner (1500 ml)(ER,ICU)').available_qty, 1350);
  assert.equal(byName('BP print (ม้วน)').available_qty, 187);
  assert.equal(byName('เอี๊ยมพลาสติก แขนยาวผูกหลัง').available_qty, 770);
  assert.equal(byName('เอี๊ยมพลาสติก แขนยาวผูกหลัง').min_qty, 250); // จุดเตือนเดิมยังอยู่
  assert.equal(byName('สายพานด้านล่าง(Supply)').available_qty, 0); // วรรณยุกต์ซ้ำในไฟล์ถูกแก้แล้ว
  assert.ok(byName('น้ำยาไฮโดรเจนเปอร์ออกไซด์'));
  assert.ok(db.items.every((i) => !/ า| [\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(i.name)), 'Thai vowels repaired');
  assert.deepEqual(db.departments[0], { name: 'ICU', full_name: 'งานการพยาบาลผู้ป่วยหนัก' });
});

test('Apps Script AllInOne.gs: up to date and works as the only file', () => {
  const { build } = require('../scripts/build-gs.js');
  const file = fs.readFileSync(path.join(__dirname, '../docs/apps-script/AllInOne.gs'), 'utf8');
  assert.equal(file, build(), 'AllInOne.gs ไม่ตรงกับไฟล์ต้นฉบับ — รัน npm run build:gs');
  const { sheets, ctx } = mockAppsScript();
  vm.runInContext(file, ctx);
  ctx.setup();
  assert.equal(sheets['อุปกรณ์'].data.length, N + 1);
  const res = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'createRequest',
    payload: { borrower_name: 'ทดสอบ', department: 'ER', items: [{ item_id: 2, qty: 5 }] } }) } }).body);
  assert.equal(res.ok, true);
  assert.equal(res.state.items.find((i) => i.id === 2).available_qty, Q(2) - 5);
});

test('core: stock edited directly in the sheet (available_qty only) keeps working', () => {
  const db = Core.seed(new Date(), FIXTURE);
  // เจ้าหน้าที่แก้ในชีต: กระดาษจาก 120 เป็น 200 พิมพ์เป็นข้อความ
  const raw = JSON.parse(JSON.stringify(db));
  raw.items.find((i) => i.code === 'OF-001').available_qty = '200';
  const loaded = Core.normalize(raw);
  const paper = loaded.items.find((i) => i.code === 'OF-001');
  assert.equal(paper.available_qty, 200);
  Core.run(loaded, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 150 }] }, user);
  assert.equal(paper.available_qty, 50);
});

test('core: monthly summary of withdrawals', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const ctxAt = (d) => ({ isAdmin: true, now: new Date(d) });
  const paper = db.items.find((i) => i.code === 'OF-001');
  const gloves = db.items.find((i) => i.code === 'MD-005');
  const icu = { borrower_name: 'ก', department: 'ICU' };
  Core.run(db, 'createRequest', { ...icu, items: [{ item_id: paper.id, qty: 5 }, { item_id: gloves.id, qty: 2 }] }, ctxAt('2026-10-02T09:00:00'));
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 3 }] }, ctxAt('2026-10-05T09:00:00'));
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 50 }] }, ctxAt('2026-11-01T09:00:00'));
  const sum = Core.monthlySummary(db, '2026-10');
  assert.deepEqual(sum.totals, { withdraw_docs: 2, withdraw_qty: 10, withdraw_value: 0 });
  assert.deepEqual(sum.withdrawn.map((r) => [r.code, r.qty, r.times]), [['OF-001', 8, 2], ['MD-005', 2, 1]]);
  assert.deepEqual(sum.departments.map((d) => [d.name, d.withdraw_docs, d.withdraw_qty]), [['ICU', 1, 7], ['งานธุรการ', 1, 3]]);
  assert.equal(sum.borrowed, undefined);
  assert.equal(sum.requests.length, 2);
  assert.equal(Core.monthlySummary(db, '2026-11').totals.withdraw_qty, 50);
  assert.equal(Core.monthlySummary(db, '2026-09').requests.length, 0);
});

test('core: item price, price kept on each slip, and slip totals', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const gloves = db.items.find((i) => i.code === 'MD-005');
  // ใบที่เบิกก่อนใส่ราคา ใช้ราคาปัจจุบันของพัสดุ
  const before = Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 2 }] }, user);
  Core.run(db, 'saveItem', { ...paper, price: '1,250.50' }, admin);
  Core.run(db, 'saveItem', { ...gloves, price: 89 }, admin);
  assert.equal(paper.price, 1250.5);
  assert.throws(() => Core.run(db, 'saveItem', { ...gloves, price: '-1' }, admin), /ราคาต่อหน่วย/);
  assert.throws(() => Core.run(db, 'saveItem', { ...gloves, price: 'abc' }, admin), /ราคาต่อหน่วย/);
  assert.equal(Core.requestValue(db, before), 2501);
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 1 }, { item_id: gloves.id, qty: 3 }] }, user);
  assert.deepEqual(db.request_items.filter((l) => l.request_id === id).map((l) => l.price), [1250.5, 89]);
  assert.equal(Core.requestValue(db, id), 1517.5);
  // ราคาเปลี่ยนภายหลัง ใบเบิกเดิมยังใช้ราคา ณ วันที่เบิก
  Core.run(db, 'saveItem', { ...gloves, price: 100 }, admin);
  assert.equal(Core.requestValue(db, id), 1517.5);
  const d = Core.sheetData(db);
  const req = d.requests.rows.find((r) => r[0] === db.requests.find((x) => x.id === id).request_no);
  assert.equal(req[d.requests.header.indexOf('รวมเงิน (บาท)')], 1517.5);
  const lc = (n) => d.log.header.indexOf(n);
  assert.deepEqual(d.log.rows.slice(0, 2).map((r) => [r[lc('ราคาต่อหน่วย')], r[lc('รวมเงิน (บาท)')]]), [[1250.5, 1250.5], [89, 267]]);
  // ราคาที่พิมพ์ในชีตเองแบบมีคอมมา/สัญลักษณ์บาท อ่านได้
  assert.equal(Core.normalize({ items: [{ id: 1, code: 'X', name: 'x', price: '฿1,000' }] }).items[0].price, 1000);
});

test('core: units and storage locations are dropdown lists that grow from the web or the sheet', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const names = (t) => db[t].map((x) => x.name);
  for (const u of ['ชิ้น', 'กล่อง', 'ขวด', 'ม้วน', 'โหล', 'รีม', 'ห่อ']) assert.ok(names('units').includes(u), u);
  assert.deepEqual(names('locations'), ['คลัง']);
  Core.run(db, 'addMaster', { table: 'units', name: 'แพ็ค' }, admin);
  Core.run(db, 'addMaster', { table: 'locations', name: 'ตู้ A ชั้น 2' }, admin);
  assert.throws(() => Core.run(db, 'addMaster', { table: 'units', name: 'แพ็ค' }, admin), /มีชื่อนี้อยู่แล้ว/);
  assert.throws(() => Core.run(db, 'addMaster', { table: 'units', name: 'x' }, user), /PIN/);
  assert.throws(() => Core.run(db, 'addMaster', { table: 'nope', name: 'x' }, admin), /ไม่รู้จักรายการ/);
  // พัสดุที่ใช้หน่วย/ที่เก็บใหม่ เพิ่มลงรายการให้เอง
  Core.run(db, 'saveItem', { name: 'เทปกาว', unit: 'แถว', location: 'ห้องเก็บของ 2' }, admin);
  assert.ok(names('units').includes('แถว') && names('locations').includes('ห้องเก็บของ 2'));
  Core.run(db, 'removeMaster', { table: 'units', name: 'โหล' }, admin);
  assert.ok(!names('units').includes('โหล'));
  // ชีตเดิมที่ยังไม่มีแท็บหน่วยนับ/สถานที่เก็บ: ตั้งจากค่าที่พัสดุใช้อยู่
  const old = Core.normalize({ items: [{ id: 1, code: 'A', name: 'a', unit: 'แกลลอน', location: 'ตู้ 1' }] });
  assert.deepEqual(old.units.map((u) => u.name), ['ชิ้น', 'กล่อง', 'ขวด', 'ม้วน', 'โหล', 'แกลลอน']);
  assert.deepEqual(old.locations.map((u) => u.name), ['ตู้ 1']);
  assert.ok(Core.sheetData(db).units.rows.some((r) => r[0] === 'แพ็ค'));
});

test('core: summary by department, by month or by year, with money totals', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const gloves = db.items.find((i) => i.code === 'MD-005');
  Core.run(db, 'saveItem', { ...paper, price: 120 }, admin);
  Core.run(db, 'saveItem', { ...gloves, price: 85.5 }, admin);
  const at = (d) => ({ isAdmin: false, now: new Date(d + 'T09:00:00') });
  const icu = { borrower_name: 'ก', department: 'ICU' };
  Core.run(db, 'createRequest', { ...icu, items: [{ item_id: paper.id, qty: 2 }, { item_id: gloves.id, qty: 2 }] }, at('2026-03-02'));
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 1 }] }, at('2026-03-05'));
  Core.run(db, 'createRequest', { ...icu, items: [{ item_id: paper.id, qty: 5 }] }, at('2026-10-01'));
  Core.run(db, 'createRequest', { ...icu, items: [{ item_id: paper.id, qty: 1 }] }, at('2027-01-01'));
  const march = Core.monthlySummary(db, '2026-03');
  assert.deepEqual(march.totals, { withdraw_docs: 2, withdraw_qty: 5, withdraw_value: 531 });
  assert.deepEqual(march.withdrawn.map((w) => [w.code, w.qty, w.price, w.value]), [['OF-001', 3, 120, 360], ['MD-005', 2, 85.5, 171]]);
  assert.deepEqual(march.departments.map((d) => [d.name, d.withdraw_value]), [['ICU', 411], ['งานธุรการ', 120]]);
  const icuMarch = Core.monthlySummary(db, '2026-03', 'ICU');
  assert.deepEqual(icuMarch.totals, { withdraw_docs: 1, withdraw_qty: 4, withdraw_value: 411 });
  assert.equal(icuMarch.department, 'ICU');
  assert.equal(icuMarch.values[icuMarch.requests[0].id], 411);
  const year = Core.monthlySummary(db, '2026', 'ICU');
  assert.equal(year.yearly, true);
  assert.deepEqual(year.totals, { withdraw_docs: 2, withdraw_qty: 9, withdraw_value: 1011 });
  assert.equal(year.months.length, 12);
  assert.deepEqual(year.months.filter((m) => m.withdraw_docs).map((m) => [m.month, m.withdraw_value]), [['2026-03', 411], ['2026-10', 600]]);
  assert.equal(Core.monthlySummary(db, '2026').totals.withdraw_docs, 3);
  assert.equal(Core.monthlySummary(db, '2026-03').months.length, 0);
});

test('core: stock report per month / year — issued qty & value, balance at period end & value', () => {
  const db = Core.seed(new Date('2026-01-01T08:00:00'), FIXTURE); // ยอดยกมา กระดาษ 120 ถุงมือ 6 ผ้าก๊อซ 3
  const paper = db.items.find((i) => i.code === 'OF-001');
  const gloves = db.items.find((i) => i.code === 'MD-005');
  Core.run(db, 'saveItem', { ...paper, price: 120 }, admin);
  Core.run(db, 'saveItem', { ...gloves, price: 85.5 }, admin);
  const at = (d) => ({ isAdmin: true, now: new Date(d + 'T09:00:00') });
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 10 }, { item_id: gloves.id, qty: 2 }] }, at('2026-03-02'));
  Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 50 }, at('2026-03-20'));
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 5 }] }, at('2026-04-01'));
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: gloves.id, qty: 1 }] }, at('2027-01-05'));
  const mar = Core.stockSummary(db, '2026-03');
  const row = (sum, code) => sum.items.find((r) => r.code === code);
  assert.deepEqual([row(mar, 'OF-001').issued, row(mar, 'OF-001').issued_value, row(mar, 'OF-001').received, row(mar, 'OF-001').balance, row(mar, 'OF-001').balance_value],
    [10, 1200, 50, 160, 19200]);
  assert.deepEqual([row(mar, 'MD-005').issued, row(mar, 'MD-005').balance, row(mar, 'MD-005').balance_value], [2, 4, 342]);
  assert.deepEqual(row(mar, 'MD-006').balance, 3);
  assert.deepEqual(mar.totals, { items: 3, issued_items: 2, issued_qty: 12, issued_value: 1371, received_qty: 50, balance_qty: 167, balance_value: 19542 });
  assert.deepEqual(mar.issued.map((r) => r.code), ['OF-001', 'MD-005']);
  // รายปี: คงเหลือ ณ สิ้นปี 2569 ไม่นับการเบิกปี 2570
  const y = Core.stockSummary(db, '2026');
  assert.equal(y.yearly, true);
  assert.deepEqual([row(y, 'OF-001').issued, row(y, 'OF-001').balance, row(y, 'MD-005').balance], [15, 155, 4]);
  assert.equal(y.totals.issued_value, 1971);
  // เดือนก่อนมีการเคลื่อนไหว: ยอดคงเหลือ = ยอดยกมา
  assert.equal(row(Core.stockSummary(db, '2026-02'), 'OF-001').balance, 120);
  assert.equal(row(Core.stockSummary(db, '2027'), 'MD-005').balance, 3);
});

test('core: receive / issue value summary by month and year (opening balance not counted as received)', () => {
  const db = Core.seed(new Date('2026-01-01T08:00:00'), FIXTURE);
  assert.ok(db.movements.every((m) => m.note === Core.OPENING));
  const paper = db.items.find((i) => i.code === 'OF-001');
  const gloves = db.items.find((i) => i.code === 'MD-005');
  Core.run(db, 'saveItem', { ...paper, price: 120 }, admin);
  Core.run(db, 'saveItem', { ...gloves, price: 85.5 }, admin);
  const at = (d) => ({ isAdmin: true, now: new Date(d + 'T09:00:00') });
  // รับเข้าราคาของล็อตนี้ 110 บาท (ไม่ใส่ = ราคาปัจจุบัน)
  Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 50, price: '110', supplier: 'บ.ก', delivery_no: 'IV-1' }, at('2026-03-05'));
  Core.run(db, 'stock', { item_id: gloves.id, type: 'receive', qty: 10, delivery_no: 'IV-2' }, at('2026-03-06'));
  assert.equal(db.movements.at(-1).price, 85.5);
  assert.throws(() => Core.run(db, 'stock', { item_id: gloves.id, type: 'receive', qty: 1, price: '-5' }, at('2026-03-06')), /ราคาต่อหน่วย/);
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 4 }] }, at('2026-03-10'));
  Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 5, delivery_no: 'IV-3' }, at('2026-07-01'));
  // พัสดุใหม่จากเว็บพร้อมจำนวนเริ่มต้น = รับเข้า (ไม่ใช่ยอดยกมา)
  const nid = Core.run(db, 'saveItem', { name: 'เทป', price: 10, initial_qty: 3, receive_price: 9 }, at('2026-07-02'));
  const mar = Core.flowSummary(db, '2026-03');
  assert.deepEqual(mar.totals, { in_qty: 60, in_value: 6355, in_items: 2, in_count: 2, out_qty: 4, out_value: 480, out_items: 1, out_count: 1 });
  assert.deepEqual(mar.receipts.map((r) => [r.code, r.qty, r.price, r.value, r.supplier]), [['OF-001', 50, 110, 5500, 'บ.ก'], ['MD-005', 10, 85.5, 855, '']]);
  assert.deepEqual(mar.items.map((r) => [r.code, r.in_value, r.out_value]), [['MD-005', 855, 0], ['OF-001', 5500, 480]]);
  const y = Core.flowSummary(db, '2026');
  assert.equal(y.totals.in_value, 6355 + 600);
  assert.deepEqual(y.nodn, { count: 1, qty: 3, value: 27 }, 'จำนวนเริ่มต้นของพัสดุใหม่ยังไม่มีเลขใบส่งของ');
  assert.equal(y.months.length, 12);
  assert.deepEqual(y.months.filter((m) => m.in_value || m.out_value).map((m) => [m.month, m.in_value, m.out_value]), [['2026-03', 6355, 480], ['2026-07', 600, 0]]);
  assert.ok(y.receipts.some((r) => r.item_id === nid && r.price === 9));
  assert.equal(Core.flowSummary(db, '2026-01').totals.in_qty, 0, 'ยอดยกมาไม่นับเป็นรับเข้า');
  assert.equal(Core.stockSummary(db, '2026-01').totals.received_qty, 0);
});

test('core: lookups stay correct as rows are added and removed (indexes)', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const a = Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 1 }] }, user);
  assert.equal(Core.requestValue(db, a), 0);
  Core.run(db, 'saveItem', { ...paper, price: 10 }, admin);
  const b = Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 2 }] }, user);
  assert.equal(Core.requestValue(db, b), 20);
  Core.run(db, 'deleteRequest', { id: a, restock: true }, admin);
  assert.equal(Core.requestValue(db, a), 0);
  const c = Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 3 }] }, user);
  assert.equal(Core.requestValue(db, c), 30);
  const nid = Core.run(db, 'saveItem', { name: 'ใหม่', price: 5 }, admin);
  Core.run(db, 'stock', { item_id: nid, type: 'receive', qty: 5 }, admin);
  const d = Core.run(db, 'createRequest', { ...person, items: [{ item_id: nid, qty: 2 }] }, user);
  assert.equal(Core.requestValue(db, d), 10);
});

test('core: expiry alerts within N months, lot quantity estimated first-in-first-out', () => {
  const db = Core.seed(new Date('2026-01-01T08:00:00'), { departments: [['ICU', '']], categories: [], items: [['A', 'น้ำเกลือ', '', 'ขวด', 0, 0, ''], ['B', 'ถุงมือ', '', 'กล่อง', 0, 0, '']] });
  const at = (d) => ({ isAdmin: true, now: new Date(d + 'T09:00:00') });
  const rc = (id, qty, exp, d) => Core.run(db, 'stock', { item_id: id, type: 'receive', qty, expiry_date: exp, supplier: 'บ.ก' }, at(d));
  rc(1, 10, '2026-06-30', '2026-01-05'); // ล็อตเก่า
  rc(1, 10, '2027-12-31', '2026-02-05'); // ล็อตใหม่ (เกิน 8 เดือน)
  rc(2, 5, '2026-03-01', '2026-01-10'); // หมดอายุแล้ว
  rc(2, 5, '', '2026-02-10'); // ไม่ระบุวันหมดอายุ
  Core.run(db, 'createRequest', { borrower_name: 'ก', department: 'ICU', items: [{ item_id: 1, qty: 4 }] }, at('2026-03-01'));
  let a = Core.expiryAlerts(db, '2026-04-01', 8);
  assert.deepEqual(a.map((x) => [x.code, x.qty, x.expiry_date, x.days, x.expired]), [['B', 5, '2026-03-01', -31, true], ['A', 6, '2026-06-30', 90, false]]);
  // ใช้ไปจนเหลือแค่ล็อตใหม่: ล็อตเก่าไม่ต้องเตือนแล้ว
  Core.run(db, 'createRequest', { borrower_name: 'ก', department: 'ICU', items: [{ item_id: 1, qty: 6 }, { item_id: 2, qty: 5 }] }, at('2026-04-02'));
  a = Core.expiryAlerts(db, '2026-04-03', 8);
  assert.deepEqual(a.map((x) => x.code), []);
  // ล็อตใหม่เข้าช่วง 8 เดือน
  assert.deepEqual(Core.expiryAlerts(db, '2027-05-01', 8).map((x) => [x.code, x.qty]), [['A', 10]]);
  assert.deepEqual(Core.expiryAlerts(db, '2027-04-29', 8).map((x) => x.code), []);
});

test('core: supplier contacts, rename keeps history, delivery summary by delivery note', () => {
  const db = Core.seed(new Date('2026-01-01T08:00:00'), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const gloves = db.items.find((i) => i.code === 'MD-005');
  Core.run(db, 'saveItem', { ...paper, price: 120 }, admin);
  Core.run(db, 'saveSupplier', { name: 'บ.เอ', contact: 'คุณสมศรี', phone: '081-234-5678' }, admin);
  assert.throws(() => Core.run(db, 'saveSupplier', { name: 'บ.เอ' }, admin), /มีชื่อบริษัทนี้อยู่แล้ว/);
  assert.throws(() => Core.run(db, 'saveSupplier', { name: 'x' }, user), /PIN/);
  const at = (d) => ({ isAdmin: true, now: new Date(d + 'T09:00:00') });
  Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 10, supplier: 'บ.เอ', delivery_no: 'IV-1' }, at('2026-03-01'));
  Core.run(db, 'stock', { item_id: gloves.id, type: 'receive', qty: 4, price: 80, supplier: 'บ.เอ', delivery_no: 'IV-1' }, at('2026-03-01'));
  Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 5, price: 110, supplier: 'บ.เอ' }, at('2027-01-10'));
  Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 1, supplier: 'บ.ไม่อยู่ในรายชื่อ' }, at('2026-05-01'));
  // แก้ชื่อบริษัท: ประวัติรับเข้าเปลี่ยนชื่อตาม
  Core.run(db, 'saveSupplier', { old_name: 'บ.เอ', name: 'บริษัท เอ จำกัด', contact: 'คุณสมศรี', phone: '02-111-2222' }, admin);
  assert.equal(db.suppliers.length, 1);
  assert.equal(db.movements.filter((m) => m.supplier === 'บริษัท เอ จำกัด').length, 3);
  const sum = Core.supplierSummary(db, '2026');
  const a = sum.find((s) => s.name === 'บริษัท เอ จำกัด');
  assert.deepEqual([a.phone, a.receipts, a.deliveries, a.qty, a.value, a.year_value, a.last_date.slice(0, 10)], ['02-111-2222', 3, 2, 19, 1200 + 320 + 550, 1520, '2027-01-10']);
  assert.deepEqual(a.docs.map((d) => [d.delivery_no, d.lines.length, d.value]), [['', 1, 550], ['IV-1', 2, 1520]]);
  assert.deepEqual(a.items.map((i) => [i.code, i.qty, i.last_price]), [['OF-001', 15, 110], ['MD-005', 4, 80]]);
  const b = sum.find((s) => s.name === 'บ.ไม่อยู่ในรายชื่อ');
  assert.equal(b.listed, false);
  assert.deepEqual(Core.sheetData(db).suppliers.header, ['name', 'contact', 'phone', 'email', 'note', 'active']);
});

test('core: stock can be set freely (bulk, from item form, negative, lost beyond balance)', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const [paper, gloves, gauze] = ['OF-001', 'MD-005', 'MD-006'].map((c) => db.items.find((i) => i.code === c));
  const n = Core.run(db, 'setStock', { items: [{ item_id: paper.id, qty: 50 }, { item_id: gloves.id, qty: '6' }, { item_id: gauze.id, qty: -2 }], note: 'นับสต็อกสิ้นเดือน' }, admin);
  assert.equal(n, 2, 'ยอดเท่าเดิมไม่บันทึก');
  assert.deepEqual([paper.available_qty, gloves.available_qty, gauze.available_qty], [50, 6, -2]);
  assert.deepEqual(db.movements.slice(-2).map((m) => [m.type, m.qty, m.note]), [['adjust', -70, 'นับสต็อกสิ้นเดือน'], ['adjust', -5, 'นับสต็อกสิ้นเดือน']]);
  assert.throws(() => Core.run(db, 'setStock', { items: [{ item_id: paper.id, qty: 1.5 }] }, admin), /จำนวนเต็ม/);
  assert.throws(() => Core.run(db, 'setStock', { items: [{ item_id: paper.id, qty: 1 }] }, user), /PIN/);
  Core.run(db, 'saveItem', { ...paper, available_qty: '75' }, admin);
  assert.equal(paper.available_qty, 75);
  assert.equal(db.movements.at(-1).note, 'แก้ไขยอดคงเหลือ');
  Core.run(db, 'saveItem', { ...paper, name: 'กระดาษ A4 80g' }, admin); // ไม่ส่งยอด = ไม่เปลี่ยน
  assert.equal(paper.available_qty, 75);
  Core.run(db, 'stock', { item_id: gloves.id, type: 'lost', qty: 10 }, admin);
  assert.equal(gloves.available_qty, -4);
  Core.run(db, 'stock', { item_id: gloves.id, type: 'adjust', counted_qty: -1 }, admin);
  assert.equal(gloves.available_qty, -1);
});

test('core: staff can edit a withdrawal slip — quantities, add/remove items, stock follows', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const [paper, gloves, gauze] = ['OF-001', 'MD-005', 'MD-006'].map((c) => db.items.find((i) => i.code === c));
  Core.run(db, 'saveItem', { ...paper, price: 100 }, admin);
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 5 }, { item_id: gloves.id, qty: 2 }] }, user);
  Core.run(db, 'saveItem', { ...paper, price: 150 }, admin); // ราคาเปลี่ยนหลังเบิก
  Core.run(db, 'saveItem', { ...gauze, price: 30 }, admin);
  const before = [paper.available_qty, gloves.available_qty, gauze.available_qty];
  assert.throws(() => Core.run(db, 'editRequest', { id, borrower_name: 'x', department: 'ICU', items: [{ item_id: paper.id, qty: 1 }] }, user), /PIN/);
  assert.throws(() => Core.run(db, 'editRequest', { id, borrower_name: 'x', department: 'ICU', items: [] }, admin), /อย่างน้อย 1 รายการ/);
  // กระดาษ 5 → 8 (เพิ่ม 3), ถุงมือลบออก (คืน 2), ผ้าก๊อซเพิ่มใหม่ 1
  Core.run(db, 'editRequest', { id, borrower_name: 'สมชาย ใจดี (แก้)', department: 'ICU', note: 'เพิ่มของ', items: [{ item_id: paper.id, qty: 8 }, { item_id: gauze.id, qty: 1 }] }, { isAdmin: true, now: new Date('2026-10-30T10:00:00') });
  assert.deepEqual([paper.available_qty, gloves.available_qty, gauze.available_qty], [before[0] - 3, before[1] + 2, before[2] - 1]);
  const ls = db.request_items.filter((l) => l.request_id === id).map((l) => [l.item_id, l.qty, l.price]);
  assert.deepEqual(ls, [[paper.id, 8, 100], [gauze.id, 1, 30]]);
  const r = db.requests.find((x) => x.id === id);
  assert.deepEqual([r.borrower_name, r.department, r.note, r.edited_at], ['สมชาย ใจดี (แก้)', 'ICU', 'เพิ่มของ', '2026-10-30 10:00:00']);
  assert.equal(Core.requestValue(db, id), 830);
  const mv = db.movements.filter((m) => m.note === 'แก้ไขใบเบิก ' + r.request_no).map((m) => [m.type, m.qty]);
  assert.deepEqual(mv.sort(), [['cancel', 2], ['withdraw', -1], ['withdraw', -3]]);
  // ลบใบเบิกหลังแก้: คืนตามจำนวนล่าสุด
  Core.run(db, 'deleteRequest', { id, restock: true }, admin);
  assert.deepEqual([paper.available_qty, gloves.available_qty, gauze.available_qty], [before[0] + 5, before[1] + 2, before[2]]);
});

test('report 2569: prices from column N, dashed balance → 0, suppliers added once, re-run is a no-op', () => {
  const R = require('../docs/apps-script/report-2569.js');
  const db = Core.seed(new Date('2026-10-21T08:00:00'), SEED);
  const res = Core.applyReport(db, R, { now: new Date('2026-10-30T10:00:00') });
  assert.equal(res.missing.length + res.mismatch.length, 0, JSON.stringify(res.mismatch.slice(0, 3)));
  assert.equal(res.priced.length, 298);
  const byCode = (c) => db.items.find((i) => i.code === c);
  assert.equal(byCode('NSO-001').price, 7);
  assert.equal(byCode('NSO-003').price, 950);
  // ยอดคงเหลือในรายงานเป็น "-" แต่ในระบบยังมีของ → ปรับเป็น 0 (5 รายการจากไฟล์ 21 ต.ค.)
  assert.deepEqual(res.zeroed.map((z) => z.code).sort(), ['NSO-020', 'NSO-021', 'NSO-022', 'NSO-024', 'NSO-025']);
  assert.equal(byCode('NSO-021').available_qty, 0);
  assert.equal(db.movements.at(-1).note, 'ปรับตามรายงานบัญชีวัสดุ 2569');
  // รายการอื่นไม่แตะยอด
  assert.equal(byCode('NSO-001').available_qty, SEED.items[0][4]);
  // บริษัท: ชื่อซ้ำ (ไพส์ซีส, ไวด์, ชีวา ฯลฯ) เพิ่มครั้งเดียว
  assert.equal(res.suppliers.length, R.suppliers.length);
  assert.equal(new Set(db.suppliers.map((s) => s.name)).size, db.suppliers.length);
  const again = Core.applyReport(db, R);
  assert.deepEqual([again.priced.length, again.zeroed.length, again.suppliers.length, again.same], [0, 0, 0, 298]);
  // ชื่อในระบบไม่ตรงกับข้อมูล (รหัสถูกใช้กับพัสดุอื่น) → ข้าม
  byCode('NSO-010').name = 'กระดาษทิชชู่';
  const x = Core.applyReport(db, { note: 'x', items: [['NSO-010', 'S0010', 'Airway 90 mm', 1, 0]], suppliers: ['บริษัท จีเอชซี เมด จำกัด', 'จีเอชซี เมด จำกัด'] });
  assert.equal(x.mismatch.length, 1);
  assert.equal(x.suppliers.length, 0, 'มีอยู่แล้ว (ชื่อต่างกันแค่คำว่าบริษัท)');
});

test('Apps Script: previewReport2569 changes nothing, applyReport2569 updates the sheet and writes a log tab', () => {
  const { sheets, ctx } = mockAppsScript();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/AllInOne.gs'), 'utf8'), ctx);
  ctx.setup();
  const before = JSON.stringify(sheets['อุปกรณ์'].data);
  ctx.previewReport2569();
  assert.equal(JSON.stringify(sheets['อุปกรณ์'].data), before);
  assert.match(sheets['ปรับตามรายงาน 2569'].data[0][1], /ตัวอย่าง/);
  ctx.applyReport2569();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  const st = post({ action: 'load', pin: '1234' }).state;
  assert.equal(st.items.find((i) => i.code === 'NSO-003').price, 950);
  assert.equal(st.items.find((i) => i.code === 'NSO-021').available_qty, 0);
  assert.ok(st.suppliers.length >= 80);
  assert.match(sheets['ปรับตามรายงาน 2569'].data[0][1], /ปรับแล้ว/);
});

test('core: annual material ledger (fiscal year) — opening, received = closing + issued − opening, issued, closing', () => {
  const db = Core.seed(new Date('2025-09-01T08:00:00'), FIXTURE); // ยอดตั้งต้น กระดาษ 120 ถุงมือ 6 ผ้าก๊อซ 3
  const paper = db.items.find((i) => i.code === 'OF-001');
  Core.run(db, 'saveItem', { ...paper, price: 100 }, admin);
  const at = (d) => ({ isAdmin: true, now: new Date(d + 'T09:00:00') });
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 20 }] }, at('2025-09-15')); // ก่อนปีงบ 2569
  Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 50 }, at('2025-11-01'));
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 30 }] }, at('2026-03-01'));
  Core.run(db, 'stock', { item_id: paper.id, type: 'lost', qty: 5 }, at('2026-05-01'));
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 7 }] }, at('2026-10-02')); // ปีงบ 2570
  const L = Core.ledgerSummary(db, '2025-10-01', '2026-09-30');
  const r = L.items.find((x) => x.code === 'OF-001');
  // รับ = รับเข้าจริง 50 · ชำรุด 5 นับรวมในยอดยกมา (ไม่ใช่การซื้อหรือการเบิก)
  assert.deepEqual([r.open_qty, r.in_qty, r.out_qty, r.close_qty], [95, 50, 30, 115]);
  assert.equal(r.open_qty + r.in_qty - r.out_qty, r.close_qty);
  assert.deepEqual([r.open_value, r.in_value, r.out_value, r.close_value], [9500, 5000, 3000, 11500]);
  assert.deepEqual(L.adjustments, { carry: 0, return: 0, void: 0, adjust: 1 });
  assert.equal(L.totals.close_value, 11500);
  assert.equal(L.items.length, 3);
  // ยอดตั้งต้นของระบบเป็นยอดยกมา ไม่ใช่ยอดรับ
  const L0 = Core.ledgerSummary(db, '2024-10-01', '2025-09-30');
  const g = L0.items.find((x) => x.code === 'MD-005');
  assert.deepEqual([g.open_qty, g.in_qty, g.close_qty], [6, 0, 6]);
});

test('core: ledger "received" = delivery-note receipts only, at the lot price; carry-forward, returns and duplicates count as opening', () => {
  const db = Core.seed(new Date('2026-10-01T08:00:00'), FIXTURE); // กระดาษ 120 ถุงมือ 6 ผ้าก๊อซ 3
  const [paper, gloves, gauze] = ['OF-001', 'MD-005', 'MD-006'].map((c) => db.items.find((i) => i.code === c));
  Core.run(db, 'saveItem', { ...paper, price: 100 }, admin);
  Core.run(db, 'saveItem', { ...gloves, price: 50 }, admin);
  const at = (d) => ({ isAdmin: true, now: new Date(d + 'T09:00:00') });
  const recv = (item, qty, extra, d) => Core.run(db, 'stock', { item_id: item.id, type: 'receive', qty, ...extra }, at(d));
  recv(paper, 10, { supplier: 'บ.ก', delivery_no: 'INV-1', price: 90 }, '2026-10-05'); // ใบส่งของจริง ราคาล็อต 90
  recv(gloves, 4, { note: 'ยกยอด69', supplier: 'กลุ่มการพยาบาล', price: 50 }, '2026-10-06'); // ยอดยกมาที่ลงเป็นรับเข้า
  recv(paper, 1, { note: 'คืนจากการเบิกเกิน' }, '2026-10-07'); // คืนของ
  recv(gauze, 5, { note: '5721017111' }, '2026-10-08'); // ลงซ้ำ (เจ้าหน้าที่เลือก "ลงซ้ำ")
  Core.run(db, 'stock', { item_id: gauze.id, type: 'adjust', counted_qty: 3 }, at('2026-10-09')); // ตรวจนับแก้กลับ
  const dup = db.movements.find((m) => m.note === '5721017111');
  assert.equal(Core.receiveKind(dup), 'receipt');
  Core.run(db, 'editReceipt', { id: dup.id, receive_kind: 'void' }, admin);
  assert.deepEqual(db.movements.filter((m) => m.type === 'receive').map(Core.receiveKind), ['carry', 'carry', 'carry', 'receipt', 'carry', 'return', 'void']);
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 20 }] }, at('2026-10-10'));
  // รายงานรับเข้า / หน้าบริษัท: เฉพาะใบส่งของจริง
  const flow = Core.flowSummary(db, '2026-10');
  assert.deepEqual([flow.totals.in_qty, flow.totals.in_value], [10, 900]);
  const L = Core.ledgerSummary(db, '2026-10-01', '2026-10-31');
  const row = (it) => L.items.find((x) => x.code === it.code);
  assert.deepEqual([row(paper).open_qty, row(paper).in_qty, row(paper).in_value, row(paper).out_qty, row(paper).close_qty], [121, 10, 900, 20, 111]);
  assert.deepEqual([row(gloves).open_qty, row(gloves).in_qty, row(gloves).close_qty], [10, 0, 10]);
  assert.deepEqual([row(gauze).open_qty, row(gauze).in_qty, row(gauze).close_qty], [3, 0, 3]);
  assert.equal(L.totals.in_value, 900);
  assert.deepEqual(L.adjustments, { carry: 1, return: 1, void: 1, adjust: 1 });
  // บันทึกลงชีตแล้วโหลดกลับ: ประเภทที่เลือกไว้ยังอยู่
  const back = Core.normalize(JSON.parse(JSON.stringify(db)));
  assert.equal(Core.receiveKind(back.movements.find((m) => m.id === dup.id)), 'void');
});

test('Apps Script: an old borrow-system sheet is cleaned up and keeps its data', () => {
  const { sheets, ctx, triggers } = mockAppsScript();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/AllInOne.gs'), 'utf8'), ctx);
  const ss = ctx.SpreadsheetApp.getActiveSpreadsheet();
  const put = (name, rows) => { ss.insertSheet(name).data = rows.map((r) => r.map(String)); };
  put('อุปกรณ์', [['id', 'code', 'name', 'category', 'unit', 'total_qty', 'available_qty', 'min_qty', 'location', 'active', 'kind', 'ถูกยืมอยู่', 'เบิกไปแล้วรวม'],
    [1, 'A-1', 'ถุงมือ', '', 'กล่อง', 12, 10, 0, '', 1, 'both', 2, 0]]);
  put('ประวัติการเบิก', [['เลขที่', 'วันที่', 'ประเภท', 'ผู้เบิก/ผู้ยืม', 'แผนก', 'รายการพัสดุ', 'จำนวนรวม', 'สถานะ', 'กำหนดคืน', 'หมายเหตุ',
    'id', 'phone', 'purpose', 'borrow_date', 'due_date', 'status', 'created_at', 'approved_at', 'returned_at', 'type'],
  ['BR69-001', '1/10/2569 09:00', 'ยืม', 'ผู้ยืมเดิม', 'ICU', 'ถุงมือ ×2 กล่อง', 2, 'กำลังยืม', '31/12/2569', '', 1, '', '', '2026-10-01', '2026-12-31', 'borrowed', '2026-10-01 09:00', '2026-10-01 09:00', '', 'borrow']]);
  put('รายการในคำขอ', [['request_id', 'item_id', 'qty', 'returned_qty', 'lost_qty', 'ค้างคืน'], [1, 1, 2, 0, 0, 2]]);
  put('ประวัติสต็อก', [['id', 'created_at', 'item_id', 'type', 'qty', 'available_after', 'total_after', 'request_no', 'note']]);
  put('หน่วยงาน', [['name', 'full_name'], ['ICU', '']]);
  put('พัสดุที่ถูกยืมอยู่', [['เลขที่'], ['BR69-001']]);
  put('รายการเบิก-ยืม', [['วันที่'], ['x']]);
  ctx.ScriptApp.newTrigger('autoReturnDaily').timeBased().everyDays(1).atHour(0).nearMinute(5).create();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  const st = post({ action: 'load', pin: '1234' }).state;
  assert.deepEqual(st.requests.map((r) => [r.request_no, r.borrower_name, r.status]), [['BR69-001', 'ผู้ยืมเดิม', 'issued']]);
  assert.deepEqual([st.items[0].available_qty, 'total_qty' in st.items[0], 'kind' in st.items[0]], [10, false, false]);
  assert.equal(post({ action: 'createRequest', payload: { borrower_name: 'คนใหม่', department: 'ICU', items: [{ item_id: 1, qty: 1 }] } }).ok, true);
  assert.equal(sheets['พัสดุที่ถูกยืมอยู่'], undefined, 'แท็บของระบบยืมถูกลบ');
  assert.equal(sheets['รายการเบิก-ยืม'], undefined);
  assert.deepEqual(sheets['รายการเบิก'].data[0], ['วันที่เวลาที่เบิก', 'เลขที่', 'ผู้เบิก', 'แผนก', 'รหัสพัสดุ', 'ชื่อพัสดุ', 'จำนวน', 'หน่วย', 'ราคาต่อหน่วย', 'รวมเงิน (บาท)']);
  assert.equal(sheets['รายการเบิก'].data.length, 3);
  assert.deepEqual(sheets['อุปกรณ์'].data[0], [...Core.TABLES.items, 'เบิกไปแล้วรวม']);
  assert.equal(sheets['อุปกรณ์'].data[1][Core.TABLES.items.indexOf('available_qty')], '9');
  assert.deepEqual(sheets['รายการในคำขอ'].data[0], ['request_id', 'item_id', 'qty', 'price', 'short_qty', 'เลขที่', 'รหัสพัสดุ', 'ชื่อพัสดุ', 'หน่วย', 'รวมเงิน (บาท)']);
  const hdr = sheets['ประวัติการเบิก'].data[0];
  assert.ok(!hdr.some((h) => /ยืม|คืน|ประเภท|due|return|type|approved|borrow_date|สถานะ/.test(h)), hdr.join());
  assert.ok(sheets['ประวัติการเบิก'].cleared, 'สีหัวตารางเดิมถูกล้าง');
  assert.equal(post({ action: 'load', pin: '1234' }).state.requests.find((r) => r.request_no === 'BR69-001').borrower_name, 'ผู้ยืมเดิม');
  // ตัวตั้งเวลา "คืนอัตโนมัติ" ของระบบเดิมลบตัวเองทิ้งเมื่อทำงาน
  ctx.autoReturnDaily();
  assert.deepEqual(triggers, []);
});

test('core: request numbers are short (WD69-001) and count up within the Buddhist year', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const at = (d) => ({ isAdmin: false, now: new Date(d + 'T09:00:00') });
  const w = (d) => {
    const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 1 }] }, at(d));
    return db.requests.find((r) => r.id === id).request_no;
  };
  assert.equal(w('2026-03-01'), 'WD69-001');
  assert.equal(w('2026-11-30'), 'WD69-002'); // ไม่เริ่มใหม่ทุกเดือน
  db.requests.push({ ...db.requests[0], id: 50, request_no: 'BR69-007' }); // ใบยืมเดิมไม่กระทบเลขใบเบิก
  assert.equal(w('2026-12-01'), 'WD69-003');
  assert.equal(w('2027-01-02'), 'WD70-001'); // ขึ้นปีใหม่ เริ่ม 001
  // เลขเกิน 999 ขยายเป็น 4 หลัก
  db.requests.push({ ...db.requests[0], id: 999, request_no: 'WD70-999' });
  assert.equal(w('2027-01-03'), 'WD70-1000');
  assert.equal(w('2027-01-04'), 'WD70-1001');
});

test('core: sheet tables add readable Thai columns (withdraw only, time to the second)', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const gloves = db.items.find((i) => i.code === 'MD-005');
  const paper = db.items.find((i) => i.code === 'OF-001');
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 3 }] }, user);
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: gloves.id, qty: 2 }] }, user);
  const d = Core.sheetData(db);
  assert.deepEqual(Object.keys(d).sort(), ['budgets', 'categories', 'departments', 'items', 'locations', 'log', 'movements', 'request_items', 'requests', 'suppliers', 'units']);
  const col = (t, name) => d[t].header.indexOf(name);
  // แท็บประวัติการเบิก: คอลัมน์อ่านง่ายอยู่หน้า ครบทุกช่องของระบบ (หัวไทยแปลงกลับได้) ล่าสุดอยู่บน
  assert.deepEqual(d.requests.header.slice(0, 9), ['เลขที่', 'วันที่เวลาที่เบิก', 'ผู้เบิก', 'หัวหน้าแผนก', 'แผนก', 'รายการพัสดุ', 'จำนวนรวม', 'รวมเงิน (บาท)', 'หมายเหตุ']);
  assert.equal(d.requests.header[d.requests.wide - 1], 'รายการพัสดุ');
  assert.deepEqual(Core.TABLES.requests.filter((c) => !d.requests.header.map((h) => Core.fieldOf('requests', h)).includes(c)), []);
  const req = d.requests.rows[0];
  assert.equal(req[col('requests', 'จำนวนรวม')], 2);
  assert.match(d.requests.rows[1][col('requests', 'วันที่เวลาที่เบิก')], /^\d{1,2}\/\d{1,2}\/25\d\d \d{2}:\d{2}:\d{2}$/);
  assert.equal(req[col('requests', 'รายการพัสดุ')], 'ถุงมือ M ×2 กล่อง');
  assert.equal(d.request_items.rows[1][col('request_items', 'ชื่อพัสดุ')], 'ถุงมือ M');
  assert.equal(d.items.rows.find((r) => r[1] === 'OF-001')[col('items', 'เบิกไปแล้วรวม')], 3);
  assert.ok(!JSON.stringify([d.items.header, d.request_items.header, d.movements.header, d.log.header]).match(/ยืม|คืน|total|"kind"/));
  // แท็บรายการเบิก: ชื่อพัสดุ + จำนวน ล่าสุดอยู่บน
  const lc = (name) => d.log.header.indexOf(name);
  assert.deepEqual(d.log.rows.map((r) => [r[lc('ชื่อพัสดุ')], r[lc('จำนวน')], r[lc('หน่วย')]]), [['ถุงมือ M', 2, 'กล่อง'], ['กระดาษ A4', 3, 'รีม']]);
  assert.match(d.log.rows[0][lc('วันที่เวลาที่เบิก')], /^\d{1,2}\/\d{1,2}\/25\d\d \d{2}:\d{2}:\d{2}$/);
  // อ่านกลับจากชีต: คอลัมน์ไทยถูกละไว้ ข้อมูลเหมือนเดิม
  const back = {};
  Object.keys(Core.TABLES).forEach((t) => {
    // เหมือน Code.gs: แปลงหัวไทยกลับ แล้วข้ามคอลัมน์ที่ระบบสร้างไว้อ่านอย่างเดียว
    back[t] = d[t].rows.map((r) => Object.fromEntries(d[t].header.map((h, i) => [Core.fieldOf(t, h), String(r[i])])
      .filter(([k]) => Core.TABLES[t].includes(k))));
  });
  const loaded = Core.normalize(back);
  const be = String(new Date().getFullYear() + 543).slice(2);
  assert.deepEqual(loaded.requests.sort((a, b) => a.id - b.id).map((r) => [r.status, r.request_no, r.borrower_name, r.department]),
    [['issued', 'WD' + be + '-001', 'สมชาย ใจดี', 'งานธุรการ'], ['issued', 'WD' + be + '-002', 'สมชาย ใจดี', 'งานธุรการ']]);
  assert.equal(loaded.items.find((i) => i.code === 'MD-005').available_qty, gloves.available_qty);
  assert.deepEqual(loaded.requests[0].created_at, db.requests[0].created_at);
});

test('Cloudflare _headers is generated from netlify.toml (same CSP and cache rules)', () => {
  const { build } = require('../scripts/cf-headers.js');
  const toml = fs.readFileSync(path.join(__dirname, '../netlify.toml'), 'utf8');
  const out = build(toml);
  const csp = toml.match(/Content-Security-Policy = "(.*)"/)[1];
  assert.ok(out.includes('/*\n  Content-Security-Policy: ' + csp + '\n'));
  assert.match(out, /\n {2}X-Frame-Options: DENY\n/);
  assert.match(out, /\/fonts\/\*\n {2}Cache-Control: public, max-age=31536000, immutable/);
  assert.match(out, /\/vendor\/\*\n {2}Cache-Control: public, max-age=31536000, immutable/);
});

test('Cloudflare build marks preview branches as the test site, the main branch as the real site', () => {
  const { buildInfo } = require('../scripts/cf-headers.js');
  assert.equal(buildInfo({}), null, 'ไม่ได้ build บน Cloudflare: ใช้ไฟล์ตั้งต้น (เว็บจริง)');
  const parse = (js) => JSON.parse(js.match(/BUILD_INFO = (\{.*\});/)[1]);
  const prod = parse(buildInfo({ WORKERS_CI_BRANCH: 'claude/magical-hamilton-g35q6e', WORKERS_CI_COMMIT_SHA: 'abcdef1234567' }));
  assert.deepEqual([prod.test, prod.commit], [false, 'abcdef1']);
  const prev = parse(buildInfo({ WORKERS_CI_BRANCH: 'claude/admiring-clarke-lvp2ic', WORKERS_CI_COMMIT_SHA: '1234567890' }));
  assert.deepEqual([prev.test, prev.branch, prev.commit], [true, 'claude/admiring-clarke-lvp2ic', '1234567']);
  assert.equal(parse(buildInfo({ CF_PAGES_BRANCH: 'fix-x', CF_PAGES_COMMIT_SHA: 'ffffffffff' })).test, true);
  // ไฟล์ตั้งต้นใน repo = เว็บจริง ยกเว้นลิงก์ preview ของ Netlify / Vercel
  const src = fs.readFileSync(path.join(__dirname, '../docs/build-info.js'), 'utf8');
  const isTest = (hostname) => { const ctx = { window: {}, location: { hostname } }; vm.runInNewContext(src, ctx); return ctx.window.BUILD_INFO.test; };
  for (const h of ['pakkred-supply.cocolnwza004.workers.dev', 'parkkredhospitalsupply.netlify.app', 'cocolnwza004.github.io', 'borrow-cocolnwza004s-projects.vercel.app', 'borrow-ten.vercel.app', 'localhost', 'supply.example.go.th']) {
    assert.equal(isTest(h), false, h + ' = เว็บจริง');
  }
  for (const h of ['deploy-preview-30--parkkredhospitalsupply.netlify.app', 'claude-admiring-clarke-lvp2ic--parkkredhospitalsupply.netlify.app',
    'borrow-git-claude-admiring-clarke-lvp2ic-cocolnwza004s-projects.vercel.app', 'borrow-2b1is6tfx-cocolnwza004s-projects.vercel.app']) {
    assert.equal(isTest(h), true, h + ' = เว็บทดสอบ');
  }
});

test('Apps Script: withdrawing an out-of-stock item writes a negative balance to the sheet; receiving offsets it', () => {
  const { sheets, ctx } = mockAppsScript();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/AllInOne.gs'), 'utf8'), ctx);
  ctx.setup();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  const inv = sheets['อุปกรณ์'];
  const col = inv.data[0].indexOf('available_qty');
  const row = () => inv.data.find((r, i) => i > 0 && Number(r[col]) === 0); // พัสดุที่หมดในชีต
  const outRow = row();
  const id = Number(outRow[0]);
  const cell = () => inv.data.find((r) => r[0] === String(id))[col];
  const w = post({ action: 'createRequest', payload: { borrower_name: 'ก ข', department: 'ICU', items: [{ item_id: id, qty: 3 }] } });
  assert.equal(w.ok, true, w.error);
  assert.equal(cell(), '-3');
  assert.equal(post({ action: 'load' }).state.items.find((i) => i.id === id).available_qty, -3);
  assert.equal(post({ action: 'stock', payload: { item_id: id, type: 'receive', qty: 10 }, pin: '1234' }).ok, true);
  assert.equal(cell(), '7');
});

test('Apps Script: resetForLaunch clears history and zeroes stock but keeps items and departments', () => {
  const { sheets, ctx, logs } = mockAppsScript();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/AllInOne.gs'), 'utf8'), ctx);
  ctx.setup();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  post({ action: 'createRequest', payload: { borrower_name: 'ทดลอง', department: 'ICU', items: [{ item_id: 2, qty: 3 }] } });
  post({ action: 'createRequest', payload: { borrower_name: 'ทดลอง', department: 'ER', items: [{ item_id: 4, qty: 1 }] } });
  post({ action: 'saveItem', payload: { id: 5, code: 'NSO-005', name: 'ชื่อที่แก้แล้ว', category: 'เวชภัณฑ์มิใช่ยา', unit: 'กล่อง', min_qty: 7, location: 'ห้อง 2', active: 1 }, pin: '1234' });
  const items = sheets['อุปกรณ์'].data.length;
  const depts = sheets['หน่วยงาน'].data.length;
  ctx.resetForLaunch();
  assert.match(logs.at(-1), /ลบใบเบิก 2 ใบ/);
  for (const t of ['ประวัติการเบิก', 'รายการในคำขอ', 'ประวัติสต็อก', 'รายการเบิก']) assert.equal(sheets[t].data.length, 1, t + ' เหลือแค่หัวตาราง');
  assert.equal(sheets['อุปกรณ์'].data.length, items);
  assert.equal(sheets['หน่วยงาน'].data.length, depts);
  const st = post({ action: 'load', pin: '1234' }).state;
  assert.ok(st.items.every((i) => i.available_qty === 0));
  assert.equal(st.requests.length + st.movements.length + st.request_items.length, 0);
  const edited = st.items.find((i) => i.id === 5);
  assert.deepEqual([edited.name, edited.unit, edited.min_qty, edited.location], ['ชื่อที่แก้แล้ว', 'กล่อง', 7, 'ห้อง 2']);
  // ใช้งานต่อได้ทันที: เลขที่เริ่มใหม่ และเบิกของที่ยอดเป็น 0 ได้ (ติดลบ)
  const w = post({ action: 'createRequest', payload: { borrower_name: 'คนแรก', department: 'ICU', items: [{ item_id: 2, qty: 1 }] } });
  assert.equal(w.ok, true);
  assert.match(post({ action: 'load', pin: '1234' }).state.requests[0].request_no, /^WD\d\d-001$/);
});

test('Apps Script: an item row typed straight into the sheet (no id/active/unit) is picked up and can be withdrawn', () => {
  const { sheets, ctx, cache } = mockAppsScript();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/AllInOne.gs'), 'utf8'), ctx);
  ctx.setup();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  const inv = sheets['อุปกรณ์'];
  const h = inv.data[0];
  const row = (vals) => h.map((c) => (c in vals ? String(vals[c]) : ''));
  // เจ้าหน้าที่พิมพ์แถวใหม่ท้ายตาราง: ใส่แค่รหัส ชื่อ คงเหลือ
  inv.data.push(row({ code: 'NEW-1', name: 'ถุงมือไนไตรล์ M', available_qty: 50 }));
  // แถวที่คัดลอกมาแล้ว id ซ้ำกับของเดิม
  inv.data.push(row({ id: 2, code: 'NEW-2', name: 'ผ้าก๊อซ 3x3', unit: 'ห่อ', available_qty: 10, active: 1 }));
  cache.clear(); // แก้ในชีตเอง: เว็บเห็นเมื่อแคชยอดสต็อก (20 วินาที) หมดอายุ
  const st = post({ action: 'load' }).state;
  const glove = st.items.find((i) => i.code === 'NEW-1');
  const gauze = st.items.find((i) => i.code === 'NEW-2');
  assert.deepEqual([glove.id, glove.active, glove.unit, glove.available_qty], [N + 1, 1, 'ชิ้น', 50]);
  assert.equal(gauze.id, N + 2);
  assert.equal(st.items.find((i) => i.id === 2).code, 'NSO-002'); // ของเดิมไม่เปลี่ยน
  const w = post({ action: 'createRequest', payload: { borrower_name: 'ก', department: 'ICU', items: [{ item_id: N + 1, qty: 5 }, { item_id: N + 2, qty: 1 }] } });
  assert.equal(w.ok, true, w.error);
  // id ที่ระบบตั้งให้ถูกเขียนกลับลงชีต
  const back = (code) => inv.data.find((r) => r[h.indexOf('code')] === code);
  assert.deepEqual([back('NEW-1')[0], back('NEW-1')[h.indexOf('available_qty')]], [String(N + 1), '45']);
  assert.deepEqual([back('NEW-2')[0], back('NEW-2')[h.indexOf('available_qty')]], [String(N + 2), '9']);
  assert.equal(inv.data.filter((r, i) => i > 0 && r[0] === '2').length, 1);
});

test('Apps Script: updateSheet adds missing tabs (บริษัท) and keeps every row', () => {
  const { sheets, ctx, logs } = mockAppsScript();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/AllInOne.gs'), 'utf8'), ctx);
  ctx.setup();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  assert.equal(post({ action: 'createRequest', payload: { borrower_name: 'ก', department: 'ICU', items: [{ item_id: 1, qty: 2 }] } }).ok, true);
  assert.throws(() => ctx.setup(), /updateSheet/);
  delete sheets['บริษัท']; // ชีตที่ใช้โค้ดเวอร์ชันก่อนมีแท็บบริษัท
  const before = JSON.stringify(sheets['ประวัติการเบิก'].data);
  ctx.updateSheet();
  assert.match(logs.at(-1), /สร้างแท็บ บริษัท/);
  assert.equal(sheets['บริษัท'].data[0][0], 'name');
  assert.equal(JSON.stringify(sheets['ประวัติการเบิก'].data), before);
  assert.equal(post({ action: 'load', pin: '1234' }).state.requests.length, 1);
  ctx.updateSheet();
  assert.match(logs.at(-1), /มีแท็บครบแล้ว/);
});

test('Apps Script: loadNewStock replaces every item with the new stock file and keeps departments', () => {
  const { sheets, ctx, logs } = mockAppsScript();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/AllInOne.gs'), 'utf8'), ctx);
  // ชีตเดิม: รายการพัสดุชุดเก่า 3 รายการ + แผนกที่เพิ่มเอง + มีประวัติเบิก
  const OLD = { departments: [['ICU', 'งานการพยาบาลผู้ป่วยหนัก'], ['คลินิกพิเศษ', 'แผนกที่เพิ่มเอง']], categories: ['เก่า'],
    items: [['OLD-1', 'ของเก่า 1', 'เก่า', 'ชิ้น', 5, 0, '', 'both'], ['OLD-2', 'ของเก่า 2', 'เก่า', 'ชิ้น', 9, 0, '', 'both'], ['OLD-3', 'ของเก่า 3', 'เก่า', 'ชิ้น', 1, 0, '', 'both']] };
  ctx.saveDb_(Core.seed(new Date(), OLD));
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  assert.equal(post({ action: 'createRequest', payload: { borrower_name: 'ก', department: 'คลินิกพิเศษ', items: [{ item_id: 1, qty: 2 }] } }).ok, true);
  ctx.loadNewStock();
  assert.match(logs.at(-1), /301 รายการ \(เดิม 3 รายการ, ลบใบเบิก 1 ใบ\)/);
  const st = post({ action: 'load', pin: '1234' }).state;
  assert.equal(st.items.length, N);
  assert.deepEqual(st.items.map((i) => [i.code, i.name, i.available_qty]), SEED.items.map((x) => [x[0], x[1], x[4]]));
  assert.equal(st.requests.length + st.request_items.length, 0);
  assert.deepEqual(st.departments.map((d) => d.name), ['ICU', 'คลินิกพิเศษ']); // แผนกเดิมอยู่ครบ
  assert.ok(st.categories.some((c) => c.name === 'เวชภัณฑ์มิใช่ยา'));
  for (const t of ['ประวัติการเบิก', 'รายการเบิก']) assert.equal(sheets[t].data.length, 1);
  assert.equal(sheets['อุปกรณ์'].data.length, N + 1);
  // เบิกได้ทันทีด้วยรหัสใหม่
  const w = post({ action: 'createRequest', payload: { borrower_name: 'ข', department: 'ICU', items: [{ item_id: 1, qty: 3 }] } });
  assert.equal(w.ok, true);
  assert.equal(post({ action: 'load' }).state.items[0].available_qty, Q(1) - 3);
});

test('core: department budgets per fiscal year — every withdrawal cuts its department budget, history shows each round', () => {
  const db = Core.seed(new Date(), FIXTURE);
  db.items.forEach((i) => { i.price = 10; });
  const at = (d) => ({ ...admin, now: new Date(d) });
  // ตั้งงบช้ากว่าใบเบิกแรกได้ (งบทั้งปี)
  Core.run(db, 'createRequest', { ...person, department: 'ICU', items: [{ item_id: 1, qty: 3 }, { item_id: 2, qty: 1 }] }, { now: new Date('2026-10-05T09:00:00') });
  assert.equal(Core.run(db, 'setBudgets', { fiscal_year: 2570, items: [{ department: 'ICU', amount: '1,000' }, { department: 'งานธุรการ', amount: 0 }] }, at('2026-10-06T08:00:00')), 1);
  Core.run(db, 'createRequest', { ...person, department: 'ICU', items: [{ item_id: 3, qty: 2 }] }, { now: new Date('2026-11-01T09:00:00') });
  Core.run(db, 'addBudget', { department: 'ICU', fiscal_year: '2570', amount: -100, note: 'โอนให้แผนกอื่น' }, at('2026-11-02T09:00:00'));
  // ใบเบิกปีงบก่อน (ก.ย. 2569) ไม่ตัดงบปี 2570
  Core.run(db, 'createRequest', { ...person, department: 'ICU', items: [{ item_id: 1, qty: 1 }] }, { now: new Date('2026-09-30T09:00:00') });
  const s = Core.budgetSummary(db, 2570);
  const icu = s.departments.find((d) => d.name === 'ICU');
  assert.deepEqual([icu.budget, icu.used, icu.remaining, icu.docs, icu.percent], [900, 60, 840, 2, 6.7]);
  assert.deepEqual(icu.history.map((h) => [h.kind, h.amount, h.kind === 'cut' ? h.balance : h.total]),
    [['cut', -40, 860], ['budget', 1000, 1000], ['cut', -20, 840], ['budget', -100, 900]]);
  assert.deepEqual(icu.history[0].categories, [{ name: 'ทั่วไป', value: 40 }]);
  assert.equal(icu.history[0].request_no, 'WD69-001');
  assert.deepEqual(s.totals, { budget: 900, used: 60, remaining: 840, departments: 1, over: 0 });
  assert.equal(Core.budgetSummary(db, 2569).departments.find((d) => d.name === 'ICU').used, 10);
  assert.deepEqual([Core.fiscalYear('2026-10-01'), Core.fiscalYear('2026-09-30')], ['2570', '2569']);
  // ลบรายการงบ · ตั้งงบซ้ำค่าเดิมไม่บันทึก · สิทธิ์เจ้าหน้าที่ · ข้อมูลไม่ถูกต้อง
  Core.run(db, 'removeBudget', { id: db.budgets.at(-1).id }, admin);
  assert.equal(Core.budgetSummary(db, 2570).departments.find((d) => d.name === 'ICU').budget, 1000);
  assert.equal(Core.run(db, 'setBudgets', { fiscal_year: 2570, items: [{ department: 'ICU', amount: 1000 }] }, admin), 0);
  assert.throws(() => Core.run(db, 'addBudget', { department: 'ICU', fiscal_year: 2570, amount: 5 }, user), /PIN/);
  assert.throws(() => Core.run(db, 'addBudget', { department: 'ไม่มี', fiscal_year: 2570, amount: 5 }, admin), /ไม่พบแผนก/);
  assert.throws(() => Core.run(db, 'addBudget', { department: 'ICU', fiscal_year: 70, amount: 5 }, admin), /ปีงบประมาณ/);
  assert.throws(() => Core.run(db, 'setBudgets', { fiscal_year: 2570, items: [{ department: 'ICU', amount: -1 }] }, admin), /ตั้งแต่ 0/);
  // งบไม่ส่งให้ผู้ใช้ทั่วไป · อ่านกลับจากชีต (ข้อความ) ได้ค่าติดลบถูกต้อง
  assert.equal(Core.publicView(db, 0).budgets, undefined);
  const back = Core.normalize(JSON.parse(JSON.stringify({ ...db, budgets: [{ id: '1', department: 'ICU', fiscal_year: '2570', amount: '-1,250.50', note: '', created_at: '2026-10-06 08:00:00' }] })));
  assert.equal(back.budgets[0].amount, -1250.5);
});

test('Apps Script: budgets saved in the งบประมาณแผนก tab and read back', () => {
  const { sheets, ctx } = mockAppsScript();
  for (const f of ['core.js', 'apps-script/Code.gs', 'apps-script/Line.gs', 'seed-data.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs', f), 'utf8'), ctx);
  ctx.setup();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  assert.equal(post({ action: 'setBudgets', payload: { fiscal_year: 2570, items: [{ department: 'ICU', amount: 5000 }] } }).ok, false); // ต้องใช้ PIN
  assert.equal(post({ action: 'setBudgets', payload: { fiscal_year: 2570, items: [{ department: 'ICU', amount: 5000 }] }, pin: '1234' }).ok, true);
  assert.deepEqual(sheets['งบประมาณแผนก'].data[0], ['id', 'department', 'fiscal_year', 'amount', 'note', 'created_at']);
  const st = post({ action: 'load', pin: '1234' }).state;
  assert.deepEqual([st.budgets.length, st.budgets[0].department, st.budgets[0].fiscal_year, st.budgets[0].amount], [1, 'ICU', '2570', 5000]);
  assert.equal(post({ action: 'load' }).state.budgets, undefined);
});

test('core: deleteItem removes an unused item for good, hides one that is on a slip or was received from a supplier', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const at = { ...admin, now: new Date('2026-11-01T10:00:00') };
  const [unused, onSlip, bought] = [db.items[0], db.items[1], db.items[2]];
  Core.run(db, 'stock', { item_id: unused.id, type: 'adjust', counted_qty: 7 }, at); // ตรวจนับอย่างเดียว ไม่นับเป็นการใช้
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: onSlip.id, qty: 1 }] }, user);
  Core.run(db, 'receiveBatch', { supplier: 'บริษัท เอ', delivery_no: 'IV-1', date: '2026-10-30', items: [{ item_id: bought.id, qty: 3, price: '5' }] }, at);
  assert.deepEqual(Core.itemUsage(db, unused.id), { requests: 0, receipts: 0, deletable: true });
  assert.deepEqual(Core.itemUsage(db, onSlip.id), { requests: 1, receipts: 0, deletable: false });
  assert.deepEqual(Core.itemUsage(db, bought.id), { requests: 0, receipts: 1, deletable: false });
  assert.throws(() => Core.run(db, 'deleteItem', { id: unused.id }, user), /PIN/);
  const n = db.items.length;
  assert.deepEqual(Core.run(db, 'deleteItem', { id: unused.id }, at), { deleted: true });
  assert.equal(db.items.length, n - 1);
  assert.ok(!Core.byId(db.items, unused.id));
  assert.equal(db.movements.filter((m) => m.item_id === unused.id).length, 0, 'ประวัติยอดยกมา/ตรวจนับของรายการนั้นหายไปด้วย');
  assert.deepEqual(Core.run(db, 'deleteItem', { id: onSlip.id }, at), { hidden: true, requests: 1, receipts: 0 });
  assert.equal(onSlip.active, 0);
  assert.equal(Core.run(db, 'deleteItem', { id: bought.id }, at).hidden, true);
  assert.equal(db.requests.length, 1, 'ใบเบิกเดิมอยู่ครบ');
  assert.throws(() => Core.run(db, 'createRequest', { ...person, items: [{ item_id: onSlip.id, qty: 1 }] }, user), /ปิดใช้งาน/);
  assert.throws(() => Core.run(db, 'deleteItem', { id: unused.id }, at), /ไม่พบรายการพัสดุ/);
});

test('core: temporary delivery note gets a ชั่วคราว-N number, counts as a receipt, and becomes real once the number is entered', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const at = { ...admin, now: new Date('2026-11-01T10:20:30') };
  const [paper, gloves] = [db.items[0], db.items[1]];
  const before = paper.available_qty;
  const r = Core.run(db, 'receiveBatch', { supplier: 'บริษัท เอ', delivery_no: 'ignored', temp: true, date: '2026-10-28',
    items: [{ item_id: paper.id, qty: 10, price: '50' }, { item_id: gloves.id, qty: 2, price: '20' }] }, at);
  assert.deepEqual(r, { count: 2, delivery_no: 'ชั่วคราว-1' });
  assert.equal(paper.available_qty, before + 10, 'ยอดเข้าสต็อกทันที');
  const r2 = Core.run(db, 'receiveBatch', { temp: true, date: '2026-10-29', items: [{ item_id: paper.id, qty: 1, price: '50' }] }, at);
  assert.equal(r2.delivery_no, 'ชั่วคราว-2');
  let t = Core.tempDeliveries(db);
  assert.deepEqual(t.map((d) => [d.delivery_no, d.supplier, d.lines.length, d.value]), [['ชั่วคราว-1', 'บริษัท เอ', 2, 540], ['ชั่วคราว-2', '', 1, 50]]);
  assert.equal(Core.supplierSummary(db, '2026').find((s) => s.name === 'บริษัท เอ').docs[0].delivery_no, 'ชั่วคราว-1', 'นับเป็นการรับจากบริษัท');
  // ใส่เลขจริง: ทุกรายการในใบเปลี่ยน + แก้บริษัทได้
  assert.throws(() => Core.run(db, 'finalizeDelivery', { from: 'ชั่วคราว-1', delivery_no: '' }, at), /เลขใบส่งของจริง/);
  assert.throws(() => Core.run(db, 'finalizeDelivery', { from: 'ชั่วคราว-1', delivery_no: 'ชั่วคราว-9' }, at), /เลขใบส่งของจริง/);
  assert.throws(() => Core.run(db, 'finalizeDelivery', { from: 'IV-1', delivery_no: 'IV-2' }, at), /ไม่ใช่ใบส่งของชั่วคราว/);
  assert.throws(() => Core.run(db, 'finalizeDelivery', { from: 'ชั่วคราว-1', delivery_no: 'IV-77' }, user), /PIN/);
  assert.equal(Core.run(db, 'finalizeDelivery', { from: 'ชั่วคราว-1', delivery_no: 'IV-77', supplier: 'บริษัท บี' }, at), 2);
  const real = db.movements.filter((m) => m.delivery_no === 'IV-77');
  assert.deepEqual(real.map((m) => m.supplier), ['บริษัท บี', 'บริษัท บี']);
  assert.throws(() => Core.run(db, 'finalizeDelivery', { from: 'ชั่วคราว-1', delivery_no: 'IV-78' }, at), /ไม่พบใบส่งของชั่วคราว/);
  // แก้ทีละล็อตด้วยเลขจริงก็เป็นใบจริงเหมือนกัน
  const last = db.movements.find((m) => m.delivery_no === 'ชั่วคราว-2');
  Core.run(db, 'editReceipt', { id: last.id, date: '2026-10-29', delivery_no: 'IV-80' }, at);
  t = Core.tempDeliveries(db);
  assert.equal(t.length, 0);
  assert.equal(paper.available_qty, before + 11, 'ใส่เลขจริงไม่กระทบยอดสต็อก');
});

test('core: flow report keeps temporary delivery notes out of the received total until the real number is entered', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const at = { ...admin, now: new Date('2026-11-01T10:20:30') };
  const [paper, gloves] = [db.items[0], db.items[1]];
  Core.run(db, 'receiveBatch', { delivery_no: 'IV-1', date: '2026-10-10', items: [{ item_id: paper.id, qty: 10, price: '10' }] }, at);
  Core.run(db, 'receiveBatch', { temp: true, date: '2026-10-11', items: [{ item_id: paper.id, qty: 2, price: '20' }, { item_id: gloves.id, qty: 1, price: '30.5' }] }, at);
  Core.run(db, 'receiveBatch', { temp: true, date: '2026-10-12', items: [{ item_id: gloves.id, qty: 1, price: '5' }] }, at);
  let s = Core.flowSummary(db, '2026-10');
  assert.deepEqual([s.totals.in_value, s.totals.in_qty, s.totals.in_count, s.totals.in_items], [100, 10, 1, 1]);
  assert.deepEqual(s.temp, { docs: 2, count: 3, qty: 4, value: 75.5 });
  assert.deepEqual(s.receipts.map((r) => r.delivery_no), ['IV-1']);
  assert.deepEqual(s.items.map((i) => i.item_id), [paper.id], 'พัสดุที่มีแต่ใบชั่วคราวไม่อยู่ในรายงาน');
  const y = Core.flowSummary(db, '2026');
  assert.deepEqual([y.totals.in_value, y.months[9].in_value, y.temp.value], [100, 100, 75.5]);
  assert.equal(Core.flowSummary(db, '2026-11').temp.count, 0);
  // ใส่เลขจริงเดือนพฤศจิกายน: นับในเดือนที่รับของ
  Core.run(db, 'finalizeDelivery', { from: 'ชั่วคราว-1', delivery_no: 'IV-2' }, at);
  s = Core.flowSummary(db, '2026-10');
  assert.deepEqual([s.totals.in_value, s.temp], [170.5, { docs: 1, count: 1, qty: 1, value: 5 }]);
});

test('core: flow report leaves receipts without a delivery number out of the total but lists them flagged', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const at = { ...admin, now: new Date('2026-11-01T10:20:30') };
  const [paper, gloves] = [db.items[0], db.items[1]];
  Core.run(db, 'receiveBatch', { delivery_no: 'IV-1', date: '2026-10-10', items: [{ item_id: paper.id, qty: 10, price: '10' }] }, at);
  Core.run(db, 'receiveBatch', { delivery_no: '', date: '2026-10-11', items: [{ item_id: gloves.id, qty: 2, price: '20.5' }] }, at);
  Core.run(db, 'receiveBatch', { delivery_no: ' - ', date: '2026-10-12', items: [{ item_id: paper.id, qty: 1, price: '7' }] }, at);
  Core.run(db, 'receiveBatch', { temp: true, date: '2026-10-13', items: [{ item_id: paper.id, qty: 1, price: '5' }] }, at);
  let s = Core.flowSummary(db, '2026-10');
  assert.deepEqual([s.totals.in_value, s.totals.in_qty, s.totals.in_count, s.totals.in_items], [100, 10, 1, 1]);
  assert.deepEqual(s.nodn, { count: 2, qty: 3, value: 48 });
  assert.equal(s.temp.value, 5, 'ใบชั่วคราวแยกยอดของตัวเอง');
  assert.deepEqual(s.receipts.map((r) => [r.delivery_no, !!r.no_dn, r.value]), [['IV-1', false, 100], ['', true, 41], ['', true, 7]]);
  assert.deepEqual(s.items.map((i) => i.item_id), [paper.id]);
  assert.equal(Core.flowSummary(db, '2026').months[9].in_value, 100);
  // ใส่เลขแล้วนับทันที
  Core.run(db, 'editReceipt', { id: s.receipts[1].id, date: '2026-10-11', delivery_no: 'IV-2' }, at);
  s = Core.flowSummary(db, '2026-10');
  assert.deepEqual([s.totals.in_value, s.nodn.count], [141, 1]);
});

test('core: receive a whole delivery note, backdate it, and edit a lot price/date afterwards', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const at = { ...admin, now: new Date('2026-11-01T10:20:30') };
  const [paper, gloves] = [db.items[0], db.items[1]];
  const n = Core.run(db, 'receiveBatch', { supplier: 'บริษัท เอ', delivery_no: 'IV-9', date: '2026-10-28', set_price: true,
    items: [{ item_id: paper.id, qty: 10, price: '95.50', expiry_date: '' }, { item_id: gloves.id, qty: 4, price: '', expiry_date: '2027-06-30' }] }, at);
  assert.equal(n, 2);
  const [a, b] = db.movements.slice(-2);
  assert.deepEqual([a.created_at, a.qty, a.price, a.supplier, a.delivery_no], ['2026-10-28 10:20:30', 10, 95.5, 'บริษัท เอ', 'IV-9']);
  assert.deepEqual([b.price, b.expiry_date], [gloves.price || 0, '2027-06-30']); // ไม่ใส่ราคา = ราคาปัจจุบัน
  assert.deepEqual([paper.available_qty, paper.price, gloves.available_qty], [130, 95.5, 10]);
  // แก้ราคาและวันที่ของล็อต (เวลาเดิม) · ตั้งเป็นราคาปัจจุบัน
  Core.run(db, 'editReceipt', { id: a.id, price: 90, date: '2026-10-20', supplier: 'บริษัท บี', delivery_no: 'IV-10', expiry_date: '2028-01-31', set_price: true }, at);
  assert.deepEqual([a.created_at, a.price, a.supplier, a.delivery_no, a.expiry_date, paper.price, a.qty], ['2026-10-20 10:20:30', 90, 'บริษัท บี', 'IV-10', '2028-01-31', 90, 10]);
  const sup = Core.supplierSummary(db, '2026').find((s) => s.name === 'บริษัท บี');
  assert.deepEqual([sup.value, sup.docs[0].delivery_no, sup.docs[0].lines[0].id], [900, 'IV-10', a.id]);
  // ตรวจข้อมูล: วันที่ไม่มีจริง / อนาคต / ไม่ใช่รายการรับเข้า / ไม่มี PIN
  assert.throws(() => Core.run(db, 'editReceipt', { id: a.id, date: '2026-02-30' }, at), /วันที่รับเข้าไม่ถูกต้อง/);
  assert.throws(() => Core.run(db, 'editReceipt', { id: a.id, date: '2026-11-02' }, at), /ไม่เกินวันนี้/);
  assert.throws(() => Core.run(db, 'editReceipt', { id: a.id, expiry_date: '2027-04-31' }, at), /วันหมดอายุไม่ถูกต้อง/);
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 1 }] }, user);
  assert.throws(() => Core.run(db, 'editReceipt', { id: db.movements.at(-1).id, date: '2026-10-01' }, at), /เฉพาะรายการรับเข้า/);
  assert.throws(() => Core.run(db, 'receiveBatch', { items: [{ item_id: paper.id, qty: 1 }] }, user), /PIN/);
  assert.throws(() => Core.run(db, 'receiveBatch', { date: '2026-10-01', items: [{ item_id: paper.id, qty: 0 }] }, at), /ตั้งแต่ 1/);
  assert.equal(db.movements.filter((m) => m.type === 'receive' && m.delivery_no === 'IV-9').length, 1, 'ล็อตที่ผิดไม่ถูกบันทึกบางส่วน');
  // รับเข้ารายการเดียวย้อนวันที่ได้
  Core.run(db, 'stock', { item_id: gloves.id, type: 'receive', qty: 2, date: '2026-10-15' }, at);
  assert.equal(db.movements.at(-1).created_at, '2026-10-15 10:20:30');
});

test('core: pack size — guessed from the name, set in bulk, shown per unit, and convert a box item to pieces', () => {
  const db = Core.seed(new Date(), {
    departments: [['ICU', '']], categories: ['ทั่วไป'],
    items: [['B-1', 'Blade No10 (100ชิ้น/กล่อง)', 'ทั่วไป', 'กล่อง', 12, 2, ''], ['S-1', 'silk no3/0 (กล่อง) 3โหล/กล่อง', 'ทั่วไป', 'กล่อง', 5, 0, ''],
      ['C-1', 'Cutting No 21 (โหล)', 'ทั่วไป', 'โหล', 4, 0, ''], ['A-1', 'Airway 100mm', 'ทั่วไป', 'ชิ้น', 20, 0, ''], ['X-1', 'Cord Clamp(100ชิ้น/กล่อง)', 'ทั่วไป', 'ชิ้น', 50, 0, '']],
  });
  const by = (c) => db.items.find((i) => i.code === c);
  assert.deepEqual(['B-1', 'S-1', 'C-1', 'A-1', 'X-1'].map((c) => [by(c).pack_qty, by(c).pack_unit]),
    [[100, 'ชิ้น'], [36, 'ชิ้น'], [12, 'ชิ้น'], ['', ''], ['', '']]); // X-1 นับเป็นชิ้นอยู่แล้ว (ว่าง = ยังไม่ได้ตั้ง)
  const g = (name, unit) => Core.guessPack({ name, unit });
  assert.deepEqual([g('Extension 36 นิ้ว(100ขิ้น/กล่อง)', 'กล่อง'), g('Gauze 100ชิ้น/Pack', 'แพ็ค'), g('Spinocan 25pc/box', 'กล่อง'), g('IOBAN 6640 10 pc (กล่อง)', 'กล่อง'), g('Spinocan 25pc/box', 'ชิ้น'), g('Nylon (1โหล/กล่อง)', 'กล่อง')],
    [{ qty: 100, unit: 'ชิ้น' }, { qty: 100, unit: 'ชิ้น' }, { qty: 25, unit: 'ชิ้น' }, { qty: 10, unit: 'ชิ้น' }, null, { qty: 12, unit: 'ชิ้น' }]);
  // ชีตเก่าที่ยังไม่มีคอลัมน์: เดาให้ · ตั้งเป็น 0 แล้ว (ไม่มีขนาดบรรจุ) ไม่เดาซ้ำ
  const back = Core.normalize(JSON.parse(JSON.stringify({ ...db, items: db.items.map((i) => ({ ...i, pack_qty: i.code === 'C-1' ? 0 : '', pack_unit: '' })) })));
  assert.deepEqual(back.items.map((i) => i.pack_qty), [100, 36, 0, '', '']); // เดาไม่ได้ = ยังไม่ได้ตั้ง
  // ตั้งหลายรายการ · แก้ในฟอร์มพัสดุ · ไม่ส่งช่องนี้ = คงเดิม
  Core.run(db, 'setPacks', { items: [{ item_id: by('A-1').id, pack_qty: 10, pack_unit: 'ชิ้น' }, { item_id: by('S-1').id, pack_qty: 36, pack_unit: 'เส้น' }] }, admin);
  assert.deepEqual([by('A-1').pack_qty, by('S-1').pack_unit], [10, 'เส้น']);
  Core.run(db, 'saveItem', { id: by('A-1').id, code: 'A-1', name: 'Airway 100mm', unit: 'ชิ้น', pack_qty: '' }, admin);
  assert.deepEqual([by('A-1').pack_qty, by('A-1').pack_unit], [0, '']);
  Core.run(db, 'saveItem', { id: by('B-1').id, code: 'B-1', name: 'Blade No10 (100ชิ้น/กล่อง)', unit: 'กล่อง', price: 700, min_qty: 2 }, admin);
  assert.equal(by('B-1').pack_qty, 100);
  assert.throws(() => Core.run(db, 'setPacks', { items: [{ item_id: by('B-1').id, pack_qty: -1 }] }, admin), /ขนาดบรรจุ/);
  assert.throws(() => Core.run(db, 'setPacks', { items: [{ item_id: by('B-1').id, pack_qty: 5 }] }, user), /PIN/);
  // เปลี่ยนเป็นนับเป็นชิ้น: ยอด ประวัติ ใบเบิก คูณ 100 · ราคาหาร 100 · มูลค่าคงเดิม
  const b = by('B-1');
  const rid = Core.run(db, 'createRequest', { borrower_name: 'ก', department: 'ICU', items: [{ item_id: b.id, qty: 2 }] }, user);
  const valueBefore = Core.requestValue(db, rid);
  Core.run(db, 'convertToPieces', { item_id: b.id }, admin);
  assert.deepEqual([b.unit, b.available_qty, b.min_qty, b.price, b.pack_qty], ['ชิ้น', 1000, 200, 7, 0]);
  assert.equal(db.request_items.find((l) => l.request_id === rid).qty, 200);
  assert.equal(Core.requestValue(db, rid), valueBefore);
  assert.deepEqual(db.movements.filter((m) => m.item_id === b.id).slice(0, 2).map((m) => m.qty), [1200, -200]);
  assert.match(db.movements.at(-1).note, /เปลี่ยนหน่วยนับ กล่อง → ชิ้น \(1 กล่อง = 100 ชิ้น\)/);
  assert.throws(() => Core.run(db, 'convertToPieces', { item_id: b.id }, admin), /ขนาดบรรจุมากกว่า 1/);
});

// ปี พ.ศ. สองหลักของวันนี้: เทสที่ไม่กำหนดวันเองต้องผ่านได้ทุกปี
const YY = String(new Date().getFullYear() + 543).slice(-2);
test('core + Apps Script: LINE OA — link with PIN, push on each withdrawal, daily expiry/low-stock summary', () => {
  const { ctx, props, fetched, triggers } = mockAppsScript();
  for (const f of ['core.js', 'apps-script/Code.gs', 'apps-script/Line.gs', 'seed-data.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs', f), 'utf8'), ctx);
  ctx.setup();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  const hook = (text, source = { type: 'group', groupId: 'G1' }) =>
    post({ destination: 'U0', events: [{ type: 'message', replyToken: 'R', source, message: { type: 'text', text } }] });
  // ยังไม่ตั้ง token/ผู้รับ: เบิกได้ตามปกติ ไม่ส่งอะไร
  assert.equal(post({ action: 'createRequest', payload: { borrower_name: 'ก', department: 'ICU', items: [{ item_id: 2, qty: 1 }] } }).ok, true);
  assert.equal(fetched.length, 0);
  props.set('LINE_TOKEN', 'tok');
  assert.equal(hook('เชื่อมต่อ 0000').ok, true);
  assert.match(fetched.at(-1).body.messages[0].altText, /PIN ไม่ถูกต้อง/);
  assert.equal(JSON.parse(props.get('LINE_TARGETS') || '[]').length, 0);
  hook('เชื่อมต่อ 1234');
  assert.deepEqual(JSON.parse(props.get('LINE_TARGETS')).map((t) => t.id), ['G1']);
  assert.match(fetched.at(-1).url, /reply$/);
  // PIN ในคุณสมบัติของสคริปต์ใช้แทนค่าในโค้ด
  props.set('ADMIN_PIN', '9876');
  assert.equal(post({ action: 'checkPin', pin: '1234' }).ok, false);
  assert.equal(post({ action: 'checkPin', pin: '9876' }).result, true);
  hook('เชื่อมต่อ 9876', { type: 'user', userId: 'U9' });
  assert.equal(JSON.parse(props.get('LINE_TARGETS')).length, 2);
  // เบิก = push ถึงทุกผู้รับ พร้อมรายการ
  const n = fetched.length;
  assert.equal(post({ action: 'createRequest', payload: { borrower_name: 'สมหญิง', department: 'ICU', items: [{ item_id: 3, qty: 2 }] } }).ok, true);
  const pushes = fetched.slice(n);
  assert.deepEqual(pushes.map((f) => [f.url.endsWith('push'), f.body.to]), [[true, 'G1'], [true, 'U9']]);
  assert.equal(pushes[0].body.messages[0].type, 'flex', 'ค่าตั้งต้นส่งแบบการ์ด');
  assert.match(pushes[0].body.messages[0].altText, new RegExp(`มีผู้เบิกพัสดุ WD${YY}-002[\\s\\S]*สมหญิง[\\s\\S]*×2`));
  checkFlex(pushes[0].body.messages[0]);
  assert.equal(pushes[0].opt.headers.Authorization, 'Bearer tok');
  // โหมดสรุปทุกชั่วโมง: เก็บไว้ก่อน แล้วส่งรวมข้อความเดียว
  props.set('LINE_NOTIFY_REQUESTS', 'hourly');
  const m = fetched.length;
  post({ action: 'createRequest', payload: { borrower_name: 'ข', department: 'ICU', items: [{ item_id: 4, qty: 1 }] } });
  assert.equal(fetched.length, m);
  ctx.lineHourly();
  assert.match(fetched.at(-1).body.messages[0].altText, new RegExp(`มีผู้เบิกพัสดุ 1 ใบ[\\s\\S]*WD${YY}-003`));
  checkFlex(fetched.at(-1).body.messages[0]);
  ctx.lineHourly();
  assert.equal(fetched.length, m + 2, 'ไม่มีใบใหม่ ไม่ส่งซ้ำ');
  // ยกเลิกแจ้งเตือน · ตั้งเวลาสรุปทุกเช้า
  hook('ยกเลิกแจ้งเตือน', { type: 'user', userId: 'U9' });
  assert.deepEqual(JSON.parse(props.get('LINE_TARGETS')).map((t) => t.id), ['G1']);
  ctx.setupLine();
  assert.ok(triggers.some((t) => t.getHandlerFunction() === 'lineDailySummary'));
  // สถานะส่งให้หน้าเว็บของเจ้าหน้าที่ (ไม่มี token)
  const st = post({ action: 'load', pin: '9876' }).line;
  assert.deepEqual([st.configured, st.targets, st.mode, st.daily_on], [true, 1, 'hourly', true]);
  assert.ok(!JSON.stringify(st).includes('tok'));
});

test('core: LINE daily summary lists expiring lots and low stock, and is empty when nothing to report', () => {
  const db = Core.seed(new Date('2026-10-01T08:00:00'), FIXTURE);
  assert.equal(Core.lineDailyText(db, '2026-11-07', 8), '');
  const at = { ...admin, now: new Date('2026-11-01T09:00:00') };
  Core.run(db, 'stock', { item_id: 1, type: 'receive', qty: 10, expiry_date: '2026-11-20' }, at);
  Core.run(db, 'stock', { item_id: 2, type: 'receive', qty: 10, expiry_date: '2027-03-01' }, at);
  Core.run(db, 'createRequest', { ...person, items: [{ item_id: 3, qty: 3 }] }, { now: new Date('2026-11-05T09:00:00') });
  const t = Core.lineDailyText(db, '2026-11-07', 8);
  assert.match(t, /ภายใน 30 วัน: 1 ล็อต\n• กระดาษ A4 ~10 รีม · 20\/11\/2569 \(อีก 13 วัน\)/);
  assert.match(t, /ภายใน 8 เดือน\): 1 ล็อต\n• ถุงมือ M ~10 กล่อง · 1\/3\/2570/);
  assert.match(t, /ใกล้หมดสต็อก: 1 รายการ\n• ผ้าก๊อซ เหลือ 0 ห่อ \(ขั้นต่ำ 1\)/);
});

test('core: LINE chat commands — menu, search stock, expiring, low stock, today, not received; other text = no reply', () => {
  const db = Core.seed(new Date('2026-10-01T08:00:00'), FIXTURE);
  const q = (t) => Core.lineQueryText(db, t, '2026-11-07', 8);
  assert.equal(q('สวัสดีครับ'), '');
  assert.match(q('เมนู'), /เช็ค <ชื่อหรือรหัส>/);
  assert.equal(q('help'), q('เมนู'));
  assert.match(q('สรุป'), /ไม่มีของใกล้หมดอายุ/);
  assert.match(q('ใกล้หมดอายุ'), /ไม่มีล็อต/);
  assert.match(q('ยังไม่รับ'), /ทุกใบเบิก/);
  assert.match(q('เบิกวันนี้'), /ยังไม่มีผู้เบิก/);
  const at = { ...admin, now: new Date('2026-11-01T09:00:00') };
  Core.run(db, 'stock', { item_id: 1, type: 'receive', qty: 10, expiry_date: '2026-11-20' }, at);
  const rid = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 3, qty: 3 }] }, { now: new Date('2026-11-07T09:15:00') });
  assert.match(q('ใกล้หมดอายุ'), /1 ล็อต\n⛔ กระดาษ A4 ~10 รีม · 20\/11\/2569 \(อีก 13 วัน\)/);
  assert.match(q('ใกล้หมด'), /ใกล้หมดสต็อก: 1 รายการ\n• ผ้าก๊อซ เหลือ 0 ห่อ/);
  assert.match(q('เบิกวันนี้'), /วันนี้ 7\/11\/2569 เบิกแล้ว 1 ใบ\n• WD69-001 สมชาย ใจดี[\s\S]*รับของ\/เซ็นแล้ว 0 ใบ/);
  assert.match(q('ยังไม่รับ'), /1 ใบ[\s\S]*WD69-001 สมชาย ใจดี \(งานธุรการ\) · 7\/11\/2569 09:15 น\./);
  Core.run(db, 'markReceived', { id: rid }, admin);
  assert.match(q('ยังไม่รับ'), /ทุกใบเบิก/);
  // ค้นหา: ชื่อบางส่วน รหัส หลายคำ · บอกยอด ขั้นต่ำ ล็อตใกล้หมดอายุ
  assert.match(q('เช็ค กระดาษ'), /1 รายการ\n\n• กระดาษ A4 \[OF-001\]\n {2}คงเหลือ [\d,]+ รีม[\s\S]*⏳ ล็อตใกล้หมดอายุ 20\/11\/2569 \(อีก 13 วัน\)/);
  assert.match(q('เช็ก  of-001'), /กระดาษ A4/);
  assert.match(q('ค้นหา ผ้า ก๊อซ'), /ผ้าก๊อซ[\s\S]*⛔ หมด 0 ห่อ/);
  assert.match(q('เช็ค ไม่มีของนี้'), /ไม่พบพัสดุ/);
  assert.match(q('เช็ค'), /พิมพ์ชื่อหรือรหัส/);
  assert.ok(Core.LINE_MENU.every((t) => t.length <= 20 && q(t)), 'ปุ่มลัดทุกปุ่มเป็นคำสั่งที่ตอบได้');
});

test('Apps Script: LINE search commands answer only linked chats, with quick-reply buttons', () => {
  const { ctx, props, fetched } = mockAppsScript();
  for (const f of ['core.js', 'apps-script/Code.gs', 'apps-script/Line.gs', 'seed-data.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs', f), 'utf8'), ctx);
  ctx.setup();
  props.set('LINE_TOKEN', 'tok');
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  const hook = (text, userId = 'U1') => {
    const n = fetched.length;
    post({ destination: 'U0', events: [{ type: 'message', replyToken: 'R', source: { type: 'user', userId }, message: { type: 'text', text } }] });
    return fetched.length > n ? fetched.at(-1).body.messages[0] : null;
  };
  assert.match(hook('เมนู').altText, /ยังไม่ได้เชื่อมต่อ/);
  assert.equal(hook('เช็ค ถุงมือ'), null, 'ยังไม่เชื่อมต่อ: ไม่เปิดเผยข้อมูล');
  assert.match(hook('เชื่อมต่อ 1234').altText, /เชื่อมต่อแล้ว[\s\S]*พิมพ์ "เมนู"/);
  const r = hook('เช็ค ถุงมือ');
  assert.equal(fetched.at(-1).url.endsWith('reply'), true);
  assert.match(r.altText, /ผลค้นหา "ถุงมือ"/);
  checkFlex(r);
  assert.deepEqual(r.quickReply.items.map((i) => i.action.text), ['เมนู', 'สรุป', 'ใกล้หมดอายุ', 'ใกล้หมด', 'เบิกวันนี้', 'ยังไม่รับ']);
  assert.match(hook('เมนู').altText, /คำสั่งที่พิมพ์ได้/);
  assert.equal(hook('ขอบคุณครับ'), null, 'คุยเล่นในกลุ่ม: ไม่ตอบ');
  const nf = hook('เช็ค ไม่มีของนี้');
  assert.match(nf.altText, /ไม่พบพัสดุ/, 'ตอบสั้น ๆ ก็เป็นการ์ด');
  checkFlex(nf);
  checkFlex(hook('สถานะ'));
  // ตั้ง LINE_STYLE = text: กลับไปใช้ข้อความล้วน
  props.set('LINE_STYLE', 'text');
  assert.match(hook('เช็ค ถุงมือ').text, /ผลค้นหา "ถุงมือ"/);
});

// ตรวจโครงสร้าง Flex Message ตามข้อกำหนดของ LINE (ค่าที่ใช้ได้ ข้อความห้ามว่าง ขนาดไม่เกินกำหนด)
function checkFlex(msg) {
  assert.equal(msg.type, 'flex');
  assert.ok(msg.altText && msg.altText.length <= 400, 'altText 1–400 ตัวอักษร');
  const SIZE = ['xxs', 'xs', 'sm', 'md', 'lg', 'xl', 'xxl', '3xl', '4xl', '5xl'];
  const SPACE = ['none', 'xs', 'sm', 'md', 'lg', 'xl', 'xxl'];
  const color = (c) => c === undefined || /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c);
  const walk = (n) => {
    assert.ok(color(n.color) && color(n.backgroundColor), 'สี ' + n.color + ' ' + n.backgroundColor);
    if (n.margin !== undefined) assert.ok(SPACE.includes(n.margin), 'margin ' + n.margin);
    if (n.type === 'box') {
      assert.ok(['vertical', 'horizontal', 'baseline'].includes(n.layout));
      if (n.spacing !== undefined) assert.ok(SPACE.includes(n.spacing), 'spacing ' + n.spacing);
      assert.ok(Array.isArray(n.contents));
      n.contents.forEach(walk);
    } else if (n.type === 'text') {
      assert.ok(typeof n.text === 'string' && n.text.length > 0, 'ข้อความห้ามว่าง');
      if (n.size !== undefined) assert.ok(SIZE.includes(n.size), 'size ' + n.size);
      if (n.align !== undefined) assert.ok(['start', 'end', 'center'].includes(n.align));
    } else if (n.type === 'button') {
      assert.ok(n.action.label.length <= 20 && n.action.text);
    } else assert.equal(n.type, 'separator');
  };
  const bubble = (b) => {
    assert.equal(b.type, 'bubble');
    assert.ok(JSON.stringify(b).length < 30000, 'bubble ไม่เกิน 30KB');
    ['header', 'body', 'footer'].forEach((k) => b[k] && walk(b[k]));
  };
  const c = msg.contents;
  if (c.type === 'carousel') {
    assert.ok(c.contents.length >= 1 && c.contents.length <= 12, 'carousel 1–12 การ์ด');
    assert.ok(JSON.stringify(c).length < 50000, 'carousel ไม่เกิน 50KB');
    c.contents.forEach(bubble);
  } else bubble(c);
}

test('core: LINE Flex cards — search, alerts, today, pending, new request; text fallback kept as altText', () => {
  const db = Core.seed(new Date('2026-10-01T08:00:00'), FIXTURE);
  const q = (t) => Core.lineQuery(db, t, '2026-11-07', 8);
  assert.equal(q('สวัสดี'), null);
  assert.match(q('สรุป').flex.altText, /ไม่มีของใกล้หมดอายุ/, 'ไม่มีอะไรต้องแจ้ง = การ์ดข้อความสั้น');
  checkFlex(q('สรุป').flex);
  assert.equal(Core.lineDailyFlex(db, '2026-11-07', 8), null);
  const at = { ...admin, now: new Date('2026-11-01T09:00:00') };
  Core.run(db, 'stock', { item_id: 1, type: 'receive', qty: 10, expiry_date: '2026-11-20' }, at);
  Core.run(db, 'stock', { item_id: 2, type: 'receive', qty: 10, expiry_date: '2027-03-01' }, at);
  const rid = Core.run(db, 'createRequest', { ...person, note: 'ด่วน', items: [{ item_id: 3, qty: 3 }, { item_id: 1, qty: 2 }] }, { now: new Date('2026-11-07T09:15:00') });
  const all = JSON.stringify;
  for (const t of ['เมนู', 'สรุป', 'ใกล้หมดอายุ', 'ใกล้หมด', 'เบิกวันนี้', 'ยังไม่รับ', 'เช็ค กระดาษ', 'เช็ค ผ้า']) {
    const r = q(t);
    assert.equal(r.text, Core.lineQueryText(db, t, '2026-11-07', 8));
    assert.ok(r.flex, t);
    assert.equal(r.flex.altText, r.text.slice(0, 400));
    checkFlex(r.flex);
  }
  assert.match(all(q('ใกล้หมดอายุ').flex), /กระดาษ A4[\s\S]*อีก 13 วัน[\s\S]*ถุงมือ M/);
  assert.match(all(q('ใกล้หมด').flex), /ผ้าก๊อซ[\s\S]*เหลือ 0 ห่อ/);
  assert.match(all(q('เบิกวันนี้').flex), /WD69-001 สมชาย ใจดี/);
  assert.match(all(q('เมนู').flex), /"text":"ใกล้หมดอายุ"/);
  const one = q('เช็ค ผ้า').flex.contents;
  assert.equal(one.type, 'bubble', 'พบรายการเดียว = การ์ดเดียว');
  assert.match(all(one), /⛔ หมด/);
  const many = q('เช็ค ทั่วไป').flex.contents;
  assert.deepEqual([many.type, many.contents.length], ['carousel', 3], 'หลายรายการ = เลื่อนดูได้');
  checkFlex(q('เช็ค ไม่มีของนี้').flex);
  checkFlex(q('เช็ค').flex);
  const nr = Core.lineRequestFlex(db, rid);
  checkFlex(nr);
  assert.match(all(nr), /WD69-001[\s\S]*สมชาย ใจดี[\s\S]*×3[\s\S]*ด่วน/);
  assert.match(nr.altText, /มีผู้เบิกพัสดุ WD69-001/);
  checkFlex(Core.lineDigestFlex(db, [rid]));
  checkFlex(Core.lineDailyFlex(db, '2026-11-07', 8));
  // ข้อมูลยาวมาก: ยังไม่เกินขนาดที่ LINE รับ
  for (let i = 0; i < 40; i++) Core.run(db, 'createRequest', { ...person, items: [{ item_id: 2, qty: 1 }] }, { now: new Date('2026-11-07T10:00:00') });
  checkFlex(q('เบิกวันนี้').flex);
  checkFlex(q('ยังไม่รับ').flex);
});

test('Apps Script: LINE Flex falls back to plain text when rejected; rich menu setup replaces the old menu', () => {
  const { ctx, props, fetched, line, logs } = mockAppsScript();
  for (const f of ['core.js', 'apps-script/Code.gs', 'apps-script/Line.gs', 'seed-data.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs', f), 'utf8'), ctx);
  ctx.setup();
  props.set('LINE_TOKEN', 'tok');
  props.set('LINE_TARGETS', JSON.stringify([{ id: 'G1', name: 'กลุ่ม' }]));
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  line.fail = (url, body) => body && body.messages && body.messages[0].type === 'flex';
  const n = fetched.length;
  post({ action: 'createRequest', payload: { borrower_name: 'สมหญิง', department: 'ICU', items: [{ item_id: 3, qty: 2 }] } });
  assert.deepEqual(fetched.slice(n).map((f) => f.body.messages[0].type), ['flex', 'text'], 'การ์ดไม่ผ่าน → ส่งข้อความล้วนแทน');
  assert.match(fetched.at(-1).body.messages[0].text, /มีผู้เบิกพัสดุ/);
  assert.ok(logs.some((l) => /ส่งแบบการ์ดไม่สำเร็จ/.test(l)));
  line.fail = null;
  // rich menu: ยังไม่มีรูป = แจ้งให้วาง AllInOne.gs ทั้งไฟล์
  assert.throws(() => ctx.setupRichMenu(), /AllInOne\.gs/);
  vm.runInContext("var LINE_RICHMENU_JPG = ['/9j/', '4AAQ'];", ctx);
  const m = fetched.length;
  ctx.setupRichMenu();
  const calls = fetched.slice(m).map((f) => f.opt.method + ' ' + f.url.replace(/^https:\/\/api(-data)?\.line\.me\/v2\/bot\//, ''));
  assert.deepEqual(calls, ['get richmenu/list', 'delete richmenu/OLD', 'post richmenu', 'post richmenu/RM1/content', 'post user/all/richmenu/RM1']);
  const menu = fetched[m + 2].body;
  assert.deepEqual([menu.size, menu.areas.length, menu.chatBarText], [{ width: 2500, height: 1686 }, 6, 'เมนูพัสดุ']);
  assert.ok(menu.areas.every((a) => Core.lineQueryText(Core.seed(new Date(), FIXTURE), a.action.text, '2026-11-07', 8)), 'ทุกปุ่มเป็นคำสั่งที่ตอบได้');
  assert.equal(menu.areas.reduce((s, a) => s + a.bounds.width * a.bounds.height, 0), 2500 * 1686, 'ปุ่มเต็มพื้นที่รูป');
  assert.equal(fetched[m + 3].opt.contentType, 'image/jpeg');
  assert.deepEqual(fetched[m + 3].body, [...Buffer.from('/9j/4AAQ', 'base64')]);
  assert.ok(logs.at(-1).includes('ใส่เมนูพัสดุแล้ว'));
  ctx.removeRichMenu();
  assert.ok(logs.at(-1).includes('ลบเมนูพัสดุแล้ว 1'));
});

test('build: AllInOne.gs embeds the rich menu image (JPEG within LINE limit 1 MB)', () => {
  const jpg = fs.readFileSync(path.join(__dirname, '../docs/apps-script/richmenu.jpg'));
  assert.ok(jpg.length < 1024 * 1024);
  assert.deepEqual([...jpg.subarray(0, 3)], [0xff, 0xd8, 0xff]);
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/AllInOne.gs'), 'utf8').split('// ==================== RichMenuImage')[1].replace(/^[^\n]*\n/, ''), ctx);
  assert.ok(Buffer.from(vm.runInContext('LINE_RICHMENU_JPG.join("")', ctx), 'base64').equals(jpg));
});

test('core: staff tick "received/signed" on a request, shown in the sheet, cleared on untick', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const a = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, user);
  const b = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 2, qty: 1 }] }, user);
  assert.equal(db.requests[0].received_at, '');
  assert.throws(() => Core.run(db, 'markReceived', { id: a }, user), /PIN/);
  Core.run(db, 'markReceived', { id: a }, { ...admin, now: new Date('2026-11-12T10:20:30') });
  assert.equal(db.requests.find((r) => r.id === a).received_at, '2026-11-12 10:20:30');
  // ติ๊กซ้ำไม่เปลี่ยนเวลาเดิม · ติ๊กหลายใบพร้อมกันได้
  assert.equal(Core.run(db, 'markReceived', { ids: [a, b] }, { ...admin, now: new Date('2026-11-12T11:00:00') }), 2);
  assert.deepEqual(db.requests.map((r) => r.received_at), ['2026-11-12 10:20:30', '2026-11-12 11:00:00']);
  const sheet = Core.sheetData(db).requests;
  const col = sheet.header.indexOf('รับของ/เซ็นแล้ว');
  assert.ok(col > 0 && sheet.header.includes('received_at'));
  assert.equal(sheet.rows.find((r) => r[0] === `WD${YY}-001`)[col], '✓ 12/11/2569 10:20:30');
  Core.run(db, 'markReceived', { id: a, received: false }, admin);
  assert.equal(db.requests.find((r) => r.id === a).received_at, '');
  assert.throws(() => Core.run(db, 'markReceived', { id: 999 }, admin), /ไม่พบใบเบิก/);
  // ชีตเดิมที่ยังไม่มีคอลัมน์นี้อ่านได้ (ว่าง = ยังไม่รับ)
  const back = Core.normalize(JSON.parse(JSON.stringify({ ...db, requests: db.requests.map(({ received_at, ...r }) => r) })));
  assert.equal(back.requests[0].received_at, '');
});

test('core: separate Thai first/last name and department head', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const w = { department: 'งานธุรการ', items: [{ item_id: paper.id, qty: 1 }] };
  const id = Core.run(db, 'createRequest', { ...w, first_name: ' สมชาย ', last_name: 'ใจดี', head_name: 'นางสาวสมหญิง รักดี' }, user);
  const r = db.requests.find((x) => x.id === id);
  assert.equal(r.borrower_name, 'สมชาย ใจดี');
  assert.equal(r.head_name, 'นางสาวสมหญิง รักดี');
  assert.throws(() => Core.run(db, 'createRequest', { ...w, first_name: 'Somchai', last_name: 'ใจดี', head_name: 'สมหญิง รักดี' }, user), /ชื่อผู้เบิก ต้องเป็นภาษาไทย/);
  assert.throws(() => Core.run(db, 'createRequest', { ...w, first_name: 'สมชาย', last_name: '', head_name: 'สมหญิง รักดี' }, user), /นามสกุลผู้เบิก/);
  // แผนกยังไม่ตั้งหัวหน้า: ไม่บังคับ (ว่าง)
  const none = Core.run(db, 'createRequest', { ...w, first_name: 'สมชาย', last_name: 'ใจดี' }, user);
  assert.equal(db.requests.find((x) => x.id === none).head_name, '');
  // เจ้าหน้าที่ตั้งชื่อหัวหน้าแผนก → ใบเบิกใหม่ของแผนกนั้นได้ชื่อหัวหน้าอัตโนมัติ (ไม่ใช้ชื่อที่ผู้เบิกส่งมา)
  assert.throws(() => Core.run(db, 'saveDepartment', { name: 'งานธุรการ', head_name: 'นายสมศักดิ์' }, user), /PIN|สิทธิ์|เจ้าหน้าที่/);
  assert.throws(() => Core.run(db, 'saveDepartment', { name: 'งานธุรการ', head_name: 'Mr. Head' }, admin), /ภาษาไทย/);
  assert.throws(() => Core.run(db, 'saveDepartment', { name: 'ไม่มีแผนกนี้', head_name: 'นายสมศักดิ์' }, admin), /ไม่พบแผนก/);
  Core.run(db, 'saveDepartment', { name: 'งานธุรการ', full_name: 'งานธุรการทั่วไป', head_name: ' นายสมศักดิ์  ดีมาก ' }, admin);
  const dept = db.departments.find((d) => d.name === 'งานธุรการ');
  assert.deepEqual([dept.full_name, dept.head_name], ['งานธุรการทั่วไป', 'นายสมศักดิ์ ดีมาก']);
  const auto = Core.run(db, 'createRequest', { ...w, first_name: 'สมชาย', last_name: 'ใจดี', head_name: 'คนอื่น ใส่เอง' }, user);
  assert.equal(db.requests.find((x) => x.id === auto).head_name, 'นายสมศักดิ์ ดีมาก');
  // เปลี่ยนหัวหน้าภายหลัง: ใบเดิมคงชื่อเดิม · ล้างชื่อได้
  Core.run(db, 'saveDepartment', { name: 'งานธุรการ', head_name: 'นางใหม่ ใจดี' }, admin);
  assert.equal(db.requests.find((x) => x.id === auto).head_name, 'นายสมศักดิ์ ดีมาก');
  Core.run(db, 'saveDepartment', { name: 'งานธุรการ', head_name: '' }, admin);
  assert.equal(dept.head_name, '');
  Core.run(db, 'addMaster', { table: 'departments', name: 'OPD', full_name: 'ผู้ป่วยนอก', head_name: 'นพ.ใจดี มีสุข' }, admin);
  assert.equal(db.departments.find((d) => d.name === 'OPD').head_name, 'นพ.ใจดี มีสุข');
  assert.ok(Core.sheetData(db).departments.header.includes('head_name'));
  // เว็บเวอร์ชันก่อน (ชื่อช่องเดียว ไม่มีหัวหน้า) ยังเบิกได้
  const old = Core.run(db, 'createRequest', { ...person, items: w.items }, user);
  assert.equal(db.requests.find((x) => x.id === old).head_name, '');
  // แก้ใบเบิก: แก้ชื่อหัวหน้าได้ · ไม่ส่งมา = คงเดิม
  Core.run(db, 'editRequest', { id, first_name: 'สมชาย', last_name: 'ใจงาม', head_name: 'นายสมศักดิ์ ดีมาก', department: 'งานธุรการ', items: w.items }, admin);
  assert.deepEqual([r.borrower_name, r.head_name], ['สมชาย ใจงาม', 'นายสมศักดิ์ ดีมาก']);
  Core.run(db, 'editRequest', { id, borrower_name: 'สมชาย ใจงาม', department: 'งานธุรการ', items: w.items }, admin);
  assert.equal(r.head_name, 'นายสมศักดิ์ ดีมาก');
  // ชีตมีคอลัมน์หัวหน้าแผนก อ่านกลับเข้าระบบได้
  const sheet = Core.sheetData(db).requests;
  assert.equal(sheet.header[3], 'หัวหน้าแผนก');
  assert.equal(Core.fieldOf('requests', 'หัวหน้าแผนก'), 'head_name');
  assert.match(Core.lineRequestText(db, id), /หัวหน้าแผนก: นายสมศักดิ์ ดีมาก/);
});

test('core: merge requests, then new requests reuse the freed numbers first', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const gloves = db.items.find((i) => i.code === 'MD-005');
  const now = { isAdmin: false, now: new Date('2026-11-01T09:00:00') };
  const mk = (items, extra = {}) => Core.run(db, 'createRequest', { ...person, items, ...extra }, now);
  const a = mk([{ item_id: paper.id, qty: 2 }], { note: 'ก' });
  const b = mk([{ item_id: paper.id, qty: 3 }, { item_id: gloves.id, qty: 1 }], { note: 'ข' });
  const c = mk([{ item_id: gloves.id, qty: 1 }]);
  const d = mk([{ item_id: paper.id, qty: 1 }]);
  const icu = Core.run(db, 'createRequest', { ...person, department: 'ICU', items: [{ item_id: paper.id, qty: 1 }] }, now);
  const no = (id) => db.requests.find((x) => x.id === id).request_no;
  assert.deepEqual([a, b, c, d, icu].map(no), ['WD69-001', 'WD69-002', 'WD69-003', 'WD69-004', 'WD69-005']);
  const stock = [paper.available_qty, gloves.available_qty];
  assert.throws(() => Core.run(db, 'mergeRequests', { id: a, ids: [b] }, user), /PIN|สิทธิ์|เจ้าหน้าที่/);
  assert.throws(() => Core.run(db, 'mergeRequests', { id: a, ids: [icu] }, admin), /แผนกเดียวกัน/);
  assert.throws(() => Core.run(db, 'mergeRequests', { id: a, ids: [] }, admin), /อย่างน้อย 1/);

  Core.run(db, 'mergeRequests', { id: a, ids: [b, d] }, { ...admin, now: new Date('2026-11-02T10:00:00') });
  const r = db.requests.find((x) => x.id === a);
  assert.equal(r.request_no, 'WD69-001');
  assert.equal(r.merged_from, 'WD69-002, WD69-004');
  assert.equal(r.note, 'ก / ข');
  assert.equal(r.edited_at, '2026-11-02 10:00:00');
  // พัสดุซ้ำ (กระดาษอยู่ทั้ง 3 ใบ): ใช้จำนวนจากใบหลักใบเดียว จำนวนในใบอื่นคืนเข้าสต็อก
  assert.deepEqual(Core.lines(db, a).map((l) => [l.item_id, l.qty]).sort(), [[paper.id, 2], [gloves.id, 1]].sort());
  assert.equal(db.requests.length, 3);
  assert.ok(!db.request_items.some((l) => l.request_id === b || l.request_id === d));
  assert.deepEqual([paper.available_qty, gloves.available_qty], [stock[0] + 4, stock[1]]);
  const back = db.movements.filter((m) => m.type === 'cancel' && m.item_id === paper.id);
  assert.deepEqual(back.map((m) => [m.qty, m.request_no]), [[3, 'WD69-001'], [1, 'WD69-001']]);
  assert.match(back[0].note, /พัสดุซ้ำ ใช้จำนวนจากใบ WD69-001 คืนจำนวนจากใบ WD69-002/);
  assert.ok(!db.movements.some((m) => m.request_no === 'WD69-002' || m.request_no === 'WD69-004'));
  assert.ok(db.movements.some((m) => m.request_no === 'WD69-001' && /เดิม WD69-002/.test(m.note)));

  // ใบใหม่: ใช้เลขที่ว่างจากการรวมก่อน (น้อยสุดก่อน) หมดแล้วจึงรันต่อจากเลขสูงสุด
  assert.deepEqual([mk([{ item_id: paper.id, qty: 1 }]), mk([{ item_id: paper.id, qty: 1 }]), mk([{ item_id: paper.id, qty: 1 }])].map(no),
    ['WD69-002', 'WD69-004', 'WD69-006']);
  // ใบที่ได้เลขซ้ำแล้วถูกรวมอีก เลขนั้นว่างอีกครั้ง · เลขเดิมของใบที่ถูกรวมสะสมต่อในใบหลัก
  const re2 = db.requests.find((x) => x.request_no === 'WD69-002').id;
  Core.run(db, 'mergeRequests', { id: c, ids: [re2, a] }, admin);
  const cc = db.requests.find((x) => x.id === c);
  assert.equal(cc.merged_from, 'WD69-001, WD69-002, WD69-004');
  assert.equal(no(mk([{ item_id: paper.id, qty: 1 }])), 'WD69-001');
  assert.equal(no(mk([{ item_id: paper.id, qty: 1 }])), 'WD69-002');
  assert.equal(no(mk([{ item_id: paper.id, qty: 1 }])), 'WD69-007'); // WD69-004 ยังใช้อยู่ (ใบใหม่ที่ได้เลขนี้)
  // ใบที่ถูกลบ: เลขไม่ถูกนำกลับมาใช้
  Core.run(db, 'deleteRequest', { id: db.requests.find((x) => x.request_no === 'WD69-007').id, restock: true }, admin);
  assert.equal(no(mk([{ item_id: paper.id, qty: 1 }])), 'WD69-008');
});

test('core: merge with a duplicate item keeps the quantity of the chosen slip', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const gauze = db.items.find((i) => i.code === 'MD-006');
  Core.run(db, 'saveItem', { ...paper, price: 100 }, admin);
  const a = Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 1 }, { item_id: gauze.id, qty: 1 }] }, user);
  Core.run(db, 'saveItem', { ...paper, price: 130 }, admin);
  const b = Core.run(db, 'createRequest', { ...person, items: [{ item_id: paper.id, qty: 2 }] }, user);
  const stock = paper.available_qty;
  Core.run(db, 'markReceived', { id: a }, admin);
  // เลือกใช้จำนวนกระดาษจากใบ a (ไม่ใช่ใบหลัก b) → ใบหลักได้ 1 รีม ราคาของใบ a · 2 รีมของใบ b คืนเข้าสต็อก
  Core.run(db, 'mergeRequests', { id: b, ids: [a], keep: { [paper.id]: a } }, admin);
  const r = db.requests.find((x) => x.id === b);
  assert.deepEqual(Core.lines(db, b).map((l) => [l.item_id, l.qty, l.price]), [[paper.id, 1, 100], [gauze.id, 1, 0]]);
  assert.equal(Core.requestValue(db, b), 100);
  assert.equal(paper.available_qty, stock + 2);
  assert.equal(r.received_at, ''); // ใบหลักยังไม่รับของ = ยังไม่รับ
  assert.equal(db.requests.length, 1);
  assert.match(r.merged_from, /^WD\d\d-001$/);
});

test('core: department head position is set by staff and saved on each slip', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const w = { first_name: 'สมชาย', last_name: 'ใจดี', department: 'ICU', items: [{ item_id: paper.id, qty: 1 }] };
  Core.run(db, 'saveDepartment', { name: 'ICU', head_name: 'นางสาวสมหญิง รักดี', head_position: ' พยาบาลวิชาชีพ  ชำนาญการพิเศษ ' }, admin);
  assert.equal(db.departments.find((d) => d.name === 'ICU').head_position, 'พยาบาลวิชาชีพ ชำนาญการพิเศษ');
  // ใช้กับทุกแผนกที่ยังไม่ได้ตั้ง (แผนกที่ตั้งแล้วไม่เปลี่ยน)
  Core.run(db, 'saveDepartment', { name: 'ICU', head_position: 'พยาบาลวิชาชีพชำนาญการพิเศษ', position_all: true }, admin);
  assert.deepEqual(db.departments.map((d) => d.head_position), ['พยาบาลวิชาชีพชำนาญการพิเศษ', 'พยาบาลวิชาชีพชำนาญการพิเศษ']);
  Core.run(db, 'saveDepartment', { name: 'งานธุรการ', head_position: 'เจ้าพนักงานธุรการชำนาญงาน' }, admin);
  Core.run(db, 'saveDepartment', { name: 'ICU', head_position: 'พยาบาลวิชาชีพชำนาญการ', position_all: true }, admin);
  assert.equal(db.departments.find((d) => d.name === 'งานธุรการ').head_position, 'เจ้าพนักงานธุรการชำนาญงาน');
  const id = Core.run(db, 'createRequest', w, user);
  const r = db.requests.find((x) => x.id === id);
  assert.deepEqual([r.head_name, r.head_position], ['นางสาวสมหญิง รักดี', 'พยาบาลวิชาชีพชำนาญการ']);
  // เปลี่ยนตำแหน่งภายหลัง: ใบเดิมคงเดิม · แก้ในใบได้
  Core.run(db, 'saveDepartment', { name: 'ICU', head_position: 'พยาบาลวิชาชีพเชี่ยวชาญ' }, admin);
  assert.equal(r.head_position, 'พยาบาลวิชาชีพชำนาญการ');
  Core.run(db, 'editRequest', { id, borrower_name: 'สมชาย ใจดี', department: 'ICU', head_position: 'พยาบาลวิชาชีพเชี่ยวชาญ', items: w.items }, admin);
  assert.equal(r.head_position, 'พยาบาลวิชาชีพเชี่ยวชาญ');
  // แผนกที่ยังไม่มีชื่อหัวหน้า: ไม่มีตำแหน่ง
  const other = Core.run(db, 'createRequest', { ...w, department: 'งานธุรการ' }, user);
  assert.equal(db.requests.find((x) => x.id === other).head_position, '');
  assert.ok(Core.sheetData(db).departments.header.includes('head_position'));
});

test('core: staff accounts — admin uses the master PIN, others log in with username + PIN (only a hash is stored)', () => {
  const acc = [];
  assert.equal(Core.staffLogin(acc, 'admin', '1234', '1234').master, true);
  assert.equal(Core.staffLogin(acc, 'ADMIN ', '1234', '1234').name, 'ผู้ดูแลระบบ');
  assert.equal(Core.staffLogin(acc, 'admin', '9999', '1234'), null);
  assert.equal(Core.staffLogin(acc, '', '1234', '1234'), null);
  const boss = Core.staffLogin(acc, 'admin', '1234', '1234');
  Core.staffRun(acc, 'saveStaff', { username: 'somchai', name: 'สมชาย ใจดี', pin: '4321', is_new: true }, boss, { salt: 's1' });
  assert.equal(acc[0].hash.length, 64);
  assert.ok(!JSON.stringify(acc).includes('4321'), 'ไม่เก็บรหัสจริง');
  const som = Core.staffLogin(acc, 'Somchai', '4321', '1234');
  assert.deepEqual(som, { username: 'somchai', name: 'สมชาย ใจดี', master: false });
  assert.equal(Core.staffLogin(acc, 'somchai', '1234', '1234'), null, 'รหัส admin ใช้กับบัญชีอื่นไม่ได้');
  assert.throws(() => Core.staffRun(acc, 'saveStaff', { username: 'somchai', name: 'x', pin: '1111', is_new: true }, boss), /มีชื่อผู้ใช้/);
  assert.throws(() => Core.staffRun(acc, 'saveStaff', { username: 'nid', name: 'นิด', pin: '1111', is_new: true }, som), /ผู้ดูแลระบบ/);
  assert.throws(() => Core.staffRun(acc, 'saveStaff', { username: 'ab', name: 'x', pin: '1111' }, boss), /ชื่อผู้ใช้/);
  assert.throws(() => Core.staffRun(acc, 'saveStaff', { username: 'nid', name: 'นิด', pin: '12a4' }, boss), /ตัวเลข/);
  // เปลี่ยนรหัสของตัวเองได้
  Core.staffRun(acc, 'saveStaff', { username: 'somchai', name: 'สมชาย', pin: '5555' }, som, { salt: 's2' });
  assert.equal(Core.staffLogin(acc, 'somchai', '4321', '1234'), null);
  assert.equal(Core.staffLogin(acc, 'somchai', '5555', '1234').name, 'สมชาย');
  // ปิดใช้งาน / ลบ (admin เท่านั้น)
  Core.staffRun(acc, 'saveStaff', { username: 'somchai', name: 'สมชาย', active: false }, boss);
  assert.equal(Core.staffLogin(acc, 'somchai', '5555', '1234'), null);
  assert.throws(() => Core.staffRun(acc, 'removeStaff', { username: 'somchai' }, som), /ผู้ดูแลระบบ/);
  assert.throws(() => Core.staffRun(acc, 'removeStaff', { username: 'admin' }, boss), /ไม่ได้/);
  const list = Core.staffRun(acc, 'removeStaff', { username: 'somchai' }, boss);
  assert.deepEqual(list.map((a) => a.username), ['admin']);
  assert.ok(!('hash' in list[0]));
  assert.throws(() => Core.staffRun(acc, 'listStaff', {}, null), /PIN/);
});

test('core: who did it — receipts, adjustments, the received tick and edits record the staff name', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const som = { isAdmin: true, user: 'สมชาย' };
  Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 5 }, som);
  assert.equal(db.movements.at(-1).by, 'สมชาย');
  Core.run(db, 'receiveBatch', { supplier: 'บ.เอ', delivery_no: 'IV-9', items: [{ item_id: paper.id, qty: 2 }] }, { isAdmin: true, user: 'นิด' });
  assert.equal(db.movements.at(-1).by, 'นิด');
  const id = Core.run(db, 'createRequest', { borrower_name: 'ก', department: 'ICU', items: [{ item_id: paper.id, qty: 1 }] }, user);
  assert.equal(db.movements.at(-1).by, '', 'ผู้เบิกส่งเอง ไม่มีชื่อเจ้าหน้าที่');
  Core.run(db, 'markReceived', { id }, som);
  const r = Core.byId(db.requests, id);
  assert.equal(r.received_by, 'สมชาย');
  Core.run(db, 'markReceived', { id }, { isAdmin: true, user: 'นิด' });
  assert.equal(r.received_by, 'สมชาย', 'ติ๊กซ้ำไม่ทับคนเดิม');
  Core.run(db, 'markReceived', { id, received: false }, som);
  assert.deepEqual([r.received_at, r.received_by], ['', '']);
  Core.run(db, 'editRequest', { id, borrower_name: 'ก', department: 'ICU', items: [{ item_id: paper.id, qty: 2 }] }, som);
  assert.equal(r.edited_by, 'สมชาย');
  Core.run(db, 'markReceived', { id }, som);
  assert.match(Core.sheetData(db).requests.rows[0].join('|'), /✓ .* · สมชาย/);
  const sup = Core.supplierSummary(db, '').find((s) => s.name === 'บ.เอ');
  assert.deepEqual(sup.docs[0].by, ['นิด']);
});

test('core: backdated history — staff slips on an earlier date count in that month, and items added later to an old slip too', () => {
  const now = { isAdmin: true, now: new Date('2026-12-14T10:00:00'), user: 'สมชาย' };
  const db = Core.seed(new Date('2026-09-01T08:00:00'), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  // ผู้เบิกทั่วไปส่งวันที่มา = ไม่มีผล (วันนี้)
  const a = Core.run(db, 'createRequest', { borrower_name: 'ก', department: 'ICU', date: '2026-10-05', items: [{ item_id: paper.id, qty: 1 }] }, { now: now.now });
  assert.equal(Core.byId(db.requests, a).created_at.slice(0, 10), '2026-12-14');
  // เจ้าหน้าที่ลงย้อนหลัง
  const b = Core.run(db, 'createRequest', { borrower_name: 'ข', department: 'ICU', date: '2026-10-05', items: [{ item_id: paper.id, qty: 4 }] }, now);
  const rb = Core.byId(db.requests, b);
  assert.equal(rb.created_at, '2026-10-05 10:00:00');
  assert.equal(rb.recorded_by, 'สมชาย');
  assert.equal(db.movements.at(-1).created_at, '2026-10-05 10:00:00');
  assert.throws(() => Core.run(db, 'createRequest', { borrower_name: 'ค', department: 'ICU', date: '2026-12-20', items: [{ item_id: paper.id, qty: 1 }] }, now), /วันที่เบิกต้องไม่เกินวันนี้/);
  // ปีก่อน = เลขที่ตามปีของวันที่นั้น
  const c = Core.run(db, 'createRequest', { borrower_name: 'ค', department: 'ICU', date: '2025-12-30', items: [{ item_id: paper.id, qty: 1 }] }, now);
  assert.match(Core.byId(db.requests, c).request_no, /^WD68-/);
  assert.equal(Core.monthlySummary(db, '2026-10').totals.withdraw_qty, 4);
  // เพิ่มพัสดุที่เพิ่งเข้าระบบลงใบเดิม: ตัดสต็อกลงวันที่ของใบ
  const gauze = db.items.find((i) => i.code === 'MD-006');
  Core.run(db, 'editRequest', { id: b, borrower_name: 'ข', department: 'ICU', items: [{ item_id: paper.id, qty: 4 }, { item_id: gauze.id, qty: 2 }] }, now);
  assert.equal(db.movements.at(-1).created_at, '2026-10-05 10:00:00');
  assert.equal(Core.monthlySummary(db, '2026-10').totals.withdraw_qty, 6);
  // รับเข้าย้อนหลัง + ยอด ณ สิ้นเดือน ต.ค. สอดคล้องกัน
  Core.run(db, 'stock', { item_id: gauze.id, type: 'receive', qty: 10, date: '2026-10-01', delivery_no: 'IV-9' }, now);
  const oct = Core.stockSummary(db, '2026-10').items.find((r) => r.code === 'MD-006');
  assert.deepEqual([oct.received, oct.issued, oct.balance], [10, 2, 3 + 10 - 2]);
  assert.equal(Core.flowSummary(db, '2026-10').totals.in_qty, 10);
  // พัสดุใหม่: รับเข้าครั้งแรกย้อนหลังได้
  const id = Core.run(db, 'saveItem', { name: 'สำลี', unit: 'ห่อ', initial_qty: 7, date: '2026-11-02' }, now);
  assert.equal(db.movements.filter((m) => m.item_id === id)[0].created_at.slice(0, 10), '2026-11-02');
});

test('core: deleting a supplier — no history is removed, with history is hidden (or its history moved to another supplier)', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  ['บ.เอ', 'บ.บี', 'บริษัท เอ จำกัด'].forEach((name) => Core.run(db, 'addMaster', { table: 'suppliers', name }, admin));
  Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 3, supplier: 'บ.เอ' }, admin);
  assert.throws(() => Core.run(db, 'deleteSupplier', { name: 'บ.บี' }, user), /PIN/);
  assert.deepEqual(Core.run(db, 'deleteSupplier', { name: 'บ.บี' }, admin), { deleted: true });
  assert.ok(!db.suppliers.some((s) => s.name === 'บ.บี'));
  assert.deepEqual(Core.run(db, 'deleteSupplier', { name: 'บ.เอ' }, admin), { hidden: true, receipts: 1 });
  let s = Core.supplierSummary(db, '').find((x) => x.name === 'บ.เอ');
  assert.equal(s.active, false);
  assert.equal(s.receipts, 1, 'ประวัติยังอยู่');
  // รับเข้าจากบริษัทที่ซ่อนอีก = แสดงกลับมา
  Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 1, supplier: 'บ.เอ' }, admin);
  assert.equal(Core.supplierSummary(db, '').find((x) => x.name === 'บ.เอ').active, true);
  // ชื่อซ้ำ/พิมพ์ผิด: ย้ายประวัติไปชื่อที่ถูกแล้วลบชื่อนี้
  assert.throws(() => Core.run(db, 'deleteSupplier', { name: 'บ.เอ', move_to: 'ไม่มี' }, admin), /ไม่พบบริษัท/);
  assert.deepEqual(Core.run(db, 'deleteSupplier', { name: 'บ.เอ', move_to: 'บริษัท เอ จำกัด' }, admin), { moved: 2, to: 'บริษัท เอ จำกัด' });
  assert.ok(!db.suppliers.some((x) => x.name === 'บ.เอ'));
  s = Core.supplierSummary(db, '').find((x) => x.name === 'บริษัท เอ จำกัด');
  assert.equal(s.receipts, 2);
  assert.ok(!Core.supplierSummary(db, '').some((x) => x.name === 'บ.เอ'));
  assert.throws(() => Core.run(db, 'deleteSupplier', { name: 'บ.เอ' }, admin), /ไม่พบบริษัท/);
  // ซ่อนแล้วเพิ่มชื่อเดิมอีก = แสดงกลับ
  Core.run(db, 'deleteSupplier', { name: 'บริษัท เอ จำกัด' }, admin);
  Core.run(db, 'addMaster', { table: 'suppliers', name: 'บริษัท เอ จำกัด' }, admin);
  assert.equal(db.suppliers.find((x) => x.name === 'บริษัท เอ จำกัด').active, 1);
});

test('core: similar item names and receipts that look like duplicates', () => {
  const db = Core.seed(new Date('2026-12-01T09:00:00'), {
    departments: [['ICU', '']], categories: [],
    items: [['A-1', 'ถุงมือยาง ไม่มีแป้ง (100ชิ้น/กล่อง)', '', 'กล่อง', 1, 0, ''], ['A-2', 'เข็มฉีดยา 18G', '', 'ชิ้น', 1, 0, ''],
      ['A-3', 'กระดาษ A4', '', 'รีม', 1, 0, ''], ['A-4', 'ปากกาลูกลื่น สีน้ำเงิน', '', 'ด้าม', 1, 0, '']],
  });
  const names = (q, ex) => Core.similarItems(db, q, ex).map((x) => x.code);
  assert.deepEqual(names('กระดาษ a4'), ['A-3'], 'ตัวพิมพ์/ช่องว่างต่างกัน = ชื่อเดียวกัน');
  assert.deepEqual(names('ถุงมือยางไม่มีแป้ง'), ['A-1'], 'ชื่อสั้นที่อยู่ในชื่อเดิม');
  assert.deepEqual(names('ปากกาลูกลื่นสีน้ำเงิน'), ['A-4']);
  assert.deepEqual(names('เข็มฉีดยา 21G'), [], 'เบอร์ต่างกันไม่เตือน');
  assert.deepEqual(names('สำลีก้อน'), []);
  assert.deepEqual(names('กระดาษ A4', 3), [], 'ไม่เทียบกับตัวเอง (แก้ไขพัสดุ)');
  const paper = db.items.find((i) => i.code === 'A-3');
  const at = (d) => ({ isAdmin: true, now: new Date(d + 'T10:00:00') });
  Core.run(db, 'stock', { item_id: paper.id, type: 'receive', qty: 50, delivery_no: 'IV-7' }, at('2026-12-10'));
  const near = (p) => Core.nearReceipts(db, { item_id: paper.id, ...p }).length;
  assert.equal(near({ qty: 50, date: '2026-12-12' }), 1, 'จำนวนเท่ากัน ห่าง 2 วัน');
  assert.equal(near({ qty: 50, date: '2026-12-14' }), 0, 'ห่างเกิน 3 วัน');
  assert.equal(near({ qty: 40, date: '2026-12-10' }), 0, 'จำนวนต่างกัน');
  assert.equal(near({ qty: 40, date: '2026-12-30', delivery_no: 'IV-7' }), 1, 'เลขใบส่งของเดียวกัน');
  assert.equal(near({ qty: 1, date: '2026-12-01' }), 0, 'ไม่นับยอดยกมาเริ่มต้น');
  Core.run(db, 'editReceipt', { id: db.movements.at(-1).id, delivery_no: 'IV-7', receive_kind: 'void' }, at('2026-12-10'));
  assert.equal(near({ qty: 50, date: '2026-12-10' }), 0, 'ตั้งเป็นลงซ้ำแล้วไม่นับ');
});

test('Apps Script: staff log in with username + PIN, names are saved in the sheet, wrong PINs are rate-limited', () => {
  const { sheets, ctx, props } = mockAppsScript();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/AllInOne.gs'), 'utf8'), ctx);
  ctx.setup();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  // admin: ชื่อผู้ใช้ admin หรือไม่ส่งชื่อผู้ใช้ (เว็บเวอร์ชันก่อน)
  assert.equal(post({ action: 'checkPin', pin: '1234', user: 'admin' }).me.master, true);
  assert.equal(post({ action: 'checkPin', pin: '1234' }).ok, true);
  const add = post({ action: 'saveStaff', pin: '1234', user: 'admin', payload: { username: 'nid', name: 'นิด พัสดุ', pin: '2468', is_new: true } });
  assert.equal(add.ok, true, add.error);
  assert.ok(!('state' in add), 'จัดการบัญชีไม่ส่งข้อมูลพัสดุ');
  assert.ok(!props.get('STAFF_ACCOUNTS').includes('2468'));
  assert.ok(!Object.values(sheets).some((sh) => JSON.stringify(sh.data).includes('nid')), 'บัญชีไม่อยู่ในชีต');
  assert.equal(post({ action: 'checkPin', pin: '2468', user: 'nid' }).me.name, 'นิด พัสดุ');
  assert.equal(post({ action: 'checkPin', pin: '1234', user: 'nid' }).ok, false);
  assert.equal(post({ action: 'listStaff', pin: '2468', user: 'nid' }).result.length, 2);
  assert.equal(post({ action: 'saveStaff', pin: '2468', user: 'nid', payload: { username: 'x99', name: 'x', pin: '1111', is_new: true } }).ok, false);
  const r = post({ action: 'stock', pin: '2468', user: 'nid', payload: { item_id: 3, type: 'receive', qty: 2 } });
  assert.equal(r.ok, true, r.error);
  const mv = sheets['ประวัติสต็อก'].data;
  assert.equal(mv.at(-1)[mv[0].indexOf('by')], 'นิด พัสดุ');
  // สุ่มรหัส: ผิดเกิน 10 ครั้ง = พักบัญชีนั้นไว้ (รหัสถูกก็ยังเข้าไม่ได้ชั่วคราว)
  for (let k = 0; k < 10; k++) assert.equal(post({ action: 'checkPin', pin: String(1000 + k), user: 'nid' }).ok, false);
  const locked = post({ action: 'checkPin', pin: '2468', user: 'nid' });
  assert.match(locked.error, /หลายครั้ง/);
  assert.equal(post({ action: 'checkPin', pin: '1234', user: 'admin' }).ok, true, 'บัญชีอื่นไม่ถูกพัก');
});

// ===================== ใบเบิกของฉัน · สถานะใบเบิก · ตั๋ว QR · งานวันนี้ =====================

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
  const old = Core.normalize({ requests: [{ id: 9, request_no: 'WD69-009', borrower_name: 'ก ข', department: 'ICU', created_at: '2026-12-01 08:00:00' }] });
  assert.deepEqual([old.requests[0].token, old.requests[0].prep, old.requests[0].arrived_at], ['', '', ''], 'แถวเก่าได้ค่าว่าง');
});

test('core: myRequests answers status only, by token or by request number + last name', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const now = new Date('2026-12-19T10:00:00');
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }, { item_id: 2, qty: 1 }] }, { now, token: 't1t1t1t1t1t1' });
  const r = db.requests.find((x) => x.id === id);
  const [row] = Core.myRequests(db, { keys: [{ request_no: r.request_no, token: 't1t1t1t1t1t1' }] }, now);
  assert.deepEqual(row, { request_no: r.request_no, created_at: r.created_at, department: 'งานธุรการ', item_count: 2, stage: 'sent', stage_label: 'ส่งแล้ว', stage_at: r.created_at, merged_into: '' });
  assert.equal(JSON.stringify(row).includes('สมชาย'), false, 'ห้ามส่งชื่อผู้เบิก');
  assert.equal(Core.myRequests(db, { keys: [{ request_no: r.request_no, token: 'wrong' }] }, now)[0].stage, 'missing');
  const [found] = Core.myRequests(db, { lookup: { request_no: r.request_no.toLowerCase(), last_name: '  ใจดี ' } }, now);
  assert.deepEqual([found.stage, found.token], ['sent', 't1t1t1t1t1t1'], 'ค้นเจอบนเครื่องใหม่ = ได้ตั๋วด้วย');
  assert.equal(Core.myRequests(db, { lookup: { request_no: r.request_no, last_name: 'ใจร้าย' } }, now)[0].stage, 'missing');
  r.token = ''; // ใบที่ส่งก่อนมีระบบนี้
  assert.equal(Core.myRequests(db, { lookup: { request_no: r.request_no, last_name: 'ใจดี' } }, now)[0].stage, 'sent');
  assert.equal(Core.myRequests(db, { keys: [{ request_no: r.request_no, token: '' }] }, now)[0].stage, 'missing', 'token ว่างใช้ยืนยันไม่ได้');
  r.token = 't1t1t1t1t1t1';
  assert.equal(Core.myRequests(db, { keys: [{ request_no: r.request_no, token: 't1t1t1t1t1t1' }] }, new Date('2027-01-30T10:00:00'))[0].stage, 'missing', 'เกิน 30 วัน');
  assert.equal(Core.myRequests(db, { keys: Array.from({ length: 25 }, () => ({ request_no: 'x', token: 'y' })) }, now).length, 20);
  assert.deepEqual(Core.myRequests(db, {}, now), []);
});

test('core: myRequests tells a merged slip which slip it went into, even after its number is reused', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const now = new Date('2026-12-19T10:00:00');
  const a = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, { now, token: 'aaaaaaaaaaaa' });
  const b = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 2, qty: 1 }] }, { now, token: 'bbbbbbbbbbbb' });
  const main = db.requests.find((x) => x.id === a).request_no;
  const gone = db.requests.find((x) => x.id === b).request_no;
  Core.run(db, 'mergeRequests', { id: a, ids: [b] }, { ...admin, now });
  const ask = () => Core.myRequests(db, { keys: [{ request_no: gone, token: 'bbbbbbbbbbbb' }] }, now)[0];
  assert.deepEqual([ask().stage, ask().merged_into], ['merged', main]);
  const c = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 3, qty: 1 }] }, { now, token: 'cccccccccccc' });
  assert.equal(db.requests.find((x) => x.id === c).request_no, gone, 'ใบใหม่ได้เลขที่ว่างนั้น');
  assert.deepEqual([ask().stage, ask().merged_into], ['merged', main], 'ตั๋วเดิมยังชี้ไปใบหลัก ไม่ใช่ใบใหม่');
  assert.equal(Core.myRequests(db, { keys: [{ request_no: gone, token: 'cccccccccccc' }] }, now)[0].stage, 'sent');
});

test('Apps Script: myRequests reads only the request tabs and never returns state', () => {
  const { sheets, ctx, cache } = mockAppsScript();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/core.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/apps-script/Code.gs'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../docs/seed-data.js'), 'utf8'), ctx);
  ctx.setup();
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  const made = post({ action: 'createRequest', payload: { borrower_name: 'สมชาย ใจดี', department: 'ICU', items: [{ item_id: 2, qty: 1 }] } });
  const r = made.state.requests[0];
  assert.match(r.token, /^[a-z0-9]{12}$/);
  cache.clear();
  Object.values(sheets).forEach((sh) => { sh.reads = 0; });
  const res = post({ action: 'myRequests', payload: { keys: [{ request_no: r.request_no, token: r.token }] } });
  assert.equal(res.ok, true);
  assert.equal(res.result[0].stage, 'sent');
  assert.equal(res.state, undefined);
  assert.deepEqual(Object.keys(sheets).filter((n) => sheets[n].reads).sort(), ['ประวัติการเบิก', 'รายการในคำขอ'].sort());
  const staff = post({ action: 'load', pin: '1234' });
  assert.equal(staff.state.requests[0].token, r.token, 'รหัสลับบันทึกลงชีต');
});

test('core: tickets find the slip by number + token, case-insensitively', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, { now: new Date('2026-12-19T09:00:00'), token: 'abc123def456' });
  const r = db.requests.find((x) => x.id === id);
  assert.equal(Core.ticketCode(r), r.request_no + '.abc123def456');
  assert.equal(Core.ticketCode({ ...r, token: '' }), '');
  assert.equal(Core.findTicket(db, ' ' + Core.ticketCode(r).toUpperCase() + ' ').request.id, id);
  assert.throws(() => Core.findTicket(db, r.request_no + '.zzzzzzzzzzzz'), /ตั๋วไม่ถูกต้อง/);
  assert.throws(() => Core.findTicket(db, r.request_no), /ตั๋วไม่ถูกต้อง/, 'สแกนต้องมีรหัสลับ');
  assert.equal(Core.findTicket(db, r.request_no.toLowerCase(), { manual: true }).request.id, id, 'เจ้าหน้าที่พิมพ์เลขที่เองได้');
  assert.throws(() => Core.findTicket(db, 'WD69-999.abc123def456'), /ไม่พบใบเบิก WD69-999/);
  assert.throws(() => Core.findTicket(db, 'WD69-999', { manual: true }), /ไม่พบใบเบิก WD69-999/);
  assert.throws(() => Core.findTicket(db, ''), /ตั๋วไม่ถูกต้อง/);
});

test('core: a ticket of a merged slip prints the slip it was merged into', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const now = new Date('2026-12-19T09:00:00');
  const a = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, { now, token: 'aaaaaaaaaaaa' });
  const b = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 2, qty: 1 }] }, { now, token: 'bbbbbbbbbbbb' });
  const gone = db.requests.find((x) => x.id === b).request_no;
  Core.run(db, 'mergeRequests', { id: a, ids: [b] }, { ...admin, now });
  const t = Core.findTicket(db, gone + '.bbbbbbbbbbbb');
  assert.deepEqual([t.request.id, t.merged_from_no], [a, gone]);
});

test('core: scanning a ticket marks arrival once and refuses slips already received', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, { now: new Date('2026-12-19T09:00:00') });
  const r = db.requests.find((x) => x.id === id);
  Core.run(db, 'markArrived', { id }, { ...admin, now: new Date('2026-12-19T10:00:00') });
  Core.run(db, 'markArrived', { id }, { ...admin, now: new Date('2026-12-19T10:05:00') });
  assert.deepEqual([r.arrived_at, r.printed_at, Core.requestStage(r).stage], ['2026-12-19 10:00:00', '2026-12-19 10:00:00', 'arrived']);
  Core.run(db, 'markReceived', { id }, { ...admin, now: new Date('2026-12-19T10:10:00') });
  assert.throws(() => Core.run(db, 'markArrived', { id }, admin), /รับของไปแล้วเมื่อ 19\/12\/2569 10:10/);
  assert.throws(() => Core.run(db, 'markArrived', { id }, user), /PIN/);
});

test('core: scanner keys are read by physical key, so a Thai keyboard layout still gives WD69-012', () => {
  const keys = ['KeyW', 'KeyD', 'Digit6', 'Digit9', 'Minus', 'Digit0', 'Digit1', 'Digit2', 'Period', 'KeyK', 'Numpad7', 'NumpadSubtract', 'NumpadDecimal'];
  assert.equal(keys.map((k) => Core.scanChar(k, false)).join(''), 'wd69-012.k7-.');
  assert.equal(Core.scanChar('KeyW', true), 'w');
  assert.equal(Core.scanChar('ShiftLeft', false), '');
  assert.equal(Core.scanChar('Digit6', true), '', 'Shift + เลข = สัญลักษณ์ ไม่ใช่ตัวเลข');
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

test('core: today\'s work lists who is waiting at the counter, slips to prepare (last 7 days) and slips ready for pickup', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const mk = (iso) => Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, { now: new Date(iso) });
  const old = mk('2026-12-11T09:00:00'), yest = mk('2026-12-18T09:00:00'), ready = mk('2026-12-19T08:00:00');
  const here = mk('2026-12-19T08:30:00'), here2 = mk('2026-12-19T08:40:00'), done = mk('2026-12-19T09:00:00');
  Core.run(db, 'setStage', { ids: [ready], stage: 'ready' }, admin);
  Core.run(db, 'markArrived', { id: here2 }, { ...admin, now: new Date('2026-12-19T09:10:00') });
  Core.run(db, 'markArrived', { id: here }, { ...admin, now: new Date('2026-12-19T09:20:00') });
  Core.run(db, 'markReceived', { id: done }, admin);
  const w = Core.todayWork(db, '2026-12-19');
  assert.deepEqual(w.arrived.map((r) => r.id), [here2, here], 'เรียงตามเวลาที่มาถึง');
  assert.deepEqual(w.toPrep.map((r) => r.id), [yest]);
  assert.deepEqual(w.ready.map((r) => r.id), [ready]);
  assert.ok(![...w.arrived, ...w.toPrep, ...w.ready].some((r) => r.id === old || r.id === done));
});

test('core: temporary delivery note register — not filled, partly filled and filled notes keep their temp number', () => {
  const db = Core.seed(new Date('2026-12-01T09:00:00'), FIXTURE);
  const [paper, gloves, gauze] = ['OF-001', 'MD-005', 'MD-006'].map((c) => db.items.find((i) => i.code === c));
  const at = (d, user = 'นิด') => ({ isAdmin: true, now: new Date(d + 'T10:00:00'), user });
  const a = Core.run(db, 'receiveBatch', { supplier: 'บ.เอ', temp: true, items: [{ item_id: paper.id, qty: 2 }, { item_id: gloves.id, qty: 1 }] }, at('2026-12-02'));
  const b = Core.run(db, 'receiveBatch', { supplier: 'บ.บี', temp: true, items: [{ item_id: gauze.id, qty: 5, price: 10 }] }, at('2026-12-03'));
  const c = Core.run(db, 'receiveBatch', { supplier: 'บ.ซี', temp: true, items: [{ item_id: paper.id, qty: 1 }] }, at('2026-12-04'));
  let log = Core.tempDeliveryLog(db);
  assert.deepEqual(log.map((d) => [d.temp_no, d.status]), [[a.delivery_no, 'pending'], [b.delivery_no, 'pending'], [c.delivery_no, 'pending']]);
  // ใส่เลขจริงทั้งใบ
  Core.run(db, 'finalizeDelivery', { from: b.delivery_no, delivery_no: 'IV-77' }, at('2026-12-10', 'สมชาย'));
  // ใส่เลขจริงล็อตเดียวของใบ a
  const lot = db.movements.find((m) => m.delivery_no === a.delivery_no && m.item_id === gloves.id);
  Core.run(db, 'editReceipt', { id: lot.id, delivery_no: 'IV-80', supplier: 'บ.เอ' }, at('2026-12-11', 'สมชาย'));
  log = Core.tempDeliveryLog(db);
  const by = Object.fromEntries(log.map((d) => [d.temp_no, d]));
  assert.deepEqual([by[a.delivery_no].status, by[a.delivery_no].pending, by[a.delivery_no].filled, by[a.delivery_no].open_no], ['partial', 1, 1, a.delivery_no]);
  assert.deepEqual([by[b.delivery_no].status, by[b.delivery_no].real_nos, by[b.delivery_no].filled_by, by[b.delivery_no].filled_at.slice(0, 10), by[b.delivery_no].value], ['done', ['IV-77'], 'สมชาย', '2026-12-10', 50]);
  assert.deepEqual(log.map((d) => d.status), ['pending', 'partial', 'done'], 'ยังไม่กรอกอยู่บนสุด');
  assert.equal(Core.tempDeliveries(db).length, 2, 'แบนเนอร์เตือนเฉพาะใบที่ยังมีล็อตไม่กรอก');
  // ข้อมูลเก่า (ก่อนมีคอลัมน์ temp_no) อ่านจากชีตแล้วยังนับเป็นใบชั่วคราว
  const raw = JSON.parse(JSON.stringify(db));
  raw.movements.forEach((m) => { if (m.delivery_no === c.delivery_no) m.temp_no = ''; });
  assert.equal(Core.tempDeliveryLog(Core.normalize(raw)).find((d) => d.temp_no === c.delivery_no).status, 'pending');
});

test('core: findTickets returns only the matching first name + department, newest first, without private fields', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const paper = db.items.find((i) => i.code === 'OF-001');
  const gloves = db.items.find((i) => i.code === 'MD-005');
  const now = new Date('2026-12-20T10:00:00');
  const mk = (p, at, items) => Core.run(db, 'createRequest', { ...p, items }, { now: new Date(at) });
  const old = mk({ first_name: 'สมชาย', last_name: 'ใจดี', department: 'งานธุรการ', phone: '0812345678' }, '2026-06-01T09:00:00', [{ item_id: paper.id, qty: 1 }]);
  const a = mk({ first_name: 'สมชาย', last_name: 'ใจดี', department: 'งานธุรการ', phone: '0812345678' }, '2026-12-01T09:00:00', [{ item_id: paper.id, qty: 2 }, { item_id: gloves.id, qty: 1 }]);
  const b = mk({ first_name: 'สมชาย', last_name: 'รักงาน', department: 'งานธุรการ' }, '2026-12-10T09:00:00', [{ item_id: paper.id, qty: 3 }]);
  mk({ first_name: 'สมชาย', last_name: 'ใจดี', department: 'ICU' }, '2026-12-11T09:00:00', [{ item_id: paper.id, qty: 1 }]);
  mk({ first_name: 'สมหญิง', last_name: 'ใจดี', department: 'งานธุรการ' }, '2026-12-12T09:00:00', [{ item_id: paper.id, qty: 1 }]);
  const before = JSON.stringify(db);
  const res = Core.run(db, 'findTickets', { first_name: '  สมชาย ', department: 'งานธุรการ' }, { ...user, now });
  assert.equal(JSON.stringify(db), before, 'search must not change data');
  assert.deepEqual(res.requests.map((r) => r.id), [b, a]); // ใหม่สุดก่อน · เกิน 90 วันไม่แสดง (old)
  assert.ok(!res.requests.some((r) => r.id === old));
  assert.deepEqual(res.request_items.filter((l) => l.request_id === a).map((l) => l.qty), [2, 1]);
  assert.ok(res.request_items.every((l) => l.request_id === a || l.request_id === b));
  assert.ok(res.requests.every((r) => !('phone' in r) && !('purpose' in r) && !('recorded_by' in r)));
  // พิมพ์ชื่อเต็มก็เจอเฉพาะคนนั้น
  assert.deepEqual(Core.run(db, 'findTickets', { first_name: 'สมชาย ใจดี', department: 'งานธุรการ' }, { ...user, now }).requests.map((r) => r.id), [a]);
  // ชื่อบางส่วน / แผนกอื่น ไม่เจอ
  assert.equal(Core.run(db, 'findTickets', { first_name: 'สม', department: 'งานธุรการ' }, { ...user, now }).requests.length, 0);
  assert.throws(() => Core.run(db, 'findTickets', { first_name: '', department: 'งานธุรการ' }, user), /ชื่อจริง/);
  assert.throws(() => Core.run(db, 'findTickets', { first_name: 'สมชาย', department: '' }, user), /แผนก/);
});

test('core: e-Ticket links work at the print station — with the secret token, and old links without one', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, { now: new Date('2026-12-20T09:00:00'), token: 'k7f3q9xa2m4p' });
  const r = db.requests.find((x) => x.id === id);
  const base = 'https://pakkred.example/#/tickets?doc=';
  // เครื่องสแกนส่งตัวพิมพ์เล็กเสมอ (อ่านจากตำแหน่งปุ่ม)
  assert.equal(Core.findTicket(db, `${base}${r.request_no.toLowerCase()}&t=k7f3q9xa2m4p`).request.id, id);
  assert.throws(() => Core.findTicket(db, `${base}${r.request_no}&t=zzzzzzzzzzzz`), /ตั๋วไม่ถูกต้อง/);
  // ลิงก์ e-Ticket รุ่นแรก (ยังไม่มีรหัสลับ) ที่ผู้เบิกบันทึกรูปไว้แล้ว: หาด้วยเลขที่
  assert.equal(Core.findTicket(db, base + encodeURIComponent(r.request_no)).request.id, id);
  assert.throws(() => Core.findTicket(db, base + 'WD69-999'), /ไม่พบใบเบิก WD69-999/);
  // แบบเลขที่.รหัสลับ ยังใช้ได้ · เลขที่ล้วนต้องพิมพ์เอง (manual) เท่านั้น
  assert.equal(Core.findTicket(db, `${r.request_no}.k7f3q9xa2m4p`).request.id, id);
  assert.throws(() => Core.findTicket(db, r.request_no), /ตั๋วไม่ถูกต้อง/);
  assert.deepEqual(Core.parseTicket(' https://x/#/tickets?doc=wd69-002&t=ABC '), { no: 'WD69-002', token: 'abc', link: true });
});

test('core: a wireless scanner types an e-Ticket link correctly even on a Thai keyboard layout', () => {
  const link = 'https://pakkred-supply.example.dev/#/tickets?doc=WD69-001&t=abc123def456';
  // ปุ่มบนแป้น US ที่เครื่องสแกนกดเพื่อพิมพ์อักขระแต่ละตัว (KeyboardEvent.code + Shift)
  const key = (c) => /[a-z]/i.test(c) ? ['Key' + c.toUpperCase(), c !== c.toLowerCase()] : /\d/.test(c) ? ['Digit' + c, false]
    : { '-': ['Minus', false], '.': ['Period', false], '/': ['Slash', false], '?': ['Slash', true], ':': ['Semicolon', true], '=': ['Equal', false], '#': ['Digit3', true], '&': ['Digit7', true] }[c];
  const typed = [...link].map((c) => Core.scanChar(...key(c))).join('');
  assert.equal(typed, link.toLowerCase());
  assert.deepEqual(Core.parseTicket(typed), { no: 'WD69-001', token: 'abc123def456', link: true });
});

test('core: findTickets includes the preparation stage and the ticket token', () => {
  const db = Core.seed(new Date(), FIXTURE);
  const now = new Date('2026-12-20T10:00:00');
  const id = Core.run(db, 'createRequest', { ...person, items: [{ item_id: 1, qty: 1 }] }, { now: new Date('2026-12-20T09:00:00'), token: 'tok000000001' });
  Core.run(db, 'setStage', { ids: [id], stage: 'ready' }, { ...admin, now: new Date('2026-12-20T09:30:00') });
  const [r] = Core.run(db, 'findTickets', { first_name: 'สมชาย', department: 'งานธุรการ' }, { ...user, now }).requests;
  assert.deepEqual([r.token, r.stage, r.stage_label, r.stage_at], ['tok000000001', 'ready', 'พร้อมรับ', '2026-12-20 09:30:00']);
});

test('print station: the download is up to date, ASCII only, and the page may reach the helper', () => {
  const { build, OUT } = require('../scripts/build-station.js');
  assert.ok(build().equals(fs.readFileSync(OUT)), 'แก้ station/ แล้วต้องรัน node scripts/build-station.js');
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  const ps = read('station/start-station.ps1'), app = read('docs/app.js');
  // Windows PowerShell 5.1 อ่านไฟล์ที่ไม่มี BOM เป็น ANSI: ตัวอักษรไทยในสคริปต์จะเพี้ยน
  for (const f of ['install-station.cmd', 'install-station.ps1', 'start-station.ps1']) assert.ok(!/[^\x00-\x7f]/.test(read('station/' + f)), f);
  const url = app.match(/const STATION_URL = '([^']+)'/)[1];
  assert.equal(url, 'http://127.0.0.1:' + ps.match(/\$Port = (\d+)/)[1]);
  assert.equal(app.match(/const STATION_VERSION = (\d+)/)[1], ps.match(/\$version = (\d+)/)[1]);
  assert.match(read('netlify.toml'), new RegExp(`connect-src [^;]*${url.replace(/\./g, '\\.')}[ ;]`));
});
