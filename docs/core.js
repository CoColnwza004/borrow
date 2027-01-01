/*
 * BorrowCore — กฎการเบิกพัสดุและการตัดสต็อก
 * ไฟล์เดียวกันนี้ใช้ทั้งในเบราว์เซอร์ (โหมดทดลอง) และใน Google Apps Script (คัดลอกไปเป็น Core.gs)
 * ข้อมูลทั้งหมดอยู่ในอ็อบเจกต์ db = { items, requests, request_items, movements, departments, categories, suppliers, units, locations }
 */
var BorrowCore = (function () {
  // ระบบเบิกอย่างเดียว (ของออกจากคลังถาวร ไม่ต้องคืน) ใบเบิกทุกใบมีสถานะ "เบิกแล้ว"
  var STATUS = { issued: 'เบิกแล้ว' };
  // ขั้นของใบเบิกที่ผู้เบิกเห็นในหน้า "ใบเบิกของฉัน" (ดู requestStage)
  var STAGE = { sent: 'ส่งแล้ว', printed: 'ห้องพัสดุได้รับใบแล้ว', preparing: 'กำลังจัด', ready: 'พร้อมรับ', arrived: 'มาถึงห้องพัสดุแล้ว', received: 'รับของแล้ว' };
  var MOVE = { receive: 'รับเข้า', withdraw: 'เบิกจ่าย', adjust: 'ปรับปรุงยอด', lost: 'ชำรุด/สูญหาย', cancel: 'คืนจากใบเบิก (ลบ/แก้ไข)' };

  // คอลัมน์ที่ระบบอ่าน/เขียน · ชีตเวอร์ชันก่อนที่มีคอลัมน์ของระบบยืม (total_qty, kind, due_date ฯลฯ) อ่านได้ ระบบข้ามคอลัมน์นั้นไป
  var TABLES = {
    // price = ราคาต่อ 1 หน่วยนับ (บาท)
    // ขนาดบรรจุ: 1 unit = pack_qty pack_unit (เช่น 1 กล่อง = 100 ชิ้น) ใช้แสดงให้ผู้เบิกเห็น · สต็อกและราคายังนับเป็น unit
    // pack_qty ว่าง = ยังไม่ได้ตั้ง (ระบบเดาจากชื่อให้) · 0 = ไม่มีขนาดบรรจุ
    items: ['id', 'code', 'name', 'category', 'unit', 'available_qty', 'min_qty', 'location', 'active', 'price', 'pack_qty', 'pack_unit'],
    // edited_at = แก้ไขใบเบิกล่าสุดเมื่อ (ว่าง = ไม่เคยแก้)
    // received_at = เจ้าหน้าที่ติ๊กว่าผู้เบิกรับของ/เซ็นเอกสารแล้วเมื่อ (ว่าง = ยังไม่รับ)
    // head_name = ชื่อหัวหน้าแผนก (พิมพ์เป็น "ผู้เบิก" ในใบเบิก PDF ส่วน borrower_name = คนที่มาเบิก/รับของ)
    // merged_from = เลขที่ใบเบิกเดิมที่ถูกรวมเข้าใบนี้ (คั่นด้วย , ) เลขเหล่านี้ว่างแล้ว ใบเบิกใหม่ได้เลขนี้ก่อนเลขถัดไป
    // head_position = ตำแหน่งของหัวหน้าแผนก ณ วันที่เบิก (เปลี่ยนตำแหน่งในหน้าตั้งค่าภายหลัง ใบเดิมไม่เปลี่ยน)
    // received_by = เจ้าหน้าที่ที่ติ๊กรับของ/เซ็นแล้ว · edited_by = เจ้าหน้าที่ที่แก้ไขล่าสุด · recorded_by = เจ้าหน้าที่ที่บันทึกใบนี้ให้ (เช่น ลงใบเบิกย้อนหลัง · ว่าง = ผู้เบิกส่งเอง)
    // token = รหัสลับของใบ (ตั๋ว QR และหน้า "ใบเบิกของฉัน" ใช้ยืนยันว่าเป็นเจ้าของใบ) · ใบที่ส่งก่อนมีระบบนี้ = ว่าง
    // prep = ขั้นการจัดของ ('' / preparing = กำลังจัด / ready = พร้อมรับ) · prep_at, prep_by = เปลี่ยนขั้นล่าสุดเมื่อไร โดยใคร
    // printed_at = เครื่องพิมพ์ในห้องพัสดุพิมพ์ใบนี้แล้วเมื่อ · arrived_at = ผู้เบิกสแกนตั๋วที่เคาน์เตอร์ (มาถึงห้องพัสดุ) ครั้งแรกเมื่อ
    requests: ['id', 'request_no', 'borrower_name', 'phone', 'department', 'purpose', 'status', 'created_at', 'note', 'edited_at', 'received_at', 'head_name', 'merged_from', 'head_position', 'received_by', 'edited_by', 'recorded_by', 'token', 'prep', 'prep_at', 'prep_by', 'printed_at', 'arrived_at'],
    // price = ราคาต่อหน่วย ณ วันที่เบิก (ราคาพัสดุเปลี่ยนภายหลัง ใบเบิกเดิมไม่เปลี่ยน)
    // short_qty = จำนวนที่เบิกเกินยอดคงเหลือ (ส่วนที่ทำให้ยอดติดลบ = จ่ายไปก่อน รอรับเข้า) เก็บไว้เป็นข้อมูล · มูลค่ายังคิดเต็มจำนวนที่เบิก
    request_items: ['request_id', 'item_id', 'qty', 'price', 'short_qty'],
    // รับเข้า: บริษัทผู้จำหน่าย วันหมดอายุ (YYYY-MM-DD) และเลขใบส่งของ ของล็อตนั้น
    // price = ราคาต่อหน่วยของล็อตที่รับเข้า (บาท) ใช้สรุปมูลค่ารับเข้า
    // receive_kind = ประเภทของการรับเข้า (เฉพาะ receive): receipt = รับจากบริษัทตามใบส่งของ · carry = ยอดยกมา (ไม่ได้ซื้อ/รับจากบริษัท)
    //   return = คืนของเข้าคลัง · void = ลงซ้ำ/ลงผิด (ไม่นับเป็นการรับ) · ว่าง = ระบบดูจากหมายเหตุ (ดู receiveKind)
    // by = ชื่อเจ้าหน้าที่ที่บันทึกรายการนี้ (รับเข้า ตรวจนับ ฯลฯ · ว่าง = ผู้เบิกส่งใบเบิกเอง / ข้อมูลก่อนมีบัญชีเจ้าหน้าที่)
    // temp_no = เลขใบส่งของชั่วคราวเดิมของล็อตนี้ (คงไว้หลังใส่เลขจริง ใช้ดูว่าใบชั่วคราวไหนกรอกแล้ว) · filled_at / filled_by = ใส่เลขจริงเมื่อไร / โดยใคร
    movements: ['id', 'created_at', 'item_id', 'type', 'qty', 'available_after', 'request_no', 'note', 'supplier', 'expiry_date', 'delivery_no', 'price', 'receive_kind', 'by', 'temp_no', 'filled_at', 'filled_by'],
    // head_name = ชื่อหัวหน้าแผนก (เจ้าหน้าที่ตั้งในหน้าตั้งค่า) ระบบใส่ให้ใบเบิกใหม่ของแผนกนั้นอัตโนมัติ
    // head_position = ตำแหน่งของหัวหน้าแผนก เช่น พยาบาลวิชาชีพชำนาญการ (พิมพ์ในวงเล็บใต้ชื่อผู้เบิก)
    departments: ['name', 'full_name', 'head_name', 'head_position'],
    categories: ['name'],
    // บริษัทผู้จำหน่าย: ชื่อ ผู้ติดต่อ เบอร์โทร อีเมล หมายเหตุ · active 0 = ซ่อน (ลบแล้วแต่มีประวัติรับเข้า)
    suppliers: ['name', 'contact', 'phone', 'email', 'note', 'active'],
    units: ['name'],
    locations: ['name'],
    // งบประมาณแผนก (ปีงบประมาณ พ.ศ. ต.ค.–ก.ย.): 1 แถว = ตั้ง/เพิ่ม/ลดงบ 1 ครั้ง (amount ติดลบ = ลดงบ) · งบของแผนก = ผลรวมทุกแถวของปีนั้น
    // ทุกใบเบิกของแผนกในปีงบนั้นตัดจากงบอัตโนมัติ (มูลค่าตามราคา ณ วันที่เบิก)
    budgets: ['id', 'department', 'fiscal_year', 'amount', 'note', 'created_at'],
  };
  // หน่วยนับตั้งต้น (แท็บหน่วยนับยังว่าง) + หน่วยที่พัสดุใช้อยู่แล้ว
  var DEFAULT_UNITS = ['ชิ้น', 'กล่อง', 'ขวด', 'ม้วน', 'โหล'];
  // หัวคอลัมน์ภาษาไทยในแท็บประวัติการเบิก ที่เป็นข้อมูลจริง (อ่านกลับเข้าระบบ) · ชื่อหัวเดิมยังอ่านได้
  var LABELS = { requests: { request_no: 'เลขที่', borrower_name: 'ผู้เบิก', head_name: 'หัวหน้าแผนก', department: 'แผนก', note: 'หมายเหตุ' } };
  var OLD_LABELS = { requests: { borrower_name: ['ผู้เบิก/ผู้ยืม'] } };
  function fieldOf(table, header) {
    var m = LABELS[table];
    var old = OLD_LABELS[table] || {};
    if (m) for (var k in m) if (m[k] === header || (old[k] || []).indexOf(header) >= 0) return k;
    return header;
  }
  var NUMERIC = ['id', 'available_qty', 'min_qty', 'active', 'request_id', 'item_id', 'qty', 'available_after'];
  // ราคา (บาท) ทศนิยม 2 ตำแหน่ง · รับค่าที่พิมพ์ในชีตแบบ 1,250.50 หรือ ฿25 ได้
  // จำนวนเงินที่ติดลบได้ (ลดงบ)
  function signedMoney(v, label) {
    var s = str(v).replace(/[,\s฿]/g, '').replace(/บาท$/, '');
    if (s === '') return 0;
    var n = Number(s);
    if (!isFinite(n)) { if (label) fail(label + ' ต้องเป็นตัวเลข'); return 0; }
    return Math.round(n * 100) / 100;
  }
  function money(v, label) {
    var s = str(v).replace(/[,\s฿]/g, '').replace(/บาท$/, '');
    if (s === '') return 0;
    var n = Number(s);
    if (!isFinite(n) || n < 0) { if (label) fail(label + ' ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป'); return 0; }
    return Math.round(n * 100) / 100;
  }

  function fail(msg) { throw new Error(msg); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  // วันเวลาที่บันทึก ละเอียดถึงวินาที เช่น 2026-10-24 09:15:42
  function stamp(d) { return ymd(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
  function str(v) { return v === undefined || v === null ? '' : String(v).trim(); }
  function req(v, label) { var s = str(v); if (!s) fail('กรุณาระบุ' + label); return s; }
  function int(v, label, min) {
    var n = Number(v);
    if (min === undefined) min = 0;
    if (!isFinite(n) || Math.floor(n) !== n || n < min) fail(label + ' ต้องเป็นจำนวนเต็มตั้งแต่ ' + min + ' ขึ้นไป');
    return n;
  }
  function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || ''); }
  // วันที่มีจริง (ไม่ใช่ 30 ก.พ. / 31 เม.ย.)
  function realDate(s) { if (!isDate(s)) return false; var d = new Date(s + 'T00:00:00'); return !isNaN(d) && ymd(d) === s; }
  function nextId(rows) { var m = 0; rows.forEach(function (r) { if (r.id > m) m = r.id; }); return m + 1; }
  // รหัสพัสดุถัดไป: ตามรูปแบบที่ใช้มากที่สุด เช่น NSO-301 → NSO-302 (จำนวนหลักเท่าเดิม) · ยังไม่มีพัสดุ = NSO-001
  function nextItemCode(items) {
    var count = {}, max = {}, width = {};
    items.forEach(function (i) {
      var m = /^(.*?)(\d+)$/.exec(str(i.code));
      if (!m) return;
      count[m[1]] = (count[m[1]] || 0) + 1;
      max[m[1]] = Math.max(max[m[1]] || 0, Number(m[2]));
      width[m[1]] = Math.max(width[m[1]] || 0, m[2].length);
    });
    var prefix = Object.keys(count).sort(function (a, b) { return count[b] - count[a]; })[0];
    if (prefix === undefined) return 'NSO-001';
    var n = String(max[prefix] + 1);
    while (n.length < width[prefix]) n = '0' + n;
    return prefix + n;
  }
  function find(rows, pred) { for (var i = 0; i < rows.length; i++) if (pred(rows[i])) return rows[i]; return null; }
  // ดัชนีค้นหาเร็ว (ข้อมูลหลายพันแถว): สร้างใหม่เมื่อตารางเปลี่ยน (เพิ่ม/ลบแถว หรือแทนทั้งตาราง)
  var INDEX = typeof WeakMap === 'function' ? new WeakMap() : null;
  function indexOf(rows, key) {
    if (!INDEX) return null;
    var c = INDEX.get(rows);
    if (!c || c.n !== rows.length || c.key !== key) {
      var map = {};
      rows.forEach(function (r) {
        var k = r[key];
        if (key === 'id') { if (!(k in map)) map[k] = r; } else (map[k] || (map[k] = [])).push(r);
      });
      c = { n: rows.length, key: key, map: map };
      INDEX.set(rows, c);
    }
    return c.map;
  }
  function byId(rows, id) {
    id = Number(id);
    var m = indexOf(rows, 'id');
    if (m) { var r = m[id]; if (r && r.id === id) return r; }
    return find(rows, function (x) { return x.id === id; });
  }

  function emptyDb() {
    var db = {};
    Object.keys(TABLES).forEach(function (t) { db[t] = []; });
    return db;
  }

  // แปลงค่าที่อ่านจาก Sheet / JSON ให้เป็นชนิดที่ถูกต้อง
  function normalize(db) {
    Object.keys(TABLES).forEach(function (t) {
      db[t] = (db[t] || []).filter(function (r) { return TABLES[t].some(function (c) { return str(r[c]) !== ''; }); })
        .map(function (r) {
          var o = {};
          TABLES[t].forEach(function (c) {
            // แถวที่เพิ่มในชีตเองแล้วเว้นช่อง active ไว้ = เปิดใช้งาน
            if (c === 'active' && str(r[c]) === '') { o[c] = 1; return; }
            if (c === 'short_qty') { o[c] = str(r[c]) === '' ? '' : Math.max(0, Math.floor(Number(r[c]) || 0)); return; }
            if (c === 'pack_qty') { o[c] = str(r[c]) === '' ? '' : Math.max(0, Math.floor(Number(r[c]) || 0)); return; }
            o[c] = c === 'price' ? money(r[c]) : c === 'amount' ? signedMoney(r[c]) : NUMERIC.indexOf(c) >= 0 ? Number(r[c] || 0) : str(r[c]);
          });
          return o;
        });
    });
    // พัสดุที่เพิ่มเป็นแถวใหม่ในชีตโดยตรง: ไม่ต้องใส่ id เอง (ว่าง/ซ้ำ = ระบบตั้งเลขถัดไปให้ และเขียนกลับตอนบันทึกครั้งถัดไป)
    var seen = {};
    var maxId = 0;
    db.items.forEach(function (i) { if (i.id > maxId) maxId = i.id; });
    db.items.forEach(function (i) {
      if (!(i.id > 0) || i.id % 1 || seen[i.id]) i.id = ++maxId;
      seen[i.id] = true;
      if (!i.code) i.code = nextItemCode(db.items); // แถวที่พิมพ์ในชีตเองโดยไม่ใส่รหัส
      if (!i.name) i.name = i.code || 'พัสดุ #' + i.id;
      if (!i.unit) i.unit = 'ชิ้น';
      // ขนาดบรรจุที่ยังไม่ได้ตั้ง: เดาจากชื่อ (เช่น "(100ชิ้น/กล่อง)") บันทึกลงชีตตอนบันทึกครั้งถัดไป
      if (i.pack_qty === '') { var g = guessPack(i); if (g) { i.pack_qty = g.qty; i.pack_unit = g.unit; } }
      if (!(i.pack_qty > 0)) i.pack_unit = i.pack_qty === '' ? '' : str(i.pack_unit);
    });
    // ตัวเลือกหน่วยนับ / สถานที่เก็บ: แท็บยังว่าง (ชีตก่อนมีแท็บนี้) ตั้งจากค่าที่พัสดุใช้อยู่ บันทึกครั้งถัดไปจะลงชีตให้
    if (!db.units.length) addNames(db, 'units', DEFAULT_UNITS.concat(db.items.map(function (i) { return i.unit; })));
    if (!db.locations.length) addNames(db, 'locations', db.items.map(function (i) { return i.location; }));
    // ใบเบิกทุกใบ = เบิกแล้ว (ใบที่ค้างจากระบบยืมเดิมแสดงเป็นใบเบิกในประวัติ)
    db.requests.forEach(function (r) { r.status = 'issued'; });
    // ล็อตใบชั่วคราวที่บันทึกก่อนมีคอลัมน์ temp_no
    db.movements.forEach(function (m) { if (!m.temp_no && isTempDelivery(m.delivery_no)) m.temp_no = m.delivery_no; });
    // คงเหลือติดลบได้ (เบิกของที่หมด = ค้างจ่าย) รับเข้าครั้งถัดไปจะหักล้างเอง
    fillShort(db);
    return db;
  }

  // จำนวนที่ไม่มีของจริง เมื่อเบิก q จากยอดคงเหลือ avail (เช่น เหลือ 3 เบิก 5 = 2 · เหลือ 0 หรือติดลบอยู่แล้ว = ทั้ง 5)
  function shortOf(avail, q) { return q - Math.min(q, Math.max(0, avail)); }
  // ใบเบิกก่อนมีคอลัมน์ short_qty: คำนวณจากประวัติสต็อก (ยอดคงเหลือก่อนเบิกแต่ละครั้ง) · คืนเข้าสต็อกจากการแก้ใบ = หักส่วนที่ติดลบก่อน
  function fillShort(db) {
    var todo = db.request_items.filter(function (l) { return l.short_qty === ''; });
    if (!todo.length) return;
    var reqs = {};
    db.requests.forEach(function (r) { reqs[r.id] = r; });
    var acc = {};
    db.movements.slice().sort(function (a, b) { return a.id - b.id; }).forEach(function (m) {
      if (!m.request_no || (m.type !== 'withdraw' && m.type !== 'cancel')) return;
      var k = m.request_no + '|' + m.item_id;
      var v = acc[k] || (acc[k] = { short: 0, from: m.created_at });
      if (m.type === 'withdraw') v.short += shortOf(m.available_after - m.qty, -m.qty);
      else v.short = Math.max(0, v.short - m.qty);
    });
    todo.forEach(function (l) {
      var r = reqs[l.request_id];
      var v = r && acc[r.request_no + '|' + l.item_id];
      // เลขที่ใบเบิกที่ว่างแล้วถูกใช้ซ้ำ: ใช้เฉพาะประวัติที่เกิดหลังวันที่ของใบนี้
      l.short_qty = v && v.from >= r.created_at.slice(0, 10) ? Math.min(l.qty, v.short) : 0;
    });
  }

  // เดาขนาดบรรจุจากชื่อพัสดุ: "(100ชิ้น/กล่อง)" "1 โหล/กล่อง" (= 12 ชิ้น) หรือหน่วยนับ "โหล" (= 12 ชิ้น)
  // ใช้เฉพาะเมื่อหน่วยใหญ่ในชื่อตรงกับหน่วยนับของพัสดุ (พัสดุที่นับเป็นชิ้นอยู่แล้วไม่ต้องมี)
  // ชื่อในไฟล์สต็อกมีทั้งภาษาอังกฤษ (100ชิ้น/Pack) และพิมพ์ผิด (100ขิ้น/กล่อง)
  var PACK_RE = /(\d+)\s*(โหล|ชิ้น|ขิ้น|อัน|ซอง|ม้วน|คู่|แผ่น|ขวด|เส้น|ตัว|หลอด|ก้อน|ชุด|แท่ง)\s*\/\s*1?\s*(กล่อง|ห่อ|แพ็ค|แพค|โหล|ลัง|ถุง|pack|box)/i;
  var PACK_BIG = { pack: 'แพ็ค', box: 'กล่อง', 'แพค': 'แพ็ค' };
  function guessPack(item) {
    var m = PACK_RE.exec(str(item.name));
    var big = m && (PACK_BIG[m[3].toLowerCase()] || m[3]);
    var unit = item.unit === 'แพค' ? 'แพ็ค' : item.unit;
    if (m && big === unit && m[2] !== item.unit) {
      var n = Number(m[1]);
      return m[2] === 'โหล' ? { qty: n * 12, unit: 'ชิ้น' } : { qty: n, unit: m[2] === 'ขิ้น' ? 'ชิ้น' : m[2] };
    }
    // "25pc/box" "6pc/pack" "10 pc (กล่อง)" = ชิ้น ต่อหน่วยนับ
    var pc = /(\d+)\s*pcs?\b/i.exec(str(item.name));
    if (pc && ['กล่อง', 'แพ็ค', 'แพค', 'ห่อ', 'ลัง', 'ถุง'].indexOf(item.unit) >= 0 && Number(pc[1]) > 0) return { qty: Number(pc[1]), unit: 'ชิ้น' };
    if (item.unit === 'โหล') return { qty: 12, unit: 'ชิ้น' };
    return null;
  }
  function packFields(p) {
    var q = str(p.pack_qty) === '' ? 0 : int(p.pack_qty, 'ขนาดบรรจุ', 0);
    return { pack_qty: q, pack_unit: q ? str(p.pack_unit) || 'ชิ้น' : '' };
  }

  // เพิ่มชื่อลงรายการตัวเลือก (หน่วยนับ สถานที่เก็บ ฯลฯ) เฉพาะที่ยังไม่มี
  function addNames(db, table, names) {
    names.forEach(function (n) {
      n = str(n);
      if (n && !find(db[table], function (r) { return r.name === n; })) db[table].push({ name: n });
    });
  }

  // ราคาต่อหน่วยของรายการในใบเบิก: ใบที่เบิกก่อนมีการใส่ราคา (ราคา 0) ใช้ราคาปัจจุบันของพัสดุ
  function linePrice(db, l) {
    if (l.price > 0) return l.price;
    var item = byId(db.items, l.item_id);
    return item ? item.price || 0 : 0;
  }
  // มูลค่า = จำนวนที่เบิกทั้งหมด × ราคา · รวมส่วนที่เบิกเกินยอดคงเหลือ (ยอดติดลบ) ด้วย
  function lineValue(db, l) { return Math.round(l.qty * linePrice(db, l) * 100) / 100; }
  function requestValue(db, requestId) {
    return Math.round(lines(db, requestId).reduce(function (s, l) { return s + lineValue(db, l); }, 0) * 100) / 100;
  }

  // ปรับยอดคงเหลือ delta (+ เข้า / − ออก) และบันทึกประวัติสต็อก
  function moveStock(db, ctx, o) {
    var item = byId(db.items, o.item_id) || fail('ไม่พบรายการพัสดุ');
    var available = item.available_qty + o.delta;
    // ห้ามลดจนติดลบ ยกเว้นการเบิก (allowNegative) ส่วนการรับเข้าสต็อกที่ติดลบอยู่ทำได้เสมอ
    if (!o.allowNegative && o.delta < 0 && available < 0) fail('"' + item.name + '" คงเหลือไม่พอ (คงเหลือ ' + item.available_qty + ' ' + item.unit + ')');
    item.available_qty = available;
    // รับเข้าจากบริษัทที่ซ่อนไว้ = ใช้บริษัทนั้นอีก แสดงในรายชื่อกลับมา
    var sup = o.supplier && find(db.suppliers, function (s) { return s.name === str(o.supplier); });
    if (sup && sup.active === 0) sup.active = 1;
    db.movements.push({
      id: nextId(db.movements), created_at: o.stamp || (o.at ? atDate(o.at, ctx) : stamp(ctx.now)), item_id: item.id, type: o.type, qty: o.delta,
      available_after: available, request_no: o.request_no || '', note: str(o.note),
      supplier: str(o.supplier), expiry_date: str(o.expiry_date), delivery_no: str(o.delivery_no),
      price: o.type === 'receive' ? (o.price === undefined || str(o.price) === '' ? item.price || 0 : money(o.price, 'ราคาต่อหน่วย')) : 0,
      receive_kind: o.type === 'receive' && RECEIVE_KIND[o.receive_kind] ? o.receive_kind : '',
      by: str(ctx.user),
      temp_no: isTempDelivery(o.delivery_no) ? str(o.delivery_no) : '', filled_at: '', filled_by: '',
    });
  }

  // วันที่รับเข้าที่เลือกเอง (YYYY-MM-DD) + เวลาปัจจุบัน · ห้ามเป็นวันในอนาคต
  function receiveDate(v, ctx, label) {
    label = label || 'วันที่รับเข้า';
    var d = str(v);
    if (!d) return '';
    if (!realDate(d)) fail(label + 'ไม่ถูกต้อง (วว/ดด/ปปปป)');
    if (d > ymd(ctx.now)) fail(label + 'ต้องไม่เกินวันนี้');
    return d;
  }
  function atDate(d, ctx) { return d + stamp(ctx.now).slice(10); }

  function lines(db, requestId) {
    var m = indexOf(db.request_items, 'request_id');
    if (m) return (m[requestId] || []).filter(function (l) { return l.request_id === requestId; });
    return db.request_items.filter(function (l) { return l.request_id === requestId; });
  }
  // ยอดยกมาตอนตั้งระบบ / ใส่ไฟล์สต็อกใหม่ (ไม่นับเป็นการรับเข้าในรายงาน)
  var OPENING = 'ยอดยกมาเริ่มต้น';
  // ประเภทการรับเข้า: เจ้าหน้าที่เลือกเองได้ (receive_kind) · ไม่ได้เลือก = ดูจากหมายเหตุ
  // "ยอดยกมา…/ยกยอด…/ยกจากปี…" ที่ไม่มีเลขใบส่งของ = ยอดยกมา · "คืน…" = คืนของ · นอกนั้น = รับจากบริษัท
  var RECEIVE_KIND = { receipt: 'รับจากบริษัท (ตามใบส่งของ)', carry: 'ยอดยกมา (ไม่ได้รับจากบริษัท)', return: 'คืนของเข้าคลัง', void: 'ลงซ้ำ / ลงผิด (ไม่นับเป็นการรับ)' };
  function receiveKind(m) {
    if (m.type !== 'receive') return '';
    if (RECEIVE_KIND[m.receive_kind]) return m.receive_kind;
    var note = str(m.note);
    if (note === OPENING || (/ยกมา|ยกยอด|ยกจาก/.test(note) && !str(m.delivery_no))) return 'carry';
    if (/^คืน/.test(note)) return 'return';
    return 'receipt';
  }
  // ใบส่งของชั่วคราว: ของมาถึงแล้วแต่ยังไม่มีเลขใบส่งของ → ระบบตั้งเลข "ชั่วคราว-N" ให้ (นับเป็นการรับจากบริษัทตามปกติ)
  // ใส่เลขใบส่งของจริงภายหลัง (finalizeDelivery หรือแก้ล็อต) = กลายเป็นใบจริงทันที
  var TEMP_DN = 'ชั่วคราว-';
  // ไม่ได้กรอกเลขใบส่งของ (ว่าง หรือพิมพ์แค่ขีด / จุด)
  function noDeliveryNo(no) { return !/[^\s.\-–—_]/.test(str(no)); }
  function isTempDelivery(no) { return str(no).indexOf(TEMP_DN) === 0; }
  function nextTempDelivery(db) {
    var n = 0;
    db.movements.forEach(function (m) { if (isTempDelivery(m.delivery_no)) n = Math.max(n, Number(str(m.delivery_no).slice(TEMP_DN.length)) || 0); });
    return TEMP_DN + (n + 1);
  }
  // ใบชั่วคราวที่ยังไม่ได้ใส่เลขจริง (เก่าสุดอยู่บน) · lines = ล็อตในใบนั้น
  function tempDeliveries(db) {
    var docs = {};
    db.movements.forEach(function (m) {
      if (m.type !== 'receive' || !isTempDelivery(m.delivery_no)) return;
      var item = byId(db.items, m.item_id) || { code: '', name: '(ลบแล้ว)', unit: '' };
      var d = docs[m.delivery_no] || (docs[m.delivery_no] = { delivery_no: m.delivery_no, supplier: m.supplier, date: m.created_at, lines: [], value: 0 });
      if (m.created_at < d.date) d.date = m.created_at;
      if (!d.supplier) d.supplier = m.supplier;
      var price = movePrice(db, m);
      var v = Math.round(m.qty * price * 100) / 100;
      d.lines.push({ id: m.id, item_id: m.item_id, code: item.code, name: item.name, unit: item.unit, qty: m.qty, price: price, value: v });
      d.value = Math.round((d.value + v) * 100) / 100;
    });
    return Object.keys(docs).map(function (k) { return docs[k]; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
  }
  // ทะเบียนใบส่งของชั่วคราวทั้งหมด (ทั้งที่ยังไม่กรอกและกรอกเลขจริงแล้ว) แยกตามเลขชั่วคราว
  // status: pending = ยังไม่ได้กรอกเลขจริงเลย · partial = กรอกแล้วบางรายการ · done = กรอกครบ · ใบที่ยังไม่กรอกอยู่บน เก่าสุดก่อน
  function tempDeliveryLog(db) {
    var docs = {};
    db.movements.forEach(function (m) {
      if (m.type !== 'receive' || !m.temp_no) return;
      var item = byId(db.items, m.item_id) || { code: '', name: '(ลบแล้ว)', unit: '' };
      var d = docs[m.temp_no] || (docs[m.temp_no] = { temp_no: m.temp_no, supplier: m.supplier, date: m.created_at, by: m.by, lines: [], value: 0, pending: 0, filled: 0, real_nos: [], filled_at: '', filled_by: '' });
      if (m.created_at < d.date) d.date = m.created_at;
      if (!d.supplier) d.supplier = m.supplier;
      if (!d.by) d.by = m.by;
      var open = isTempDelivery(m.delivery_no) || !str(m.delivery_no);
      var price = movePrice(db, m);
      var v = Math.round(m.qty * price * 100) / 100;
      d.lines.push({ id: m.id, item_id: m.item_id, code: item.code, name: item.name, unit: item.unit, qty: m.qty, price: price, value: v,
        delivery_no: m.delivery_no, filled: !open, filled_at: m.filled_at, filled_by: m.filled_by });
      d.value = Math.round((d.value + v) * 100) / 100;
      if (open) d.pending++;
      else {
        d.filled++;
        if (d.real_nos.indexOf(m.delivery_no) < 0) d.real_nos.push(m.delivery_no);
        if (m.filled_at > d.filled_at) { d.filled_at = m.filled_at; d.filled_by = m.filled_by; }
      }
    });
    var rank = { pending: 0, partial: 1, done: 2 };
    return Object.keys(docs).map(function (k) {
      var d = docs[k];
      d.status = !d.filled ? 'pending' : d.pending ? 'partial' : 'done';
      // เลขชั่วคราวที่ยังใช้อยู่ (ใส่เลขจริงทั้งใบด้วยเลขนี้)
      d.open_no = d.pending ? find(d.lines, function (l) { return !l.filled; }).delivery_no : '';
      return d;
    }).sort(function (a, b) { return rank[a.status] - rank[b.status] || (a.status === 'done' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)); });
  }
  // พัสดุนี้ถูกใช้ที่ไหนบ้าง: อยู่ในใบเบิกกี่ใบ · รับจากบริษัทกี่ครั้ง
  // ไม่เคยใช้ = ลบถาวรได้ · เคยใช้ = ลบถาวรไม่ได้ (ใบเบิกเก่า งบแผนก และรายงานต้องใช้) ซ่อนแทน
  function itemUsage(db, id) {
    id = Number(id);
    var reqs = {};
    db.request_items.forEach(function (l) { if (l.item_id === id) reqs[l.request_id] = 1; });
    var receipts = db.movements.filter(function (m) { return m.item_id === id && isReceipt(m); }).length;
    var n = Object.keys(reqs).length;
    return { requests: n, receipts: receipts, deletable: !n && !receipts };
  }
  // ชื่อพัสดุที่คล้ายกับชื่อที่กำลังจะเพิ่ม (กันเพิ่มรายการซ้ำ): ตัดช่องว่าง/เครื่องหมาย เทียบตัวอักษรคู่ติดกัน
  // ชื่อเหมือนกัน = 1 · ชื่อหนึ่งอยู่ในอีกชื่อ (ยาวพอสมควร) = คล้าย · ตัวเลขต่างกัน (ขนาด/เบอร์) มักไม่ถึงเกณฑ์
  function nameKey(s) { return str(s).toLowerCase().replace(/[\s\-_.,()\[\]{}\/\\*"'`+:;#!?]/g, ''); }
  function nameScore(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    var short = a.length < b.length ? a : b, long = short === a ? b : a;
    var grams = function (s) { var g = {}; for (var i = 0; i < s.length - 1; i++) g[s.substr(i, 2)] = (g[s.substr(i, 2)] || 0) + 1; return g; };
    var A = grams(a), B = grams(b), na = 0, nb = 0, both = 0;
    Object.keys(A).forEach(function (k) { na += A[k]; if (B[k]) both += Math.min(A[k], B[k]); });
    Object.keys(B).forEach(function (k) { nb += B[k]; });
    var dice = na + nb ? (2 * both) / (na + nb) : 0;
    if (short.length >= 4 && long.indexOf(short) >= 0 && short.length / long.length >= 0.45) dice = Math.max(dice, 0.8);
    return dice;
  }
  function similarItems(db, name, excludeId, limit) {
    var key = nameKey(name);
    if (key.length < 3) return [];
    var skip = Number(excludeId || 0);
    return db.items.map(function (i) { return { item: i, score: i.id === skip ? 0 : nameScore(key, nameKey(i.name)) }; })
      .filter(function (x) { return x.score >= 0.75; })
      .sort(function (a, b) { return b.score - a.score || a.item.name.length - b.item.name.length; })
      .slice(0, limit || 5)
      .map(function (x) {
        var i = x.item;
        return { id: i.id, code: i.code, name: i.name, unit: i.unit, category: i.category, available_qty: i.available_qty, active: i.active, score: Math.round(x.score * 100) / 100 };
      });
  }
  // รับเข้าที่อาจลงซ้ำ: พัสดุเดียวกัน จำนวนเท่ากัน ห่างกันไม่เกิน days วัน (ดูวันที่รับเข้า) หรือเลขใบส่งของเดียวกัน
  // ไม่นับยอดยกมาเริ่มต้นและรายการที่ตั้งเป็น "ลงซ้ำ/ลงผิด" แล้ว · ล่าสุดอยู่บน
  function nearReceipts(db, p) {
    var id = Number(p.item_id), q = Number(p.qty), dn = str(p.delivery_no), days = p.days === undefined ? 3 : Number(p.days);
    var day = isDate(str(p.date)) ? str(p.date) : ymd(p.now || new Date());
    var t = new Date(day + 'T00:00:00').getTime();
    if (isTempDelivery(dn)) dn = '';
    return db.movements.filter(function (m) {
      if (m.type !== 'receive' || m.item_id !== id || m.note === OPENING || receiveKind(m) === 'void') return false;
      if (dn && str(m.delivery_no) === dn) return true;
      var gap = Math.abs(new Date(m.created_at.slice(0, 10) + 'T00:00:00').getTime() - t) / 864e5;
      return m.qty === q && gap <= days;
    }).sort(function (a, b) { return b.created_at.localeCompare(a.created_at) || b.id - a.id; }).slice(0, 5);
  }

  // รับเข้าจริงจากบริษัท: ใช้ในรายงานรับเข้า หน้าบริษัท และช่อง "รับ" ของรายงานบัญชีวัสดุ
  function isReceipt(m) { return receiveKind(m) === 'receipt'; }
  // มูลค่ารับเข้าของรายการ: ราคาของล็อตนั้น (ไม่ได้ใส่ = ราคาปัจจุบันของพัสดุ)
  function movePrice(db, m) {
    if (m.price > 0) return m.price;
    var item = byId(db.items, m.item_id);
    return item ? item.price || 0 : 0;
  }

  var MASTERS = { departments: 1, categories: 1, suppliers: 1, units: 1, locations: 1 };
  var ADMIN_ACTIONS = ['checkPin', 'saveItem', 'stock', 'addMaster', 'removeMaster', 'deleteRequest', 'saveSupplier', 'deleteSupplier', 'setStock', 'editRequest', 'addBudget', 'setBudgets', 'removeBudget', 'receiveBatch', 'editReceipt', 'finalizeDelivery', 'deleteItem', 'setPacks', 'convertToPieces', 'markReceived', 'mergeRequests', 'saveDepartment', 'setStage', 'markPrinted', 'markArrived'];

  // ข้อมูลล็อตที่รับเข้า (ไม่บังคับ): บริษัท วันหมดอายุ เลขใบส่งของ
  function lot(p) {
    var expiry = str(p.expiry_date);
    if (expiry && !realDate(expiry)) fail('วันหมดอายุไม่ถูกต้อง (วว/ดด/ปปปป)');
    return { supplier: str(p.supplier), expiry_date: expiry, delivery_no: str(p.delivery_no) };
  }
  function withLot(o, p) { var l = lot(p); o.supplier = l.supplier; o.expiry_date = l.expiry_date; o.delivery_no = l.delivery_no; return o; }

  function masterTable(t) {
    if (!t) return 'departments'; // เว็บเวอร์ชันก่อนไม่ส่งชื่อตารางมาเมื่อเพิ่มแผนก
    return MASTERS[t] ? t : fail('ไม่รู้จักรายการ ' + t);
  }

  // ชื่อ-นามสกุลภาษาไทย (เว้นวรรค จุด ขีด วงเล็บได้ เช่น นพ. สมชาย ณ อยุธยา)
  function thaiName(v, label) {
    var s = req(v, label).replace(/\s+/g, ' ');
    if (!/[\u0E01-\u0E2E]/.test(s) || !/^[\u0E00-\u0E7F .\-()]+$/.test(s)) fail(label + ' ต้องเป็นภาษาไทย');
    return s;
  }
  // ผู้เบิก: เว็บใหม่ส่งชื่อ/นามสกุลแยกช่อง (ต้องเป็นภาษาไทย) · เว็บเวอร์ชันก่อนส่ง borrower_name ช่องเดียว
  function borrowerName(p) {
    if (p.first_name === undefined && p.last_name === undefined) return req(p.borrower_name, 'ชื่อผู้เบิก');
    return thaiName(p.first_name, 'ชื่อผู้เบิก') + ' ' + thaiName(p.last_name, 'นามสกุลผู้เบิก');
  }
  function headName(p, need) {
    if (str(p.head_name) === '') return need ? fail('กรุณากรอกชื่อหัวหน้าแผนก') : '';
    return thaiName(p.head_name, 'ชื่อหัวหน้าแผนก');
  }
  function splitNos(v) { return str(v).split(/[,\s]+/).filter(Boolean); }
  // ใบเบิกตาม { ids } หรือ { id } (คำสั่งของเจ้าหน้าที่ที่ทำได้หลายใบพร้อมกัน)
  function requestsOf(db, p) {
    return (p.ids || [p.id]).map(Number).map(function (id) { return byId(db.requests, id) || fail('ไม่พบใบเบิกนี้ (อาจถูกลบไปแล้ว)'); });
  }
  // รหัสลับของใบเบิก: a–z 0–9 ยาว 12 ตัว (สั้นเพื่อให้ตั๋ว QR จุดใหญ่ สแกนง่าย) · Apps Script ส่ง ctx.token จาก Utilities.getUuid มาให้
  function randomToken() {
    var abc = 'abcdefghijklmnopqrstuvwxyz0123456789', out = '';
    for (var i = 0; i < 12; i++) out += abc.charAt(Math.floor(Math.random() * abc.length));
    return out;
  }
  // เลขที่ใบเบิกถัดไป เช่น WD69-001 = WD + ปี พ.ศ. 2 หลัก + ลำดับในปีนั้น (เกิน 999 เป็น 4 หลักอัตโนมัติ)
  // 1) ใช้เลขที่ว่างจากการรวมใบเบิกก่อน (เลขน้อยสุดก่อน) 2) หมดแล้วจึงรันเลขถัดจากเลขสูงสุด
  // เลขของใบที่ถูกลบยังอยู่ในประวัติสต็อก จึงไม่ถูกนำกลับมาใช้ (เลขบน PDF ที่ออกไปแล้วไม่ชนกัน)
  function nextRequestNo(db, now) {
    var prefix = 'WD' + String(now.getFullYear() + 543).slice(2) + '-';
    var used = {}, seq = 0;
    db.requests.concat(db.movements).forEach(function (r) {
      var no = str(r.request_no);
      if (no.indexOf(prefix) !== 0) return;
      used[no] = true;
      seq = Math.max(seq, Number(no.slice(prefix.length)) || 0);
    });
    var free = [];
    db.requests.forEach(function (r) {
      splitNos(r.merged_from).forEach(function (no) {
        if (no.indexOf(prefix) === 0 && !used[no] && Number(no.slice(prefix.length)) > 0) free.push(Number(no.slice(prefix.length)));
      });
    });
    var n = free.length ? Math.min.apply(null, free) : seq + 1;
    return prefix + (n < 1000 ? ('00' + n).slice(-3) : String(n));
  }

  var actions = {
    checkPin: function () { return true; },
    findTickets: function (db, p, ctx) { return findTickets(db, p, ctx.now); },

    // ส่งใบเบิก: ตัดสต็อกทันที ไม่ต้องรออนุมัติ เบิกได้แม้ของหมด (ยอดติดลบ)
    createRequest: function (db, p, ctx) {
      var name = borrowerName(p);
      var dept = req(p.department, 'แผนก');
      var deptRow = find(db.departments, function (d) { return d.name === dept; }) || fail('กรุณาเลือกแผนกจากรายการ');
      // ชื่อหัวหน้าแผนก: ระบบใส่ให้จากหน้าตั้งค่าแผนก (ผู้เบิกไม่ต้องกรอก) · ยังไม่ได้ตั้ง = ใช้ชื่อที่ส่งมา (เว็บเวอร์ชันก่อน) หรือว่าง
      var head = deptRow.head_name || headName(p, false);
      var position = deptRow.head_name ? str(deptRow.head_position) : '';
      if (!p.items || !p.items.length) fail('กรุณาเลือกพัสดุอย่างน้อย 1 รายการ');
      var merged = {};
      p.items.forEach(function (l) {
        var id = int(l.item_id, 'รหัสพัสดุ', 1);
        merged[id] = (merged[id] || 0) + int(l.qty, 'จำนวน', 1);
      });
      Object.keys(merged).forEach(function (id) {
        var item = byId(db.items, id);
        if (!item || !item.active) fail('มีพัสดุที่ไม่พบหรือถูกปิดใช้งาน');
      });
      // เจ้าหน้าที่ลงใบเบิกย้อนหลังได้ (date = วันที่เบิกจริง) · เลขที่ใบเบิกตามปีของวันที่นั้น · ผู้เบิกทั่วไปส่ง date มาไม่มีผล
      var day = ctx.isAdmin ? receiveDate(p.date, ctx, 'วันที่เบิก') : '';
      var at = day ? atDate(day, ctx) : stamp(ctx.now);
      var r = {
        id: nextId(db.requests), request_no: nextRequestNo(db, day ? new Date(day + 'T12:00:00') : ctx.now), borrower_name: name, phone: str(p.phone),
        department: dept, purpose: str(p.purpose), status: 'issued', created_at: at, note: str(p.note), edited_at: '', received_at: '',
        head_name: head, merged_from: '', head_position: position, received_by: '', edited_by: '', recorded_by: ctx.isAdmin ? str(ctx.user) : '',
        token: str(ctx.token) || randomToken(), prep: '', prep_at: '', prep_by: '', printed_at: '', arrived_at: '',
      };
      db.requests.push(r);
      Object.keys(merged).forEach(function (id) {
        var q = merged[id];
        var it = byId(db.items, id);
        db.request_items.push({ request_id: r.id, item_id: Number(id), qty: q, price: it.price || 0, short_qty: shortOf(it.available_qty, q) });
        moveStock(db, ctx, { item_id: id, type: 'withdraw', delta: -q, request_no: r.request_no, allowNegative: true, stamp: at });
      });
      return r.id;
    },

    // เพิ่มพัสดุใหม่: ไม่ส่งรหัสมา = ระบบตั้งรหัสถัดไปให้เอง
    saveItem: function (db, p, ctx) {
      var code = str(p.code) || (p.id ? req(p.code, 'รหัสพัสดุ') : nextItemCode(db.items));
      var dup = find(db.items, function (i) { return i.code === code && i.id !== Number(p.id || 0); });
      if (dup) fail('รหัสพัสดุนี้มีอยู่แล้ว');
      var fields = {
        code: code, name: req(p.name, 'ชื่อพัสดุ'), category: str(p.category), unit: str(p.unit) || 'ชิ้น',
        min_qty: int(p.min_qty || 0, 'จุดสั่งซื้อขั้นต่ำ'), location: str(p.location), active: p.active === false ? 0 : 1,
        price: money(p.price, 'ราคาต่อหน่วย'),
      };
      // ส่งขนาดบรรจุมาเท่านั้นจึงแก้ (เว็บเวอร์ชันก่อนไม่ส่ง = คงค่าเดิม)
      if (p.pack_qty !== undefined) { var pk = packFields(p); fields.pack_qty = pk.pack_qty; fields.pack_unit = pk.pack_unit; }
      // หน่วยนับ / สถานที่เก็บใหม่ เพิ่มลงรายการตัวเลือกให้ด้วย
      addNames(db, 'units', [fields.unit]);
      addNames(db, 'locations', [fields.location]);
      var item;
      if (p.id) {
        item = byId(db.items, p.id) || fail('ไม่พบรายการพัสดุ');
        Object.keys(fields).forEach(function (k) { item[k] = fields[k]; });
        // แก้ยอดคงเหลือได้จากฟอร์มแก้ไขพัสดุ (บันทึกเป็น "ปรับปรุงยอด" ในประวัติสต็อก)
        if (str(p.available_qty) !== '') {
          var diff = int(p.available_qty, 'จำนวนคงเหลือ', -1e9) - item.available_qty;
          if (diff) moveStock(db, ctx, { item_id: item.id, type: 'adjust', delta: diff, allowNegative: true, note: str(p.adjust_note) || 'แก้ไขยอดคงเหลือ' });
        }
      } else {
        item = fields;
        if (item.pack_qty === undefined) { var g = guessPack(item); item.pack_qty = g ? g.qty : ''; item.pack_unit = g ? g.unit : ''; }
        item.id = nextId(db.items);
        item.available_qty = 0;
        db.items.push(item);
        var qty = int(p.initial_qty || 0, 'จำนวนเริ่มต้น');
        if (qty) moveStock(db, ctx, withLot({ item_id: item.id, type: 'receive', delta: qty, note: str(p.note) || 'รับเข้าครั้งแรก', price: p.receive_price, at: receiveDate(p.date, ctx) }, p));
        else lot(p);
      }
      return item.id;
    },

    // type: receive (รับเข้า) | lost (ตัดชำรุด) | adjust (ระบุยอดที่นับได้จริง)
    stock: function (db, p, ctx) {
      var item = byId(db.items, p.item_id) || fail('ไม่พบรายการพัสดุ');
      var q;
      if (p.type === 'receive') {
        q = int(p.qty, 'จำนวน', 1);
        moveStock(db, ctx, withLot({ item_id: item.id, type: 'receive', delta: q, note: p.note, price: p.price, at: receiveDate(p.date, ctx), receive_kind: p.receive_kind }, p));
      } else if (p.type === 'lost') {
        q = int(p.qty, 'จำนวน', 1);
        // ตัดชำรุดได้เกินยอดในระบบ (ยอดติดลบ = ต้องตรวจนับ/รับเข้าเพิ่ม)
        moveStock(db, ctx, { item_id: item.id, type: 'lost', delta: -q, note: p.note, allowNegative: true });
      } else if (p.type === 'adjust') {
        var diff = int(p.counted_qty, 'ยอดที่นับได้', -1e9) - item.available_qty;
        if (diff) moveStock(db, ctx, { item_id: item.id, type: 'adjust', delta: diff, allowNegative: true, note: p.note || 'ปรับยอดตามการตรวจนับ' });
      } else {
        fail('ประเภทการปรับสต็อกไม่ถูกต้อง');
      }
      return item.id;
    },

    // เจ้าหน้าที่เปลี่ยนขั้นการจัดของ: preparing = กำลังจัด · ready = พร้อมรับ · '' = ยกเลิก (กลับเป็นยังไม่จัด)
    setStage: function (db, p, ctx) {
      var stage = str(p.stage);
      if (['', 'preparing', 'ready'].indexOf(stage) < 0) fail('สถานะไม่ถูกต้อง');
      var rs = requestsOf(db, p);
      rs.forEach(function (r) { r.prep = stage; r.prep_at = stage ? stamp(ctx.now) : ''; r.prep_by = stage ? str(ctx.user) : ''; });
      return rs.length;
    },

    // เครื่องพิมพ์ในห้องพัสดุพิมพ์ใบเบิกแล้ว · printed = false = ล้าง (ให้กลับเข้าคิวพิมพ์)
    markPrinted: function (db, p, ctx) {
      var rs = requestsOf(db, p);
      rs.forEach(function (r) { if (p.printed === false) r.printed_at = ''; else if (!r.printed_at) r.printed_at = stamp(ctx.now); });
      return rs.length;
    },

    // ผู้เบิกสแกนตั๋วที่เคาน์เตอร์ (เครื่องพิมพ์ใบเบิกในห้องพัสดุ): จำเวลาที่มาถึงครั้งแรก และนับว่าพิมพ์ใบแล้ว
    markArrived: function (db, p, ctx) {
      var r = byId(db.requests, p.id) || fail('ไม่พบใบเบิกนี้ (อาจถูกลบไปแล้ว)');
      if (r.received_at) fail('ใบเบิก ' + r.request_no + ' รับของไปแล้วเมื่อ ' + thaiStamp(r.received_at));
      var at = stamp(ctx.now);
      if (!r.arrived_at) r.arrived_at = at;
      if (!r.printed_at) r.printed_at = at;
      return r.id;
    },

    // เจ้าหน้าที่ติ๊ก/ยกเลิกเครื่องหมาย "รับของ/เซ็นเอกสารแล้ว" ของใบเบิก · ids = หลายใบพร้อมกันได้
    markReceived: function (db, p, ctx) {
      var rs = requestsOf(db, p);
      var at = p.received === false ? '' : stamp(ctx.now);
      rs.forEach(function (r) {
        if (!at) { r.received_at = ''; r.received_by = ''; } else if (!r.received_at) { r.received_at = at; r.received_by = str(ctx.user); }
      });
      return rs.length;
    },

    // รับเข้าหลายรายการตามใบส่งของ 1 ใบ: บริษัท เลขใบส่งของ วันที่รับ ใช้ร่วมกัน · items = [{ item_id, qty, price, expiry_date }]
    // set_price = ตั้งราคาต่อหน่วยของพัสดุเป็นราคาล็อตนี้ด้วย
    receiveBatch: function (db, p, ctx) {
      if (!p.items || !p.items.length) fail('กรุณาเพิ่มพัสดุอย่างน้อย 1 รายการ');
      var at = receiveDate(p.date, ctx);
      // temp = ใบส่งของชั่วคราว: ระบบตั้งเลขให้ ใส่เลขจริงภายหลัง
      var head = { supplier: p.supplier, delivery_no: p.temp ? nextTempDelivery(db) : p.delivery_no };
      lot(head);
      var rows = p.items.map(function (x) {
        var item = byId(db.items, x.item_id) || fail('ไม่พบรายการพัสดุ');
        var price = str(x.price) === '' ? '' : money(x.price, 'ราคาต่อหน่วยของ "' + item.name + '"');
        lot({ expiry_date: x.expiry_date });
        return { item: item, qty: int(x.qty, 'จำนวนของ "' + item.name + '"', 1), price: price, expiry_date: str(x.expiry_date) };
      });
      rows.forEach(function (r) {
        moveStock(db, ctx, withLot({ item_id: r.item.id, type: 'receive', delta: r.qty, note: p.note, price: r.price, at: at },
          { supplier: head.supplier, delivery_no: head.delivery_no, expiry_date: r.expiry_date }));
        if (p.set_price && r.price !== '' && r.price > 0) r.item.price = r.price;
      });
      return p.temp ? { count: rows.length, delivery_no: head.delivery_no } : rows.length;
    },

    // ใส่เลขใบส่งของจริงให้ใบชั่วคราว (from) ทุกรายการในใบ → กลายเป็นใบจริง · supplier = แก้บริษัทพร้อมกันได้
    finalizeDelivery: function (db, p, ctx) {
      var from = str(p.from);
      if (!isTempDelivery(from)) fail('ใบนี้ไม่ใช่ใบส่งของชั่วคราว');
      var no = str(p.delivery_no);
      if (!no) fail('กรุณาใส่เลขใบส่งของจริง');
      if (isTempDelivery(no)) fail('กรุณาใส่เลขใบส่งของจริงตามเอกสารของบริษัท');
      var ms = db.movements.filter(function (m) { return m.type === 'receive' && m.delivery_no === from; });
      if (!ms.length) fail('ไม่พบใบส่งของชั่วคราว ' + from + ' (อาจใส่เลขจริงไปแล้ว)');
      var at = stamp(ctx.now);
      ms.forEach(function (m) {
        if (!m.temp_no) m.temp_no = from;
        m.delivery_no = no;
        m.filled_at = at;
        m.filled_by = str(ctx.user);
        if (p.supplier !== undefined) m.supplier = str(p.supplier);
      });
      return ms.length;
    },

    // แก้ข้อมูลล็อตที่รับเข้าแล้ว: ราคาต่อหน่วยของล็อต วันที่รับ วันหมดอายุ บริษัท เลขใบส่งของ (จำนวนแก้ด้วย "แก้ยอด / ตรวจนับ")
    editReceipt: function (db, p, ctx) {
      var m = byId(db.movements, p.id) || fail('ไม่พบรายการรับเข้านี้');
      if (m.type !== 'receive') fail('แก้ได้เฉพาะรายการรับเข้า');
      var l = lot(p);
      if (str(p.price) !== '') m.price = money(p.price, 'ราคาต่อหน่วย');
      var d = receiveDate(p.date, ctx);
      if (d) m.created_at = d + (m.created_at.slice(10) || ' 00:00:00');
      m.supplier = l.supplier;
      m.expiry_date = l.expiry_date;
      // ล็อตของใบชั่วคราว: ใส่เลขจริงทีละล็อต = ล็อตนี้กรอกแล้ว (คงเลขชั่วคราวเดิมไว้ใน temp_no)
      if (isTempDelivery(m.delivery_no) && !m.temp_no) m.temp_no = m.delivery_no;
      if (isTempDelivery(l.delivery_no) && !m.temp_no) m.temp_no = l.delivery_no;
      if (m.temp_no && isTempDelivery(m.delivery_no) && !isTempDelivery(l.delivery_no) && l.delivery_no) { m.filled_at = stamp(ctx.now); m.filled_by = str(ctx.user); }
      if (isTempDelivery(l.delivery_no)) { m.filled_at = ''; m.filled_by = ''; }
      m.delivery_no = l.delivery_no;
      if (p.note !== undefined) m.note = str(p.note);
      if (p.receive_kind !== undefined) m.receive_kind = RECEIVE_KIND[p.receive_kind] ? p.receive_kind : '';
      var item = byId(db.items, m.item_id);
      if (p.set_price && item && m.price > 0) item.price = m.price;
      return m.id;
    },

    // ตั้งขนาดบรรจุหลายรายการพร้อมกัน: items = [{ item_id, pack_qty, pack_unit }] (pack_qty 0 = ไม่มีขนาดบรรจุ)
    setPacks: function (db, p) {
      if (!p.items || !p.items.length) fail('ยังไม่ได้ใส่ขนาดบรรจุรายการใด');
      var rows = p.items.map(function (x) {
        var item = byId(db.items, x.item_id) || fail('ไม่พบรายการพัสดุ');
        return { item: item, pk: packFields(x) };
      });
      rows.forEach(function (r) { r.item.pack_qty = r.pk.pack_qty; r.item.pack_unit = r.pk.pack_unit; });
      return rows.length;
    },

    // เปลี่ยนพัสดุให้นับเป็นหน่วยย่อยทั้งรายการ (เช่น กล่อง → ชิ้น ×100): ยอดคงเหลือ จุดสั่งซื้อ ประวัติสต็อก และใบเบิกเดิมคูณตาม
    // ราคาต่อหน่วย (พัสดุ ล็อตที่รับ และราคาในใบเบิก) หารตาม · บันทึกในประวัติสต็อกว่าเปลี่ยนหน่วยนับเมื่อไร
    convertToPieces: function (db, p, ctx) {
      var item = byId(db.items, p.item_id) || fail('ไม่พบรายการพัสดุ');
      var n = item.pack_qty;
      if (!(n > 1)) fail('ต้องตั้งขนาดบรรจุมากกว่า 1 ก่อน (เช่น 1 กล่อง = 100 ชิ้น)');
      var from = item.unit, to = item.pack_unit || 'ชิ้น';
      var per = function (v) { return Math.round((v / n) * 100) / 100; };
      item.available_qty *= n;
      item.min_qty *= n;
      item.price = per(item.price || 0);
      db.movements.forEach(function (m) {
        if (m.item_id !== item.id) return;
        m.qty *= n; m.available_after *= n;
        if (m.price > 0) m.price = per(m.price);
      });
      db.request_items.forEach(function (l) {
        if (l.item_id !== item.id) return;
        l.qty *= n;
        if (l.price > 0) l.price = per(l.price);
      });
      item.unit = to;
      item.pack_qty = 0;
      item.pack_unit = '';
      addNames(db, 'units', [to]);
      moveStock(db, ctx, { item_id: item.id, type: 'adjust', delta: 0, allowNegative: true, note: 'เปลี่ยนหน่วยนับ ' + from + ' → ' + to + ' (1 ' + from + ' = ' + n + ' ' + to + ')' });
      return item.id;
    },

    // ลบใบเบิก (เจ้าหน้าที่): restock = คืนจำนวนพัสดุในใบนั้นเข้าสต็อก (บันทึกในประวัติสต็อกว่า "คืนจากใบเบิกที่ลบ")
    // แก้ใบเบิก (เจ้าหน้าที่): ชื่อ แผนก หมายเหตุ และรายการ items = [{ item_id, qty }] (ไม่อยู่ในรายการ = ลบออก)
    // เพิ่มจำนวน = ตัดสต็อกเพิ่ม · ลดจำนวน/ลบรายการ = คืนเข้าสต็อก · รายการเดิมคงราคา ณ วันที่เบิก รายการใหม่ใช้ราคาปัจจุบัน
    editRequest: function (db, p, ctx) {
      var r = byId(db.requests, p.id) || fail('ไม่พบใบเบิกนี้ (อาจถูกลบไปแล้ว)');
      var name = borrowerName(p);
      var head = p.head_name === undefined ? r.head_name : headName(p, false);
      var position = p.head_position === undefined ? r.head_position : str(p.head_position);
      var dept = req(p.department, 'แผนก');
      if (dept !== r.department && !find(db.departments, function (d) { return d.name === dept; })) fail('กรุณาเลือกแผนกจากรายการ');
      if (!p.items || !p.items.length) fail('ใบเบิกต้องมีพัสดุอย่างน้อย 1 รายการ (ถ้าต้องการยกเลิกทั้งใบ ให้ลบใบเบิก)');
      var want = {};
      p.items.forEach(function (l) {
        var id = int(l.item_id, 'รหัสพัสดุ', 1);
        want[id] = (want[id] || 0) + int(l.qty, 'จำนวน', 1);
      });
      var old = {};
      lines(db, r.id).forEach(function (l) { old[l.item_id] = l; });
      Object.keys(want).forEach(function (id) {
        if (!old[id] && !byId(db.items, id)) fail('มีพัสดุที่ไม่พบในระบบ');
      });
      var tag = 'แก้ไขใบเบิก ' + r.request_no;
      // ใบเบิกของวันก่อน (เช่น เพิ่มพัสดุที่เพิ่งเข้าระบบลงใบเดิมย้อนหลัง): ตัด/คืนสต็อกลงวันที่ของใบนั้น รายงานรายเดือนนับในเดือนของใบ
      var when = r.created_at.slice(0, 10) < ymd(ctx.now) ? r.created_at : '';
      // คืนสต็อกของที่ลด/ลบออก และตัดสต็อกของที่เพิ่ม
      var ids = Object.keys(old).concat(Object.keys(want).filter(function (id) { return !old[id]; }));
      var short = {};
      ids.forEach(function (id) {
        var before = old[id] ? old[id].qty : 0;
        var after = want[id] || 0;
        var d = after - before;
        var item = byId(db.items, id);
        // ส่วนที่ติดลบ: เพิ่มจำนวน = นับส่วนที่เกินยอดคงเหลือเพิ่ม · ลดจำนวน = หักส่วนที่ติดลบออกก่อน
        var s = old[id] ? Number(old[id].short_qty) || 0 : 0;
        short[id] = Math.min(after, d > 0 ? s + (item ? shortOf(item.available_qty, d) : 0) : Math.max(0, s + d));
        if (!d || !item) return;
        if (d > 0) moveStock(db, ctx, { item_id: id, type: 'withdraw', delta: -d, request_no: r.request_no, allowNegative: true, note: tag, stamp: when });
        else moveStock(db, ctx, { item_id: id, type: 'cancel', delta: -d, request_no: r.request_no, note: tag, stamp: when });
      });
      db.request_items = db.request_items.filter(function (l) { return l.request_id !== r.id || want[l.item_id]; });
      Object.keys(want).forEach(function (id) {
        if (old[id]) { old[id].qty = want[id]; old[id].short_qty = short[id]; }
        else db.request_items.push({ request_id: r.id, item_id: Number(id), qty: want[id], price: byId(db.items, id).price || 0, short_qty: short[id] });
      });
      r.borrower_name = name;
      r.head_name = head;
      r.head_position = head ? position : '';
      r.department = dept;
      r.note = str(p.note);
      r.edited_at = stamp(ctx.now);
      r.edited_by = str(ctx.user);
      return r.id;
    },

    // รวมใบเบิก (เจ้าหน้าที่): ย้ายรายการของใบ ids มารวมในใบหลัก id (คงเลขที่และวันที่ของใบหลัก) แล้วลบใบเดิมออก
    // ประวัติสต็อกของใบเดิมเปลี่ยนเป็นเลขที่ใบหลัก (หมายเหตุบอกเลขเดิม) · พัสดุซ้ำหลายใบใช้จำนวนจากใบเดียว ส่วนที่เหลือคืนเข้าสต็อก
    // เลขที่ของใบเดิมว่างลง (เก็บไว้ใน merged_from) ใบเบิกใหม่ได้เลขเหล่านี้ก่อนรันเลขถัดไป
    // รวมได้เฉพาะแผนกเดียวกันและปีงบประมาณเดียวกัน
    mergeRequests: function (db, p, ctx) {
      var r = byId(db.requests, p.id) || fail('ไม่พบใบเบิกหลัก (อาจถูกลบไปแล้ว)');
      var seen = {};
      seen[r.id] = true;
      var src = (p.ids || []).map(Number).filter(function (id) { if (seen[id]) return false; seen[id] = true; return true; })
        .map(function (id) { return byId(db.requests, id) || fail('ไม่พบใบเบิกที่จะรวม (อาจถูกลบไปแล้ว)'); });
      if (!src.length) fail('กรุณาเลือกใบเบิกที่จะรวมอย่างน้อย 1 ใบ');
      src.forEach(function (x) {
        if (x.department !== r.department) fail('รวมได้เฉพาะใบเบิกของแผนกเดียวกัน (' + x.request_no + ' เป็นของแผนก ' + x.department + ')');
        if (fiscalYear(x.created_at) !== fiscalYear(r.created_at)) fail('รวมได้เฉพาะใบเบิกในปีงบประมาณเดียวกัน (' + x.request_no + ')');
      });
      // พัสดุแต่ละรายการ: ใบไหนมีบ้าง (ใบหลักก่อน แล้วตามลำดับที่เลือก)
      var have = {}, order = [];
      [r].concat(src).forEach(function (x) {
        lines(db, x.id).forEach(function (l) {
          if (!have[l.item_id]) { have[l.item_id] = []; order.push(l.item_id); }
          have[l.item_id].push({ req: x, line: l });
        });
      });
      var gone = {}, nos = splitNos(r.merged_from), map = {};
      src.forEach(function (x) {
        gone[x.id] = true;
        map[x.request_no] = true;
        nos = nos.concat([x.request_no], splitNos(x.merged_from));
        if (!r.head_name && x.head_name) { r.head_name = x.head_name; r.head_position = x.head_position; }
      });
      db.movements.forEach(function (m) {
        if (!map[m.request_no]) return;
        m.note = (m.note ? m.note + ' · ' : '') + 'รวมเข้าใบ ' + r.request_no + ' (เดิม ' + m.request_no + ')';
        m.request_no = r.request_no;
      });
      // พัสดุซ้ำหลายใบ: ใช้จำนวนจากใบเดียว (keep = { item_id: id ใบเบิกที่เลือก } ไม่ระบุ = ใบหลัก/ใบแรกที่มี)
      // จำนวนในใบอื่นของพัสดุนั้นไม่นับ คืนเข้าสต็อก (บันทึกในประวัติสต็อก)
      var keep = p.keep || {}, out = [];
      order.forEach(function (id) {
        var list = have[id];
        var pick = find(list, function (c) { return c.req.id === Number(keep[id]); }) || list[0];
        out.push({ request_id: r.id, item_id: id, qty: pick.line.qty, price: pick.line.price, short_qty: Number(pick.line.short_qty) || 0 });
        list.forEach(function (c) {
          if (c === pick || !byId(db.items, id)) return;
          moveStock(db, ctx, { item_id: id, type: 'cancel', delta: c.line.qty, request_no: r.request_no,
            note: 'รวมใบเบิก ' + r.request_no + ': พัสดุซ้ำ ใช้จำนวนจากใบ ' + pick.req.request_no + ' คืนจำนวนจากใบ ' + c.req.request_no });
        });
      });
      db.request_items = db.request_items.filter(function (l) { return !gone[l.request_id] && l.request_id !== r.id; }).concat(out);
      db.requests = db.requests.filter(function (x) { return !gone[x.id]; });
      var notes = [r.note].concat(src.map(function (x) { return x.note; })).filter(Boolean);
      r.note = notes.filter(function (n, i) { return notes.indexOf(n) === i; }).join(' / ');
      var all = [r].concat(src);
      r.received_at = all.every(function (x) { return x.received_at; }) ? all.map(function (x) { return x.received_at; }).sort().pop() : '';
      var uniq = {};
      r.merged_from = nos.filter(function (n) { if (uniq[n] || n === r.request_no) return false; uniq[n] = true; return true; }).sort().join(', ');
      r.edited_at = stamp(ctx.now);
      r.edited_by = str(ctx.user);
      return r.id;
    },

    // ลบพัสดุ: ไม่เคยถูกเบิก/รับจากบริษัท = ลบถาวร (รวมประวัติยอดยกมา/ตรวจนับของรายการนั้น)
    // เคยใช้แล้ว = ซ่อน (ปิดใช้งาน) แทน ใบเบิกเก่าและรายงานยังถูกต้อง · เปิดกลับได้ที่ แก้ไข → เปิดใช้งาน
    deleteItem: function (db, p) {
      var item = byId(db.items, p.id) || fail('ไม่พบรายการพัสดุ (อาจถูกลบไปแล้ว)');
      var u = itemUsage(db, item.id);
      if (!u.deletable) { item.active = 0; return { hidden: true, requests: u.requests, receipts: u.receipts }; }
      db.items = db.items.filter(function (i) { return i !== item; });
      db.movements = db.movements.filter(function (m) { return m.item_id !== item.id; });
      return { deleted: true };
    },

    // ลบบริษัท: ไม่มีประวัติรับเข้า = ลบออกจากรายชื่อ · มีประวัติ = ซ่อน (ประวัติและยอดซื้อยังอยู่ครบ)
    // move_to = ย้ายประวัติรับเข้าทั้งหมดไปเป็นของบริษัทอื่น (เช่น ชื่อซ้ำ/พิมพ์ผิด) แล้วลบชื่อนี้ทิ้ง
    deleteSupplier: function (db, p) {
      var name = req(p.name, 'ชื่อบริษัท');
      var row = find(db.suppliers, function (s) { return s.name === name; });
      var used = db.movements.filter(function (m) { return m.supplier === name; });
      if (!row && !used.length) fail('ไม่พบบริษัทนี้ (อาจถูกลบไปแล้ว)');
      var to = str(p.move_to);
      if (to) {
        if (to === name) fail('เลือกบริษัทอื่นที่จะย้ายประวัติไป');
        var dest = find(db.suppliers, function (s) { return s.name === to; }) || fail('ไม่พบบริษัท "' + to + '" ในรายชื่อ');
        used.forEach(function (m) { m.supplier = to; });
        dest.active = 1;
        db.suppliers = db.suppliers.filter(function (s) { return s.name !== name; });
        return { moved: used.length, to: to };
      }
      if (used.length) {
        if (!row) { row = { name: name, contact: '', phone: '', email: '', note: '' }; db.suppliers.push(row); }
        row.active = 0;
        return { hidden: true, receipts: used.length };
      }
      db.suppliers = db.suppliers.filter(function (s) { return s.name !== name; });
      return { deleted: true };
    },

    deleteRequest: function (db, p, ctx) {
      var r = byId(db.requests, p.id) || fail('ไม่พบใบเบิกนี้ (อาจถูกลบไปแล้ว)');
      if (p.restock) {
        lines(db, r.id).forEach(function (l) {
          if (byId(db.items, l.item_id)) moveStock(db, ctx, { item_id: l.item_id, type: 'cancel', delta: l.qty, request_no: r.request_no, note: 'ลบใบเบิก ' + r.request_no });
        });
      }
      db.requests = db.requests.filter(function (x) { return x.id !== r.id; });
      db.request_items = db.request_items.filter(function (l) { return l.request_id !== r.id; });
      return r.request_no;
    },

    // table: departments (แผนก) | categories (หมวดหมู่) | suppliers (บริษัท) | units (หน่วยนับ) | locations (สถานที่เก็บ)
    addMaster: function (db, p) {
      var key = masterTable(p.table);
      var name = req(p.name, 'ชื่อ');
      var had = find(db[key], function (r) { return r.name === name; });
      if (had && had.active === 0) { had.active = 1; return name; } // บริษัทที่ซ่อนไว้ เพิ่มชื่อเดิมอีก = แสดงกลับมา
      if (had) fail('มีชื่อนี้อยู่แล้ว');
      db[key].push(key === 'departments' ? { name: name, full_name: str(p.full_name), head_name: headName(p, false), head_position: str(p.head_position) } : { name: name });
      return name;
    },

    // แก้ข้อมูลแผนก (เจ้าหน้าที่): ชื่อเต็ม ชื่อหัวหน้าแผนก (ว่าง = ยังไม่ตั้ง) และตำแหน่งของหัวหน้า · ใบเบิกเดิมคงชื่อ/ตำแหน่งตอนที่เบิก
    // position_all = ใช้ตำแหน่งนี้กับทุกแผนกที่ยังไม่ได้ตั้งตำแหน่งด้วย
    saveDepartment: function (db, p) {
      var d = find(db.departments, function (x) { return x.name === str(p.name); }) || fail('ไม่พบแผนกนี้');
      if (p.full_name !== undefined) d.full_name = str(p.full_name);
      if (p.head_name !== undefined) d.head_name = headName(p, false);
      if (p.head_position !== undefined) {
        d.head_position = str(p.head_position).replace(/\s+/g, ' ');
        if (p.position_all && d.head_position) db.departments.forEach(function (x) { if (!str(x.head_position)) x.head_position = d.head_position; });
      }
      return d.name;
    },

    // แก้ยอดคงเหลือหลายรายการพร้อมกัน: items = [{ item_id, qty }] (qty = ยอดใหม่ ติดลบได้) บันทึกเป็น "ปรับปรุงยอด"
    setStock: function (db, p, ctx) {
      if (!p.items || !p.items.length) fail('ยังไม่ได้แก้ยอดรายการใด');
      var note = str(p.note) || 'แก้ไขยอดคงเหลือ';
      var changed = 0;
      p.items.forEach(function (x) {
        var item = byId(db.items, x.item_id) || fail('ไม่พบรายการพัสดุ');
        var diff = int(x.qty, 'จำนวนคงเหลือของ "' + item.name + '"', -1e9) - item.available_qty;
        if (!diff) return;
        moveStock(db, ctx, { item_id: item.id, type: 'adjust', delta: diff, allowNegative: true, note: note });
        changed++;
      });
      return changed;
    },

    // เพิ่ม/แก้ข้อมูลบริษัท · old_name = ชื่อเดิม (แก้ชื่อแล้วประวัติรับเข้าเดิมเปลี่ยนตามด้วย)
    saveSupplier: function (db, p) {
      var name = req(p.name, 'ชื่อบริษัท');
      var old = str(p.old_name);
      var row = old ? find(db.suppliers, function (s) { return s.name === old; }) : null;
      if (old && !row && !find(db.movements, function (m) { return m.supplier === old; })) fail('ไม่พบบริษัทนี้ (อาจถูกลบไปแล้ว)');
      if (name !== old && find(db.suppliers, function (s) { return s.name === name; })) fail('มีชื่อบริษัทนี้อยู่แล้ว');
      if (!row) { row = { name: name }; db.suppliers.push(row); }
      row.name = name;
      row.active = 1;
      row.contact = str(p.contact);
      row.phone = str(p.phone);
      row.email = str(p.email);
      row.note = str(p.note);
      if (old && old !== name) db.movements.forEach(function (m) { if (m.supplier === old) m.supplier = name; });
      return name;
    },

    // ตั้ง/เพิ่ม/ลดงบประมาณของแผนก 1 ครั้ง: amount บวก = เพิ่มงบ, ติดลบ = ลดงบ
    addBudget: function (db, p, ctx) {
      var dept = budgetDept(db, p.department);
      var fy = fiscalYearOf(p.fiscal_year);
      var amount = signedMoney(p.amount, 'จำนวนเงิน');
      if (!amount) fail('กรุณาระบุจำนวนเงิน (ติดลบ = ลดงบ)');
      var row = { id: nextId(db.budgets), department: dept, fiscal_year: fy, amount: amount, note: str(p.note), created_at: stamp(ctx.now) };
      db.budgets.push(row);
      return row.id;
    },

    // ตั้งงบหลายแผนกพร้อมกัน: items = [{ department, amount }] (amount = งบทั้งปีที่ต้องการ) บันทึกเฉพาะส่วนต่างจากงบเดิม
    setBudgets: function (db, p, ctx) {
      var fy = fiscalYearOf(p.fiscal_year);
      if (!p.items || !p.items.length) fail('ยังไม่ได้ระบุงบประมาณ');
      var changed = 0;
      p.items.forEach(function (x) {
        var dept = budgetDept(db, x.department);
        var want = money(x.amount, 'งบประมาณของ ' + dept);
        var diff = Math.round((want - budgetOf(db, dept, fy)) * 100) / 100;
        if (!diff) return;
        db.budgets.push({ id: nextId(db.budgets), department: dept, fiscal_year: fy, amount: diff,
          note: str(p.note) || (budgetOf(db, dept, fy) ? 'ปรับงบประมาณ' : 'ตั้งงบประมาณ'), created_at: stamp(ctx.now) });
        changed++;
      });
      return changed;
    },

    removeBudget: function (db, p) {
      var row = byId(db.budgets, p.id) || fail('ไม่พบรายการงบนี้ (อาจถูกลบไปแล้ว)');
      db.budgets = db.budgets.filter(function (b) { return b.id !== row.id; });
      return row.id;
    },

    removeMaster: function (db, p) {
      var key = masterTable(p.table);
      db[key] = db[key].filter(function (r) { return r.name !== p.name; });
      return p.name;
    },
  };

  // ---------- งบประมาณแผนก ----------
  // ปีงบประมาณ พ.ศ. X = 1 ต.ค. (X−1) – 30 ก.ย. X (ค.ศ. = พ.ศ. − 543)
  function fiscalYearOf(v) {
    var fy = Number(str(v));
    if (!(fy >= 2500 && fy <= 2800) || fy % 1) fail('ปีงบประมาณไม่ถูกต้อง (ใช้ปี พ.ศ. เช่น 2570)');
    return String(fy);
  }
  function fiscalRange(fy) { var y = Number(fy) - 543; return { start: (y - 1) + '-10-01', end: y + '-09-30' }; }
  // ปีงบประมาณของวันที่ 'YYYY-MM-DD' (ต.ค.–ธ.ค. นับเป็นปีงบถัดไป)
  function fiscalYear(ymdStr) { var y = Number(ymdStr.slice(0, 4)) + 543; return String(Number(ymdStr.slice(5, 7)) >= 10 ? y + 1 : y); }
  function budgetDept(db, v) {
    var d = req(v, 'แผนก');
    if (!find(db.departments, function (x) { return x.name === d; })) fail('ไม่พบแผนก "' + d + '" ในรายการแผนก');
    return d;
  }
  function budgetOf(db, dept, fy) {
    var t = 0;
    db.budgets.forEach(function (b) { if (b.department === dept && b.fiscal_year === fy) t += b.amount; });
    return Math.round(t * 100) / 100;
  }
  // สรุปงบประมาณแผนกของปีงบ fy: งบ ใช้ไป คงเหลือ และประวัติทีละรอบ (ตั้งงบ + ทุกใบเบิกที่ตัดงบ) พร้อมยอดคงเหลือหลังแต่ละรอบ
  // แต่ละใบเบิกบอกว่าตัดจากงบแผนกไหน และแยกมูลค่าตามหมวดหมู่พัสดุ
  function budgetSummary(db, fy) {
    fy = String(fy);
    var range = fiscalRange(fy);
    var round = function (x) { return Math.round(x * 100) / 100; };
    var map = {};
    var get = function (name) {
      if (!map[name]) {
        var d = find(db.departments, function (x) { return x.name === name; });
        map[name] = { name: name, full_name: d ? d.full_name : '', budget: 0, used: 0, remaining: 0, docs: 0, categories: {}, history: [] };
      }
      return map[name];
    };
    db.departments.forEach(function (d) { get(d.name); });
    db.budgets.forEach(function (b) {
      if (b.fiscal_year !== fy) return;
      var d = get(b.department);
      d.budget = round(d.budget + b.amount);
      d.history.push({ kind: 'budget', id: b.id, date: b.created_at, amount: b.amount, note: b.note });
    });
    db.requests.forEach(function (r) {
      var day = r.created_at.slice(0, 10);
      if (day < range.start || day > range.end) return;
      var d = get(r.department);
      var cats = {}, value = 0, qty = 0;
      lines(db, r.id).forEach(function (l) {
        var it = byId(db.items, l.item_id);
        var c = (it && it.category) || 'ไม่ระบุหมวดหมู่';
        var v = lineValue(db, l);
        cats[c] = round((cats[c] || 0) + v);
        d.categories[c] = round((d.categories[c] || 0) + v);
        value += v; qty += l.qty;
      });
      value = round(value);
      d.used = round(d.used + value);
      d.docs++;
      d.history.push({ kind: 'cut', request_id: r.id, request_no: r.request_no, date: r.created_at, edited_at: r.edited_at, borrower_name: r.borrower_name,
        amount: -value, qty: qty, lines: lines(db, r.id).length,
        categories: Object.keys(cats).map(function (k) { return { name: k, value: cats[k] }; }).sort(function (a, b) { return b.value - a.value; }) });
    });
    var t = { budget: 0, used: 0, remaining: 0, departments: 0, over: 0 };
    var list = Object.keys(map).map(function (k) {
      var d = map[k];
      // เรียงตามเวลา · งบเป็นงบทั้งปี (ตั้งงบช้ากว่าใบเบิกแรกได้) ใบเบิกแต่ละใบจึงบอก คงเหลือ = งบทั้งปี − ยอดตัดสะสมถึงใบนั้น
      // แถวตั้ง/ปรับงบบอก total = งบทั้งปีรวมหลังรายการนั้น
      d.history.sort(function (a, b) { return a.date.localeCompare(b.date) || (a.kind === b.kind ? 0 : a.kind === 'budget' ? -1 : 1); });
      var used = 0, total = 0;
      d.history.forEach(function (h) {
        if (h.kind === 'cut') { used = round(used - h.amount); h.balance = round(d.budget - used); }
        else { total = round(total + h.amount); h.total = total; }
      });
      d.remaining = round(d.budget - d.used);
      d.percent = d.budget > 0 ? Math.round((d.used / d.budget) * 1000) / 10 : null;
      d.categories = Object.keys(d.categories).map(function (c) { return { name: c, value: d.categories[c] }; }).sort(function (a, b) { return b.value - a.value; });
      t.budget = round(t.budget + d.budget);
      t.used = round(t.used + d.used);
      if (d.budget) t.departments++;
      if (d.budget && d.remaining < 0) t.over++;
      return d;
    }).sort(function (a, b) { return (b.budget ? 1 : 0) - (a.budget ? 1 : 0) || b.used - a.used || a.name.localeCompare(b.name); });
    t.remaining = round(t.budget - t.used);
    return { fiscal_year: fy, start: range.start, end: range.end, departments: list, totals: t };
  }

  // ---------- บัญชีเจ้าหน้าที่ (ชื่อผู้ใช้ + รหัส PIN) ----------
  // เก็บใน Script Properties ของ Apps Script (ไม่อยู่ในชีต) เก็บเฉพาะค่า hash ของรหัส ไม่เก็บรหัสจริง
  // admin = บัญชีผู้ดูแลระบบ ใช้รหัส ADMIN_PIN เดิม (ตั้งใน Script Properties) เพิ่ม/ลบบัญชีอื่นได้คนเดียว
  var MASTER_USER = 'admin';
  function sha256(text) {
    var bytes = unescape(encodeURIComponent(String(text)));
    var K = [], H = [], i, j;
    var isPrime = function (n) { for (var f = 2; f * f <= n; f++) if (n % f === 0) return false; return true; };
    var frac = function (x) { return ((x - Math.floor(x)) * 4294967296) | 0; };
    for (var c = 2, n = 0; n < 64; c++) if (isPrime(c)) { if (n < 8) H[n] = frac(Math.pow(c, 1 / 2)); K[n++] = frac(Math.pow(c, 1 / 3)); }
    var words = [], len = bytes.length * 8;
    for (i = 0; i < bytes.length; i++) words[i >> 2] |= bytes.charCodeAt(i) << (24 - (i % 4) * 8);
    words[len >> 5] |= 0x80 << (24 - (len % 32));
    words[(((len + 64) >> 9) << 4) + 15] = len;
    var rot = function (x, r) { return (x >>> r) | (x << (32 - r)); };
    for (i = 0; i < words.length; i += 16) {
      var w = [], a = H.slice(0);
      for (j = 0; j < 64; j++) {
        if (j < 16) w[j] = words[i + j] | 0;
        else {
          var s0 = rot(w[j - 15], 7) ^ rot(w[j - 15], 18) ^ (w[j - 15] >>> 3), s1 = rot(w[j - 2], 17) ^ rot(w[j - 2], 19) ^ (w[j - 2] >>> 10);
          w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
        }
        var t1 = (a[7] + (rot(a[4], 6) ^ rot(a[4], 11) ^ rot(a[4], 25)) + ((a[4] & a[5]) ^ (~a[4] & a[6])) + K[j] + w[j]) | 0;
        var t2 = ((rot(a[0], 2) ^ rot(a[0], 13) ^ rot(a[0], 22)) + ((a[0] & a[1]) ^ (a[0] & a[2]) ^ (a[1] & a[2]))) | 0;
        a = [(t1 + t2) | 0].concat(a.slice(0, 7));
        a[4] = (a[4] + t1) | 0;
      }
      for (j = 0; j < 8; j++) H[j] = (H[j] + a[j]) | 0;
    }
    return H.map(function (h) { return ('00000000' + (h >>> 0).toString(16)).slice(-8); }).join('');
  }
  function userKey(v) { return str(v).toLowerCase(); }
  function pinHash(salt, pin) { return sha256(salt + ':' + str(pin)); }
  // ตรวจชื่อผู้ใช้ + PIN → { username, name, master } หรือ null
  function staffLogin(accounts, user, pin, masterPin) {
    var u = userKey(user);
    pin = str(pin);
    if (!u || !pin) return null;
    var a = find(accounts || [], function (x) { return x.username === u; });
    if (u === MASTER_USER) return str(masterPin) && pin === str(masterPin) ? { username: u, name: (a && a.name) || 'ผู้ดูแลระบบ', master: true } : null;
    if (!a || a.active === 0 || !a.hash) return null;
    return pinHash(a.salt, pin) === a.hash ? { username: u, name: a.name, master: false } : null;
  }
  // รายชื่อบัญชีที่ส่งให้เว็บ (ไม่มีค่า hash)
  function staffList(accounts) {
    var admin = find(accounts, function (x) { return x.username === MASTER_USER; });
    return [{ username: MASTER_USER, name: (admin && admin.name) || 'ผู้ดูแลระบบ', active: 1, master: true, created_at: '' }].concat(
      accounts.filter(function (x) { return x.username !== MASTER_USER; }).map(function (x) {
        return { username: x.username, name: x.name, active: x.active === 0 ? 0 : 1, master: false, created_at: x.created_at || '' };
      }).sort(function (a, b) { return a.username.localeCompare(b.username); }));
  }
  // listStaff · saveStaff { username, name, pin, active, is_new } · removeStaff { username }
  // ผู้ดูแลระบบ (admin) จัดการได้ทุกบัญชี · เจ้าหน้าที่คนอื่นแก้ได้เฉพาะชื่อ/รหัสของตัวเอง · accounts ถูกแก้ในตัว
  function staffRun(accounts, action, p, who, ctx) {
    p = p || {};
    ctx = ctx || {};
    if (!who) fail('รหัส PIN เจ้าหน้าที่ไม่ถูกต้อง');
    if (action === 'listStaff') return staffList(accounts);
    var u = userKey(p.username);
    if (action === 'saveStaff') {
      if (!/^[a-z0-9._-]{3,20}$/.test(u)) fail('ชื่อผู้ใช้ใช้ภาษาอังกฤษตัวเล็ก ตัวเลข จุด หรือขีด 3–20 ตัว (เช่น somchai)');
      if (!who.master && u !== who.username) fail('เฉพาะผู้ดูแลระบบ (admin) ที่เพิ่ม/แก้บัญชีของคนอื่นได้');
      var name = str(p.name).replace(/\s+/g, ' ');
      if (!name) fail('กรุณาใส่ชื่อที่แสดงในประวัติ (เช่น สมชาย ใจดี)');
      var a = find(accounts, function (x) { return x.username === u; });
      if (p.is_new && (a || u === MASTER_USER)) fail('มีชื่อผู้ใช้ "' + u + '" อยู่แล้ว');
      if (u === MASTER_USER) {
        // admin แก้ได้เฉพาะชื่อที่แสดง · รหัสใช้ ADMIN_PIN ใน Script Properties
        if (!a) { a = { username: u }; accounts.push(a); }
        a.name = name;
        return staffList(accounts);
      }
      var pin = str(p.pin);
      if (pin && !/^\d{4,12}$/.test(pin)) fail('รหัส PIN ต้องเป็นตัวเลข 4–12 หลัก');
      if (!a) {
        if (!pin) fail('กรุณาตั้งรหัส PIN ของบัญชีใหม่');
        a = { username: u, created_at: stamp(ctx.now || new Date()) };
        accounts.push(a);
      }
      a.name = name;
      if (pin) { a.salt = str(ctx.salt) || String(Math.random()).slice(2) + Date.now(); a.hash = pinHash(a.salt, pin); }
      if (p.active !== undefined && who.master) a.active = p.active === false || p.active === 0 ? 0 : 1;
      if (a.active === undefined) a.active = 1;
      return staffList(accounts);
    }
    if (action === 'removeStaff') {
      if (!who.master) fail('เฉพาะผู้ดูแลระบบ (admin) ที่ลบบัญชีได้');
      if (u === MASTER_USER) fail('ลบบัญชีผู้ดูแลระบบไม่ได้');
      var before = accounts.length;
      for (var k = accounts.length - 1; k >= 0; k--) if (accounts[k].username === u) accounts.splice(k, 1);
      if (accounts.length === before) fail('ไม่พบบัญชีนี้ (อาจถูกลบไปแล้ว)');
      return staffList(accounts);
    }
    fail('ไม่รู้จักคำสั่ง ' + action);
  }
  var STAFF_ACTIONS = ['listStaff', 'saveStaff', 'removeStaff'];

  // จุดเรียกใช้งานเดียว: ตรวจสิทธิ์แล้วรัน action บน db (แก้ไข db โดยตรง)
  function run(db, action, payload, ctx) {
    if (!actions[action]) fail('ไม่รู้จักคำสั่ง ' + action);
    if (ADMIN_ACTIONS.indexOf(action) >= 0 && !ctx.isAdmin) fail('รหัส PIN เจ้าหน้าที่ไม่ถูกต้อง');
    return actions[action](db, payload || {}, { now: ctx.now || new Date(), user: str(ctx.user), isAdmin: !!ctx.isAdmin, token: str(ctx.token) });
  }

  // ---------- ตารางสำหรับเขียนลง Google Sheets ----------
  // คอลัมน์ตาม TABLES (ระบบอ่านกลับ) + คอลัมน์ภาษาไทยต่อท้ายให้คนอ่านง่าย (ระบบไม่อ่านกลับ เขียนใหม่ทุกครั้ง)
  function sheetData(db) {
    var itemOf = function (id) { return byId(db.items, id) || { code: '', name: '(ลบแล้ว)', unit: '' }; };
    var reqOf = function (id) { return byId(db.requests, id) || { request_no: '' }; };
    var withdrawn = {};
    db.request_items.forEach(function (l) { withdrawn[l.item_id] = (withdrawn[l.item_id] || 0) + l.qty; });
    var extra = {
      items: [['เบิกไปแล้วรวม', function (i) { return withdrawn[i.id] || 0; }]],
      request_items: [
        ['เลขที่', function (l) { return reqOf(l.request_id).request_no; }],
        ['รหัสพัสดุ', function (l) { return itemOf(l.item_id).code; }],
        ['ชื่อพัสดุ', function (l) { return itemOf(l.item_id).name; }],
        ['หน่วย', function (l) { return itemOf(l.item_id).unit; }],
        ['รวมเงิน (บาท)', function (l) { return lineValue(db, l); }],
      ],
      movements: [
        ['รายการ', function (m) { return MOVE[m.type] || m.type; }],
        ['รหัสพัสดุ', function (m) { return itemOf(m.item_id).code; }],
        ['ชื่อพัสดุ', function (m) { return itemOf(m.item_id).name; }],
      ],
    };
    var out = {};
    Object.keys(TABLES).forEach(function (t) {
      if (t === 'requests') return; // แท็บประวัติการเบิกจัดรูปแบบอ่านง่ายด้านล่าง
      var cols = TABLES[t];
      var ex = extra[t] || [];
      out[t] = {
        header: cols.concat(ex.map(function (e) { return e[0]; })),
        extra: ex.length,
        rows: db[t].map(function (r) {
          return cols.map(function (c) { return r[c] === undefined ? '' : r[c]; }).concat(ex.map(function (e) { return e[1](r); }));
        }),
      };
    });
    // แท็บ "ประวัติการเบิก": คอลัมน์อ่านง่ายอยู่หน้า (ล่าสุดอยู่บน) ข้อมูลระบบครบทุกช่องอยู่ท้ายตาราง
    // คอลัมน์ เลขที่/ผู้เบิก/แผนก/หมายเหตุ เป็นข้อมูลจริงที่ระบบอ่านกลับ (ชื่อหัวภาษาไทยแปลงกลับด้วย fieldOf)
    var reqFront = [
      ['เลขที่', function (r) { return r.request_no; }],
      ['วันที่เวลาที่เบิก', function (r) { return thaiStamp(r.created_at); }],
      [LABELS.requests.borrower_name, function (r) { return r.borrower_name; }],
      [LABELS.requests.head_name, function (r) { return r.head_name; }],
      ['แผนก', function (r) { return r.department; }],
      ['รายการพัสดุ', function (r) {
        return lines(db, r.id).map(function (l) { var it = itemOf(l.item_id); return it.name + ' ×' + l.qty + ' ' + it.unit; }).join('\n');
      }],
      ['จำนวนรวม', function (r) { return lines(db, r.id).reduce(function (n, l) { return n + l.qty; }, 0); }],
      ['รวมเงิน (บาท)', function (r) { return requestValue(db, r.id); }],
      ['หมายเหตุ', function (r) { return r.note; }],
      ['รับของ/เซ็นแล้ว', function (r) { return r.received_at ? '✓ ' + thaiStamp(r.received_at) + (r.received_by ? ' · ' + r.received_by : '') : ''; }],
    ];
    var reqSys = TABLES.requests.filter(function (c) { return !LABELS.requests[c]; });
    out.requests = {
      header: reqFront.map(function (e) { return e[0]; }).concat(reqSys),
      front: reqFront.length, sys: reqSys.length, wide: 6,
      rows: db.requests.slice().sort(function (a, b) { return b.id - a.id; }).map(function (r) {
        return reqFront.map(function (e) { var v = e[1](r); return v === undefined ? '' : v; })
          .concat(reqSys.map(function (c) { return r[c] === undefined ? '' : r[c]; }));
      }),
    };
    // แท็บ log: 1 แถวต่อพัสดุ 1 รายการ ล่าสุดอยู่บน อ่านง่าย ใช้กรอง/Pivot ในชีตได้
    var log = [];
    db.requests.slice().sort(function (a, b) { return b.id - a.id; }).forEach(function (r) {
      lines(db, r.id).forEach(function (l) {
        var it = itemOf(l.item_id);
        log.push([thaiStamp(r.created_at), r.request_no, r.borrower_name, r.department, it.code, it.name, l.qty, it.unit, linePrice(db, l), lineValue(db, l)]);
      });
    });
    out.log = {
      header: ['วันที่เวลาที่เบิก', 'เลขที่', 'ผู้เบิก', 'แผนก', 'รหัสพัสดุ', 'ชื่อพัสดุ', 'จำนวน', 'หน่วย', 'ราคาต่อหน่วย', 'รวมเงิน (บาท)'],
      extra: 10, rows: log,
    };
    return out;
  }
  // วันที่แบบไทยสำหรับคนอ่าน เช่น 12/10/2569 09:15:42 (ข้อมูลเก่าไม่มีวินาทีแสดง 09:15)
  function thaiStamp(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}:\d{2}(?::\d{2})?))?/.exec(v || '');
    return m ? Number(m[3]) + '/' + Number(m[2]) + '/' + (Number(m[1]) + 543) + (m[4] ? ' ' + m[4] : '') : '';
  }

  // ขั้นของใบเบิกที่ผู้เบิกเห็น (ขั้นหลังสุดที่เกิดขึ้นแล้ว): รับของแล้ว → มาถึงห้องพัสดุ → พร้อมรับ → กำลังจัด → ห้องพัสดุได้รับใบ (พิมพ์แล้ว) → ส่งแล้ว
  function requestStage(r) {
    if (r.received_at) return { stage: 'received', at: r.received_at };
    if (r.arrived_at) return { stage: 'arrived', at: r.arrived_at };
    if (r.prep === 'ready' || r.prep === 'preparing') return { stage: r.prep, at: r.prep_at || r.created_at };
    if (r.printed_at) return { stage: 'printed', at: r.printed_at };
    return { stage: 'sent', at: r.created_at };
  }

  // เลขที่ใบเบิกแบบไม่สนตัวพิมพ์เล็ก/ใหญ่และช่องว่าง (wd69-012 = WD69-012)
  function reqNo(v) { return str(v).replace(/\s+/g, '').toUpperCase(); }
  function lastName(full) { var w = str(full).split(/\s+/); return w[w.length - 1]; }

  // หน้า "ใบเบิกของฉัน" (ผู้ใช้ทั่วไป ไม่มี PIN): ตอบเฉพาะสถานะ ไม่ส่งชื่อผู้เบิก
  // payload.keys = [{ request_no, token }] (ใบที่เครื่องนี้จำไว้ สูงสุด 20 ใบ) · payload.lookup = { request_no, last_name } (เปลี่ยนเครื่อง)
  // ค้นด้วยนามสกุลถูก = ส่ง token กลับไปด้วย ให้เครื่องใหม่จำใบนี้และแสดงตั๋วได้ · เฉพาะใบใน 30 วันล่าสุด
  // ใบที่ถูกรวม: เลขที่ของมันอาจถูกนำกลับมาใช้กับใบใหม่ จึงเทียบ token/นามสกุลก่อน ไม่ตรงค่อยดูว่าเลขนี้ถูกรวมเข้าใบไหน
  function myRequests(db, payload, now) {
    payload = payload || {};
    var since = ymd(new Date(now.getTime() - 30 * 86400000));
    var count = {};
    db.request_items.forEach(function (l) { count[l.request_id] = (count[l.request_id] || 0) + 1; });
    var row = function (r, withToken) {
      var s = requestStage(r);
      var o = { request_no: r.request_no, created_at: r.created_at, department: r.department, item_count: count[r.id] || 0,
        stage: s.stage, stage_label: STAGE[s.stage], stage_at: s.at, merged_into: '' };
      if (withToken) o.token = r.token;
      return o;
    };
    var other = function (no) {
      var main = find(db.requests, function (r) { return splitNos(r.merged_from).map(reqNo).indexOf(no) >= 0; });
      return main && main.created_at.slice(0, 10) >= since ? { request_no: no, stage: 'merged', merged_into: main.request_no } : { request_no: no, stage: 'missing' };
    };
    var answer = function (no, ok, withToken) {
      var r = find(db.requests, function (x) { return x.request_no.toUpperCase() === no && ok(x); });
      return r && r.created_at.slice(0, 10) >= since ? row(r, withToken) : other(no);
    };
    if (payload.lookup) {
      var no = reqNo(payload.lookup.request_no);
      var last = str(payload.lookup.last_name).replace(/\s+/g, ' ');
      return [answer(no, function (x) { return last !== '' && lastName(x.borrower_name) === last; }, true)];
    }
    return (payload.keys || []).slice(0, 20).map(function (k) {
      var token = str(k.token).toLowerCase();
      return answer(reqNo(k.request_no), function (x) { return token !== '' && str(x.token).toLowerCase() === token; }, false);
    });
  }

  // ---------- ตั๋ว QR และเครื่องพิมพ์ใบเบิก ----------
  // อ่านข้อความจากตั๋ว: ลิงก์ e-Ticket (…#/tickets?doc=WD69-012&t=รหัสลับ) · ลิงก์ e-Ticket รุ่นแรกที่ไม่มีรหัสลับ (link = true)
  // · เลขที่.รหัสลับ (WD69-012.k7f3q9xa2m4p) · เลขที่ล้วน
  function parseTicket(code) {
    var s = str(code).replace(/\s+/g, '');
    var m = /[?&]doc=([^&#]+)/i.exec(s);
    if (m) {
      var no = m[1];
      try { no = decodeURIComponent(no); } catch (e) { /* ใช้ตามที่อ่านได้ */ }
      var t = /[?&]t=([^&#]+)/i.exec(s);
      return { no: reqNo(no), token: t ? t[1].toLowerCase() : '', link: true };
    }
    var parts = s.split('.');
    return { no: reqNo(parts[0]), token: (parts[1] || '').toLowerCase(), link: false };
  }
  // ข้อความในตั๋ว QR = เลขที่ใบเบิก.รหัสลับ (เช่น WD69-012.k7f3q9xa2m4p) ไม่มีข้อมูลใบเบิก ข้อมูลดึงจากระบบตอนสแกนเสมอ
  function ticketCode(r) { return r.token ? r.request_no + '.' + r.token : ''; }
  // หาใบเบิกจากตั๋วที่สแกน · opts.manual = เจ้าหน้าที่พิมพ์เลขที่เอง (ไม่ต้องมีรหัสลับ)
  // ตั๋วที่มีรหัสลับต้องตรงกับใบเบิก · ลิงก์ e-Ticket รุ่นแรก (ยังไม่มีรหัสลับ ผู้เบิกบันทึกรูปไว้แล้ว) หาด้วยเลขที่
  // ตั๋วของใบที่ถูกรวม = ใบหลักที่รวมเข้าไป (ใบที่ถูกรวมหายจากชีตแล้ว จึงตรวจรหัสลับไม่ได้ ได้แค่พิมพ์ใบหลักที่มีอยู่จริง)
  function findTicket(db, code, opts) {
    opts = opts || {};
    var t = parseTicket(code);
    var no = t.no, token = t.token;
    var byNo = opts.manual || (t.link && !token);
    if (!no || (!token && !byNo)) fail('ตั๋วไม่ถูกต้อง');
    var same = db.requests.filter(function (r) { return r.request_no.toUpperCase() === no; });
    var r = find(same, function (x) { return byNo || (x.token && x.token.toLowerCase() === token); });
    if (r) return { request: r, merged_from_no: '' };
    var main = find(db.requests, function (x) { return splitNos(x.merged_from).map(reqNo).indexOf(no) >= 0; });
    if (main) return { request: main, merged_from_no: no };
    return same.length ? fail('ตั๋วไม่ถูกต้อง') : fail('ไม่พบใบเบิก ' + no);
  }
  // เครื่องสแกนทำงานเหมือนคีย์บอร์ด: อ่านจากปุ่มที่กด (KeyboardEvent.code) ไม่ใช่ตัวอักษร
  // Windows ตั้งแป้นภาษาไทยไว้ก็ยังได้ WD69-012 ถูกต้อง (ตัวอักษรเป็นพิมพ์เล็กเสมอ เทียบแบบไม่สนตัวพิมพ์)
  function scanChar(code, shift) {
    var m = /^Key([A-Z])$/.exec(code);
    if (m) return m[1].toLowerCase();
    m = /^(?:Digit|Numpad)(\d)$/.exec(code);
    if (m && code.charAt(0) === 'D' && shift) return { 3: '#', 5: '%', 7: '&' }[m[1]] || '';
    if (m) return m[1];
    if (code === 'Minus' || code === 'NumpadSubtract') return shift ? '' : '-';
    if (code === 'Period' || code === 'NumpadDecimal') return shift ? '' : '.';
    // อักขระในลิงก์ e-Ticket (https://…/#/tickets?doc=…&t=…) ตามตำแหน่งปุ่มบนแป้น US
    if (code === 'Slash' || code === 'NumpadDivide') return shift ? '?' : '/';
    if (code === 'Semicolon') return shift ? ':' : '';
    if (code === 'Equal') return shift ? '' : '=';
    return '';
  }
  // โหมดพิมพ์ทุกใบอัตโนมัติ: ใบที่ยังไม่พิมพ์ ตั้งแต่วันที่ sinceYmd (เปิดเครื่องใหม่ไม่พิมพ์ใบย้อนหลังทั้งหมด) เก่า → ใหม่
  function printQueue(db, sinceYmd) {
    return db.requests.filter(function (r) { return !r.printed_at && r.created_at.slice(0, 10) >= sinceYmd; })
      .sort(function (a, b) { return a.created_at.localeCompare(b.created_at) || a.id - b.id; });
  }

  // หน้า "งานวันนี้" ของเจ้าหน้าที่: arrived = ผู้เบิกสแกนตั๋วแล้ว รอที่เคาน์เตอร์ (เรียงตามเวลาที่มาถึง)
  // toPrep = ยังไม่จัด/กำลังจัด ของ 7 วันล่าสุด (เก่า → ใหม่) · ready = จัดเสร็จ รอผู้เบิกมารับ
  function todayWork(db, todayYmd) {
    var d = new Date(todayYmd + 'T12:00:00');
    var since = ymd(new Date(d.getTime() - 7 * 86400000));
    var out = { arrived: [], toPrep: [], ready: [] };
    db.requests.forEach(function (r) {
      var st = requestStage(r).stage;
      if (st === 'arrived') out.arrived.push(r);
      else if (st === 'ready') out.ready.push(r);
      else if (st !== 'received' && r.created_at.slice(0, 10) >= since && r.created_at.slice(0, 10) <= todayYmd) out.toPrep.push(r);
    });
    var by = function (k) { return function (a, b) { return a[k].localeCompare(b[k]) || a.id - b.id; }; };
    out.arrived.sort(by('arrived_at'));
    out.toPrep.sort(by('created_at'));
    out.ready.sort(by('prep_at'));
    return out;
  }

  // เช็คตั๋ว (ผู้ใช้ทั่วไป): ชื่อจริง + แผนก ต้องตรงกันทั้งคู่ · ส่งกลับเฉพาะใบที่ตรง ย้อนหลัง TICKET_DAYS วัน ไม่เกิน TICKET_MAX ใบ (ใหม่สุดก่อน)
  // ไม่ส่งเบอร์โทร / วัตถุประสงค์ / ชื่อเจ้าหน้าที่ · ชื่อจริงเทียบกับคำแรกของชื่อผู้เบิก (พิมพ์ชื่อเต็มก็ได้)
  var TICKET_DAYS = 90, TICKET_MAX = 20;
  // token = รหัสลับของตั๋ว (ใส่ใน QR) ไม่ใช่ความลับเกินกว่าข้อมูลตั๋วที่หน้านี้แสดงอยู่แล้ว
  var TICKET_FIELDS = ['id', 'request_no', 'borrower_name', 'department', 'status', 'created_at', 'note', 'edited_at', 'received_at', 'head_name', 'head_position', 'merged_from', 'token'];
  function personKey(v) { return str(v).replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim(); }
  function findTickets(db, p, now) {
    p = p || {};
    var first = personKey(p.first_name);
    var dept = str(p.department).toLowerCase();
    if (!first) fail('กรุณากรอกชื่อจริง');
    if (!dept) fail('กรุณาเลือกแผนก');
    var since = ymd(new Date((now || new Date()).getTime() - TICKET_DAYS * 864e5));
    var hits = db.requests.filter(function (r) {
      if (str(r.department).toLowerCase() !== dept || str(r.created_at).slice(0, 10) < since) return false;
      var full = personKey(r.borrower_name);
      return full === first || full.split(' ')[0] === first;
    }).sort(function (a, b) { return b.id - a.id; }).slice(0, TICKET_MAX);
    return {
      days: TICKET_DAYS,
      requests: hits.map(function (r) {
        var o = {};
        TICKET_FIELDS.forEach(function (c) { o[c] = r[c]; });
        var st = requestStage(r);
        o.stage = st.stage; o.stage_label = STAGE[st.stage]; o.stage_at = st.at;
        return o;
      }),
      request_items: [].concat.apply([], hits.map(function (r) {
        return lines(db, r.id).map(function (l) { return { request_id: l.request_id, item_id: l.item_id, qty: l.qty, price: l.price, short_qty: l.short_qty }; });
      })),
    };
  }

  // ข้อมูลที่ส่งให้ผู้ใช้ทั่วไป (ไม่มี PIN): สต็อก แผนก หมวดหมู่ และเฉพาะใบที่เพิ่งส่ง (ใช้ทำ PDF)
  // ประวัติการเบิกทั้งหมด (ชื่อผู้เบิก ฯลฯ) ส่งให้เฉพาะเจ้าหน้าที่
  function publicView(db, keepRequestId) {
    var keep = Number(keepRequestId || 0);
    return {
      items: db.items, departments: db.departments, categories: db.categories,
      requests: db.requests.filter(function (r) { return r.id === keep; }),
      request_items: db.request_items.filter(function (l) { return l.request_id === keep; }),
      movements: [],
    };
  }

  // สรุปการเบิก period = 'YYYY-MM' (รายเดือน) หรือ 'YYYY' (รายปี) · department = เฉพาะแผนกนั้น (ไม่ระบุ = ทุกแผนก)
  // มูลค่า = จำนวน × ราคาต่อหน่วย ณ วันที่เบิก (บาท)
  function monthlySummary(db, period, department) {
    period = str(period);
    var dept = str(department);
    var round = function (n) { return Math.round(n * 100) / 100; };
    var reqs = db.requests.filter(function (r) {
      return r.created_at.slice(0, period.length) === period && (!dept || r.department === dept);
    }).sort(function (a, b) { return a.id - b.id; });
    var t = { withdraw_docs: 0, withdraw_qty: 0, withdraw_value: 0 };
    var withdrawn = {}, depts = {}, values = {};
    var months = {};
    if (period.length === 4) for (var m = 1; m <= 12; m++) months[period + '-' + pad(m)] = { month: period + '-' + pad(m), withdraw_docs: 0, withdraw_qty: 0, withdraw_value: 0 };
    reqs.forEach(function (r) {
      var d = depts[r.department] || (depts[r.department] = { name: r.department, withdraw_docs: 0, withdraw_qty: 0, withdraw_value: 0 });
      var mo = months[r.created_at.slice(0, 7)];
      var ls = lines(db, r.id);
      var qty = 0, value = 0;
      ls.forEach(function (l) {
        var v = lineValue(db, l);
        qty += l.qty; value += v;
        if (!withdrawn[l.item_id]) {
          var it = byId(db.items, l.item_id) || { code: '', name: '(ลบแล้ว)', unit: '' };
          withdrawn[l.item_id] = { item_id: l.item_id, code: it.code, name: it.name, unit: it.unit, qty: 0, times: 0, value: 0 };
        }
        var w = withdrawn[l.item_id];
        w.qty += l.qty; w.times++; w.value = round(w.value + v);
      });
      value = round(value);
      values[r.id] = value;
      [t, d, mo].forEach(function (x) {
        if (!x) return;
        x.withdraw_docs++; x.withdraw_qty += qty; x.withdraw_value = round(x.withdraw_value + value);
      });
    });
    function list(map) { return Object.keys(map).map(function (k) { return map[k]; }); }
    return {
      month: period, period: period, yearly: period.length === 4, department: dept, totals: t, requests: reqs, values: values,
      // ราคาเฉลี่ยต่อหน่วย (ถ้าราคาเปลี่ยนระหว่างช่วง) = มูลค่ารวม ÷ จำนวน
      withdrawn: list(withdrawn).map(function (w) { w.price = w.qty ? round(w.value / w.qty) : 0; return w; })
        .sort(function (a, b) { return b.qty - a.qty || a.code.localeCompare(b.code); }),
      departments: list(depts).sort(function (a, b) { return b.withdraw_qty - a.withdraw_qty || a.name.localeCompare(b.name); }),
      months: list(months),
    };
  }

  // รายงานพัสดุคงเหลือ period = 'YYYY-MM' (รายเดือน) หรือ 'YYYY' (รายปี)
  // จ่ายออก = ใบเบิกในงวด (มูลค่าตามราคา ณ วันที่เบิก) · รับเข้า = การรับเข้าในงวด
  // คงเหลือ ณ สิ้นงวด = คงเหลือปัจจุบัน − การเคลื่อนไหวหลังสิ้นงวด · มูลค่าคงเหลือ = คงเหลือ × ราคาปัจจุบัน
  function stockSummary(db, period) {
    period = str(period);
    var n = period.length;
    var round = function (x) { return Math.round(x * 100) / 100; };
    var rows = {};
    db.items.forEach(function (i) {
      rows[i.id] = { item_id: i.id, code: i.code, name: i.name, unit: i.unit, category: i.category, price: i.price || 0, active: i.active,
        received: 0, issued: 0, issued_value: 0, balance: i.available_qty, balance_value: 0, moved: false };
    });
    db.movements.forEach(function (m) {
      var r = rows[m.item_id];
      if (!r) return;
      var p = m.created_at.slice(0, n);
      if (p > period) { r.balance -= m.qty; r.moved = true; } else if (p === period) { r.moved = true; if (isReceipt(m)) r.received += m.qty; }
    });
    db.requests.forEach(function (rq) {
      if (rq.created_at.slice(0, n) !== period) return;
      lines(db, rq.id).forEach(function (l) {
        var r = rows[l.item_id];
        if (!r) return;
        r.issued += l.qty;
        r.issued_value = round(r.issued_value + lineValue(db, l));
      });
    });
    var t = { items: 0, issued_items: 0, issued_qty: 0, issued_value: 0, received_qty: 0, balance_qty: 0, balance_value: 0 };
    var list = Object.keys(rows).map(function (k) { return rows[k]; })
      // พัสดุที่ปิดใช้งาน ไม่มีความเคลื่อนไหว และไม่มีของเหลือ ไม่ต้องแสดง
      .filter(function (r) { return r.active || r.moved || r.issued || r.balance; })
      .sort(function (a, b) { return a.code.localeCompare(b.code); });
    list.forEach(function (r) {
      r.balance_value = r.balance > 0 ? round(r.balance * r.price) : 0;
      delete r.moved;
      t.items++;
      if (r.issued) t.issued_items++;
      t.issued_qty += r.issued;
      t.issued_value = round(t.issued_value + r.issued_value);
      t.received_qty += r.received;
      if (r.balance > 0) t.balance_qty += r.balance;
      t.balance_value = round(t.balance_value + r.balance_value);
    });
    return {
      period: period, yearly: n === 4, totals: t, items: list,
      issued: list.filter(function (r) { return r.issued; }).sort(function (a, b) { return b.issued - a.issued || a.code.localeCompare(b.code); }),
    };
  }

  // สรุปมูลค่ารับเข้า / จ่ายออก period = 'YYYY-MM' หรือ 'YYYY'
  // รับเข้า = การรับเข้าสต็อกตามใบส่งของจริงในงวด (ไม่นับยอดยกมาเริ่มต้น) มูลค่าตามราคาของล็อต · จ่ายออก = ใบเบิกในงวด มูลค่าตามราคา ณ วันที่เบิก
  // ใบส่งของชั่วคราวที่ยังไม่ได้ใส่เลขจริง: ไม่รวมในยอดรับเข้า แยกไว้ใน temp (ใส่เลขจริงแล้วจึงนับ ตามวันที่รับเข้า)
  // รับเข้าที่ไม่ได้กรอกเลขใบส่งของ: ไม่รวมในยอดเช่นกัน แยกยอดไว้ใน nodn แต่ยังอยู่ใน receipts (no_dn = true) ให้รายงานไฮไลต์
  function flowSummary(db, period) {
    period = str(period);
    var n = period.length;
    var round = function (x) { return Math.round(x * 100) / 100; };
    var rows = {}, months = {};
    var t = { in_qty: 0, in_value: 0, in_items: 0, in_count: 0, out_qty: 0, out_value: 0, out_items: 0, out_count: 0 };
    if (n === 4) for (var mo = 1; mo <= 12; mo++) months[period + '-' + pad(mo)] = { month: period + '-' + pad(mo), in_qty: 0, in_value: 0, out_qty: 0, out_value: 0 };
    var row = function (id) {
      if (!rows[id]) {
        var it = byId(db.items, id) || { code: '', name: '(ลบแล้ว)', unit: '' };
        rows[id] = { item_id: id, code: it.code, name: it.name, unit: it.unit, in_qty: 0, in_value: 0, out_qty: 0, out_value: 0 };
      }
      return rows[id];
    };
    var receipts = [], temp = { docs: 0, count: 0, qty: 0, value: 0 }, tempNos = {}, nodn = { count: 0, qty: 0, value: 0 };
    db.movements.forEach(function (m) {
      if (!isReceipt(m) || m.created_at.slice(0, n) !== period) return;
      var price = movePrice(db, m);
      var v = round(m.qty * price);
      if (isTempDelivery(m.delivery_no) || (m.temp_no && !str(m.delivery_no))) {
        var no = str(m.delivery_no) || m.temp_no;
        if (!tempNos[no]) { tempNos[no] = 1; temp.docs++; }
        temp.count++; temp.qty += m.qty; temp.value = round(temp.value + v);
        return;
      }
      if (noDeliveryNo(m.delivery_no)) {
        var it = byId(db.items, m.item_id) || { code: '', name: '(ลบแล้ว)', unit: '' };
        nodn.count++; nodn.qty += m.qty; nodn.value = round(nodn.value + v);
        receipts.push({ id: m.id, created_at: m.created_at, item_id: m.item_id, code: it.code, name: it.name, unit: it.unit, qty: m.qty, price: price, value: v,
          supplier: m.supplier, delivery_no: '', expiry_date: m.expiry_date, no_dn: true });
        return;
      }
      var r = row(m.item_id);
      r.in_qty += m.qty; r.in_value = round(r.in_value + v);
      t.in_qty += m.qty; t.in_value = round(t.in_value + v); t.in_count++;
      var x = months[m.created_at.slice(0, 7)];
      if (x) { x.in_qty += m.qty; x.in_value = round(x.in_value + v); }
      receipts.push({ id: m.id, created_at: m.created_at, item_id: m.item_id, code: r.code, name: r.name, unit: r.unit, qty: m.qty, price: price, value: v,
        supplier: m.supplier, delivery_no: m.delivery_no, expiry_date: m.expiry_date });
    });
    db.requests.forEach(function (rq) {
      if (rq.created_at.slice(0, n) !== period) return;
      t.out_count++;
      var x = months[rq.created_at.slice(0, 7)];
      lines(db, rq.id).forEach(function (l) {
        var v = lineValue(db, l);
        var r = row(l.item_id);
        r.out_qty += l.qty; r.out_value = round(r.out_value + v);
        t.out_qty += l.qty; t.out_value = round(t.out_value + v);
        if (x) { x.out_qty += l.qty; x.out_value = round(x.out_value + v); }
      });
    });
    var list = Object.keys(rows).map(function (k) { return rows[k]; }).sort(function (a, b) { return a.code.localeCompare(b.code); });
    list.forEach(function (r) { if (r.in_qty) t.in_items++; if (r.out_qty) t.out_items++; });
    return {
      period: period, yearly: n === 4, totals: t, temp: temp, nodn: nodn, items: list,
      receipts: receipts.sort(function (a, b) { return a.created_at.localeCompare(b.created_at) || a.id - b.id; }),
      months: Object.keys(months).map(function (k) { return months[k]; }),
    };
  }

  // ล็อตที่ใกล้หมดอายุ (วันหมดอายุภายใน months เดือนจาก today 'YYYY-MM-DD') รวมล็อตที่หมดอายุแล้ว
  // ยอดคงเหลือของแต่ละล็อตประมาณแบบเข้าก่อนออกก่อน: ของที่ยังเหลือในคลังเป็นของล็อตที่รับเข้าล่าสุด ล็อตเก่าที่ถูกใช้หมดแล้วไม่ต้องเตือน
  function expiryAlerts(db, today, months) {
    var d = new Date(today + 'T00:00:00');
    var limit = ymd(new Date(d.getFullYear(), d.getMonth() + Number(months || 0), d.getDate()));
    var byItem = {};
    db.movements.forEach(function (m) { if (m.type === 'receive' && m.qty > 0) (byItem[m.item_id] || (byItem[m.item_id] = [])).push(m); });
    var out = [];
    Object.keys(byItem).forEach(function (id) {
      var item = byId(db.items, id);
      if (!item || !item.active) return;
      var left = Math.max(0, item.available_qty);
      byItem[id].sort(function (a, b) { return b.created_at.localeCompare(a.created_at) || b.id - a.id; }).forEach(function (m) {
        var q = Math.min(m.qty, left);
        left -= q;
        if (q > 0 && isDate(m.expiry_date) && m.expiry_date <= limit) {
          out.push({ item_id: item.id, code: item.code, name: item.name, unit: item.unit, qty: q, expiry_date: m.expiry_date,
            days: Math.round((new Date(m.expiry_date + 'T00:00:00') - d) / 864e5), expired: m.expiry_date < today,
            supplier: m.supplier, delivery_no: m.delivery_no, received_at: m.created_at });
        }
      });
    });
    return out.sort(function (a, b) { return a.expiry_date.localeCompare(b.expiry_date) || a.code.localeCompare(b.code); });
  }

  // ---------- ข้อความแจ้งเตือน LINE (ข้อความล้วน ไม่เกิน 5,000 ตัวอักษร) ----------
  function commas(s) { return String(s).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function baht(n) { var p = (Math.round(n * 100) / 100).toFixed(2).split('.'); return commas(p[0]) + '.' + p[1]; }
  function thDay(ymdStr) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymdStr || ''); return m ? Number(m[3]) + '/' + Number(m[2]) + '/' + (Number(m[1]) + 543) : ''; }
  function packNote(item, q) { return item && item.pack_qty > 0 ? ' (' + commas(q * item.pack_qty) + ' ' + (item.pack_unit || 'ชิ้น') + ')' : ''; }
  // ใบเบิกใหม่: เลขที่ ผู้เบิก แผนก รายการ ยอดเงิน และของที่ยอดติดลบ (เบิกของที่หมด)
  function lineRequestText(db, requestId) {
    var r = byId(db.requests, requestId);
    if (!r) return '';
    var dept = find(db.departments, function (d) { return d.name === r.department; });
    var ls = lines(db, r.id);
    var out = ['📦 มีผู้เบิกพัสดุ ' + r.request_no, 'ผู้เบิก: ' + r.borrower_name + ' · ' + (dept && dept.full_name ? dept.full_name + ' (' + r.department + ')' : r.department),
      'เวลา: ' + thaiStamp(r.created_at) + ' น.'];
    if (r.head_name) out.splice(2, 0, 'หัวหน้าแผนก: ' + r.head_name);
    ls.slice(0, 15).forEach(function (l) {
      var it = byId(db.items, l.item_id) || { name: '(ลบแล้ว)', unit: '' };
      out.push('• ' + it.name + ' ×' + commas(l.qty) + ' ' + it.unit + packNote(it, l.qty));
    });
    if (ls.length > 15) out.push('และอีก ' + (ls.length - 15) + ' รายการ');
    out.push('รวม ' + ls.length + ' รายการ · ' + baht(requestValue(db, r.id)) + ' บาท');
    var short = ls.map(function (l) { return byId(db.items, l.item_id); }).filter(function (i) { return i && i.available_qty < 0; });
    if (short.length) out.push('⚠️ ของไม่พอ (ยอดติดลบ): ' + short.map(function (i) { return i.name + ' ' + commas(i.available_qty) + ' ' + i.unit; }).join(', '));
    if (r.note) out.push('หมายเหตุ: ' + r.note);
    return out.join('\n');
  }
  // สรุปประจำวัน: ล็อตใกล้หมดอายุ (ภายใน months เดือน) และของใกล้หมดสต็อก · ไม่มีอะไรต้องแจ้ง = ข้อความว่าง (ไม่ส่ง)
  function lineDailyText(db, today, months) {
    var exp = expiryAlerts(db, today, months);
    var urgent = exp.filter(function (x) { return x.days <= 30; });
    var later = exp.filter(function (x) { return x.days > 30; });
    // ไม่นับของที่ไม่ได้ตั้งจุดสั่งซื้อและยอดเป็น 0 (มีเป็นร้อยรายการ)
    var low = lowStock(db);
    if (!exp.length && !low.length) return '';
    var lot = function (x) {
      var when = x.expired ? 'หมดอายุแล้ว' : x.days === 0 ? 'หมดอายุวันนี้' : 'อีก ' + commas(x.days) + ' วัน';
      return '• ' + x.name + ' ~' + commas(x.qty) + ' ' + x.unit + ' · ' + thDay(x.expiry_date) + ' (' + when + ')';
    };
    var out = ['🔔 สรุปพัสดุประจำวันที่ ' + thDay(today)];
    if (urgent.length) {
      out.push('', '⛔ หมดอายุแล้ว / ภายใน 30 วัน: ' + urgent.length + ' ล็อต');
      urgent.slice(0, 10).forEach(function (x) { out.push(lot(x)); });
      if (urgent.length > 10) out.push('และอีก ' + (urgent.length - 10) + ' ล็อต');
    }
    if (later.length) {
      out.push('', '⏳ ใกล้หมดอายุ (ภายใน ' + months + ' เดือน): ' + later.length + ' ล็อต');
      later.slice(0, 5).forEach(function (x) { out.push(lot(x)); });
      if (later.length > 5) out.push('และอีก ' + (later.length - 5) + ' ล็อต');
    }
    if (low.length) {
      out.push('', '📉 ใกล้หมดสต็อก: ' + low.length + ' รายการ');
      low.slice(0, 10).forEach(function (i) {
        out.push('• ' + i.name + ' เหลือ ' + commas(i.available_qty) + ' ' + i.unit + (i.min_qty ? ' (ขั้นต่ำ ' + commas(i.min_qty) + ')' : ''));
      });
      if (low.length > 10) out.push('และอีก ' + (low.length - 10) + ' รายการ');
    }
    out.push('', 'ดูทั้งหมดได้ที่กระดิ่งแจ้งเตือนในเว็บ (โหมดเจ้าหน้าที่)');
    return out.join('\n');
  }
  // ใบเบิกหลายใบรวมเป็นข้อความเดียว (โหมดสรุปทุกชั่วโมง ประหยัดโควตาข้อความ)
  function lineRequestsDigest(db, ids) {
    var rs = ids.map(function (id) { return byId(db.requests, id); }).filter(Boolean);
    if (!rs.length) return '';
    var total = 0;
    var out = ['📦 มีผู้เบิกพัสดุ ' + rs.length + ' ใบ'];
    rs.slice(0, 20).forEach(function (r) {
      var v = requestValue(db, r.id);
      total += v;
      out.push('• ' + r.request_no + ' ' + r.borrower_name + ' (' + r.department + ') ' + lines(db, r.id).length + ' รายการ · ' + baht(v) + ' บาท');
    });
    if (rs.length > 20) out.push('และอีก ' + (rs.length - 20) + ' ใบ');
    out.push('รวม ' + baht(total) + ' บาท');
    return out.join('\n');
  }

  // คำสั่งค้นหาในแชต LINE (ตอบกลับฟรี ไม่นับโควตา) · ไม่ใช่คำสั่ง = null (ไม่ตอบ)
  var LINE_MENU = ['เมนู', 'สรุป', 'ใกล้หมดอายุ', 'ใกล้หมด', 'เบิกวันนี้', 'ยังไม่รับ'];
  function lineCommand(text) {
    text = str(text).replace(/\s+/g, ' ');
    if (/^(เมนู|ช่วย|ช่วยเหลือ|คำสั่ง|help|menu|\?)$/i.test(text)) return { cmd: 'menu' };
    if (/^(สรุป|สรุปวันนี้)$/.test(text)) return { cmd: 'daily' };
    if (/^(ใกล้หมดอายุ|หมดอายุ|วันหมดอายุ)$/.test(text)) return { cmd: 'expiry' };
    if (/^(ใกล้หมด|ใกล้หมดสต็อก|ของใกล้หมด|ของหมด|หมดสต็อก)$/.test(text)) return { cmd: 'low' };
    if (/^(เบิกวันนี้|วันนี้|ใบเบิกวันนี้)$/.test(text)) return { cmd: 'today' };
    if (/^(ยังไม่รับ|ยังไม่เซ็น|ค้างรับ)$/.test(text)) return { cmd: 'pending' };
    var m = /^(เช็ค|เช็ก|เชค|ค้นหา|หา|สต็อก|สต๊อก|ยอด|stock|check)\s*(.*)$/i.exec(text);
    return m ? { cmd: 'search', q: m[2] } : null;
  }
  // ใกล้หมด = ถึงจุดสั่งซื้อที่ตั้งไว้ หรือยอดติดลบ (เบิกของที่หมด)
  function lowStock(db) {
    return db.items.filter(function (i) { return i.active && (i.available_qty < 0 || (i.min_qty > 0 && i.available_qty <= i.min_qty)); })
      .sort(function (a, b) { return a.available_qty - b.available_qty || a.code.localeCompare(b.code); });
  }
  function searchItems(db, q) {
    q = str(q).toLowerCase();
    var words = q.split(' ');
    return db.items.filter(function (i) {
      var hay = (i.code + ' ' + i.name + ' ' + i.category).toLowerCase();
      return i.active && words.every(function (w) { return hay.indexOf(w) >= 0; });
    }).sort(function (a, b) { return (b.code.toLowerCase() === q) - (a.code.toLowerCase() === q) || a.name.length - b.name.length || a.code.localeCompare(b.code); });
  }
  function expiryWhen(x) { return x.expired ? 'หมดอายุแล้ว' : x.days === 0 ? 'หมดอายุวันนี้' : 'อีก ' + commas(x.days) + ' วัน'; }
  function todayRequests(db, today) { return db.requests.filter(function (r) { return r.created_at.slice(0, 10) === today; }); }
  function pendingRequests(db) {
    return db.requests.filter(function (r) { return !r.received_at; }).sort(function (a, b) { return b.created_at.localeCompare(a.created_at); });
  }
  function stockFlag(i) {
    return i.available_qty < 0 ? 'neg' : i.available_qty === 0 ? 'out' : (i.min_qty > 0 && i.available_qty <= i.min_qty) ? 'low' : 'ok';
  }

  function lineMenuText() {
    return ['📋 คำสั่งที่พิมพ์ได้', '• เช็ค <ชื่อหรือรหัส> — ดูยอดคงเหลือ เช่น "เช็ค ถุงมือ"', '• สรุป — ใกล้หมดอายุ + ใกล้หมดสต็อก',
      '• ใกล้หมดอายุ — ล็อตที่หมดอายุภายในช่วงที่ตั้งไว้', '• ใกล้หมด — ของที่ถึงจุดสั่งซื้อหรือยอดติดลบ', '• เบิกวันนี้ — ใบเบิกของวันนี้',
      '• ยังไม่รับ — ใบเบิกที่ยังไม่ติ๊กรับของ/เซ็น', '• สถานะ — การตั้งค่าแจ้งเตือน', '• ยกเลิกแจ้งเตือน — หยุดรับที่แชตนี้', '', 'หรือกดปุ่มด้านล่างได้เลย'].join('\n');
  }
  function lineQueryText(db, text, today, months) {
    var c = lineCommand(text);
    if (!c) return '';
    var more = function (out, n, shown, unit) { if (n > shown) out.push('และอีก ' + commas(n - shown) + ' ' + unit + ' (ดูทั้งหมดในเว็บ)'); };
    if (c.cmd === 'menu') return lineMenuText();
    if (c.cmd === 'daily') return lineDailyText(db, today, months) || '✅ ไม่มีของใกล้หมดอายุหรือใกล้หมดสต็อก';
    if (c.cmd === 'expiry') {
      var exp = expiryAlerts(db, today, months);
      if (!exp.length) return '✅ ไม่มีล็อตที่จะหมดอายุภายใน ' + months + ' เดือน';
      var o1 = ['⏳ ล็อตหมดอายุ/ใกล้หมดอายุ (ภายใน ' + months + ' เดือน): ' + exp.length + ' ล็อต'];
      exp.slice(0, 30).forEach(function (x) {
        o1.push((x.days <= 30 ? '⛔ ' : '• ') + x.name + ' ~' + commas(x.qty) + ' ' + x.unit + ' · ' + thDay(x.expiry_date) + ' (' + expiryWhen(x) + ')');
      });
      more(o1, exp.length, 30, 'ล็อต');
      return o1.join('\n');
    }
    if (c.cmd === 'low') {
      var low = lowStock(db);
      if (!low.length) return '✅ ไม่มีของที่ถึงจุดสั่งซื้อ (เฉพาะรายการที่ตั้งขั้นต่ำไว้)';
      var o2 = ['📉 ใกล้หมดสต็อก: ' + low.length + ' รายการ'];
      low.slice(0, 30).forEach(function (i) {
        o2.push('• ' + i.name + ' เหลือ ' + commas(i.available_qty) + ' ' + i.unit + (i.min_qty ? ' (ขั้นต่ำ ' + commas(i.min_qty) + ')' : ''));
      });
      more(o2, low.length, 30, 'รายการ');
      return o2.join('\n');
    }
    if (c.cmd === 'today') {
      var rs = todayRequests(db, today);
      if (!rs.length) return 'วันนี้ (' + thDay(today) + ') ยังไม่มีผู้เบิก';
      return lineRequestsDigest(db, rs.map(function (r) { return r.id; })).replace(/^📦 มีผู้เบิกพัสดุ/, '📦 วันนี้ ' + thDay(today) + ' เบิกแล้ว') +
        '\n✓ รับของ/เซ็นแล้ว ' + rs.filter(function (r) { return r.received_at; }).length + ' ใบ';
    }
    if (c.cmd === 'pending') {
      var wait = pendingRequests(db);
      if (!wait.length) return '✅ ทุกใบเบิกติ๊กรับของ/เซ็นแล้ว';
      var o3 = ['📝 ยังไม่ติ๊กรับของ/เซ็น: ' + wait.length + ' ใบ (ล่าสุดก่อน)'];
      wait.slice(0, 20).forEach(function (r) { o3.push('• ' + r.request_no + ' ' + r.borrower_name + ' (' + r.department + ') · ' + thaiStamp(r.created_at).slice(0, -3) + ' น.'); });
      more(o3, wait.length, 20, 'ใบ');
      return o3.join('\n');
    }
    if (!c.q) return 'พิมพ์ชื่อหรือรหัสพัสดุต่อท้าย เช่น "เช็ค ถุงมือ" หรือ "เช็ค MD-005"';
    var hit = searchItems(db, c.q);
    if (!hit.length) return 'ไม่พบพัสดุ "' + c.q + '" ลองพิมพ์คำสั้นลง เช่น ชื่อบางส่วน หรือรหัสพัสดุ';
    var exps = expiryAlerts(db, today, months);
    var o4 = ['🔎 ผลค้นหา "' + c.q + '": ' + hit.length + ' รายการ'];
    hit.slice(0, 10).forEach(function (i) {
      var flag = { neg: '⚠️ ติดลบ ', out: '⛔ หมด ', low: '📉 ใกล้หมด ', ok: '' }[stockFlag(i)];
      o4.push('', '• ' + i.name + ' [' + i.code + ']', '  คงเหลือ ' + flag + commas(i.available_qty) + ' ' + i.unit + packNote(i, i.available_qty) +
        (i.min_qty ? ' · ขั้นต่ำ ' + commas(i.min_qty) : '') + (i.location ? ' · ที่เก็บ ' + i.location : ''));
      var e = exps.filter(function (x) { return x.item_id === i.id; })[0];
      if (e) o4.push('  ⏳ ล็อตใกล้หมดอายุ ' + thDay(e.expiry_date) + (e.expired ? ' (หมดอายุแล้ว)' : ' (อีก ' + commas(e.days) + ' วัน)'));
    });
    more(o4, hit.length, 10, 'รายการ — พิมพ์คำให้ละเอียดขึ้น');
    return o4.join('\n');
  }

  // ---------- ข้อความแบบการ์ด (LINE Flex Message) อ่านง่ายกว่าข้อความล้วน ----------
  // คืน { type: 'flex', altText, contents } · altText = ข้อความที่เห็นในการแจ้งเตือนบนมือถือ (ไม่เกิน 400 ตัวอักษร)
  var FX = { blue: '#0071e3', teal: '#0f766e', red: '#d92d20', amber: '#b54708', orange: '#c4320a', green: '#067647', gray: '#667085', ink: '#1d2939', line: '#eaecf0' };
  function fxExt(x, o) { for (var k in o || {}) if (o[k] !== undefined) x[k] = o[k]; return x; }
  function fxText(t, o) { return fxExt({ type: 'text', text: str(t) || '-', wrap: true, size: 'md', color: FX.ink }, o); }
  function fxBox(layout, contents, o) { return fxExt({ type: 'box', layout: layout, contents: contents }, o); }
  function fxSep(margin) { return { type: 'separator', margin: margin || 'md', color: FX.line }; }
  // แถว: ชื่อ (ตัวหนา) + บรรทัดรอง (สีเทา) ด้านซ้าย · ค่าเด่นชิดขวา
  function fxRow(left, sub, right, color) {
    var l = [fxText(left, { weight: 'bold' })];
    if (sub) l.push(fxText(sub, { size: 'sm', color: FX.gray }));
    return fxBox('horizontal', [fxBox('vertical', l, { flex: 7 }),
      fxText(right, { flex: 4, align: 'end', gravity: 'center', weight: 'bold', color: color || FX.ink })], { spacing: 'md', margin: 'md' });
  }
  function fxKV(k, v, color) {
    return fxBox('horizontal', [fxText(k, { flex: 3, color: FX.gray }), fxText(v, { flex: 7, color: color || FX.ink })], { spacing: 'md' });
  }
  function fxHead(t, color) { return fxText(t, { weight: 'bold', color: color, margin: 'xl' }); }
  function fxMore(n, shown, unit) { return n > shown ? [fxText('และอีก ' + commas(n - shown) + ' ' + unit + ' (ดูทั้งหมดในเว็บ)', { size: 'sm', color: FX.gray, margin: 'md' })] : []; }
  function fxStat(n, label, color) {
    return fxBox('vertical', [fxText(commas(n), { size: 'xxl', weight: 'bold', color: color, align: 'center' }), fxText(label, { size: 'xs', color: FX.gray, align: 'center' })],
      { flex: 1, backgroundColor: color + '14', cornerRadius: 'md', paddingAll: '8px' });
  }
  function fxBubble(title, sub, color, body, foot, size) {
    var head = [fxText(title, { color: '#ffffff', weight: 'bold', size: 'xl' })];
    if (sub) head.push(fxText(sub, { color: '#ffffffd9', size: 'sm' }));
    var b = { type: 'bubble', size: size || 'giga', header: fxBox('vertical', head, { backgroundColor: color, paddingAll: '18px', spacing: 'xs' }),
      body: fxBox('vertical', body, { paddingAll: '18px' }) };
    if (foot) b.footer = fxBox('vertical', [fxText(foot, { size: 'xs', color: FX.gray, align: 'center' })], { paddingAll: '12px' });
    return b;
  }
  // การ์ดข้อความสั้น: tone = ok (เขียว) | warn (ส้ม) | bad (แดง) | info (ฟ้า) | off (เทา)
  function lineNote(title, text, tone) {
    var color = { ok: FX.green, warn: FX.amber, bad: FX.red, off: FX.gray }[tone] || FX.blue;
    return fxMsg(title + '\n' + text, fxBubble(title, null, color, [fxText(text, { size: 'lg' })]));
  }
  function fxMsg(alt, contents) { return { type: 'flex', altText: str(alt).slice(0, 400) || 'แจ้งเตือนพัสดุ', contents: contents }; }

  function fxLot(x) {
    return fxRow(x.name, '~' + commas(x.qty) + ' ' + x.unit + ' · หมดอายุ ' + thDay(x.expiry_date), expiryWhen(x), x.days <= 30 ? FX.red : FX.amber);
  }
  function fxLow(i) {
    return fxRow(i.name, i.code + (i.min_qty ? ' · ขั้นต่ำ ' + commas(i.min_qty) : ''), 'เหลือ ' + commas(i.available_qty) + ' ' + i.unit, i.available_qty <= 0 ? FX.red : FX.amber);
  }
  // การ์ดแจ้งเตือนของใกล้หมดอายุ/ใกล้หมดสต็อก · lim = จำนวนแถวสูงสุดของแต่ละหมวด
  function fxAlerts(db, today, months, title, lim, opt) {
    var exp = opt.exp ? expiryAlerts(db, today, months) : [];
    var urgent = exp.filter(function (x) { return x.days <= 30; });
    var later = exp.filter(function (x) { return x.days > 30; });
    var low = opt.low ? lowStock(db) : [];
    if (!exp.length && !low.length) return null;
    var stats = [];
    if (opt.exp) stats.push(fxStat(urgent.length, 'หมดอายุ ≤30 วัน', FX.red), fxStat(later.length, 'ใกล้หมดอายุ', FX.amber));
    if (opt.low) stats.push(fxStat(low.length, 'ใกล้หมดสต็อก', FX.orange));
    var body = [fxBox('horizontal', stats, { spacing: 'sm' })];
    if (urgent.length) body = body.concat([fxHead('⛔ หมดอายุแล้ว / ภายใน 30 วัน', FX.red)], urgent.slice(0, lim[0]).map(fxLot), fxMore(urgent.length, lim[0], 'ล็อต'));
    if (later.length) body = body.concat([fxHead('⏳ ใกล้หมดอายุ (ภายใน ' + months + ' เดือน)', FX.amber)], later.slice(0, lim[1]).map(fxLot), fxMore(later.length, lim[1], 'ล็อต'));
    if (low.length) body = body.concat([fxHead('📉 ใกล้หมดสต็อก', FX.orange)], low.slice(0, lim[2]).map(fxLow), fxMore(low.length, lim[2], 'รายการ'));
    return fxBubble(title, 'ประจำวันที่ ' + thDay(today), urgent.length ? FX.red : FX.amber, body, 'ดูทั้งหมดได้ที่กระดิ่งแจ้งเตือนในเว็บ (โหมดเจ้าหน้าที่)');
  }
  function fxRequests(db, rs, title, sub, color, withStats) {
    var total = 0;
    var rows = rs.slice(0, 20).map(function (r) {
      var v = requestValue(db, r.id);
      return fxRow(r.request_no + ' ' + r.borrower_name, r.department + ' · ' + lines(db, r.id).length + ' รายการ' + (r.received_at ? ' · ✓ รับแล้ว' : ''),
        baht(v) + ' ฿', r.received_at ? FX.green : FX.ink);
    });
    rs.forEach(function (r) { total += requestValue(db, r.id); });
    var body = [];
    if (withStats) {
      var got = rs.filter(function (r) { return r.received_at; }).length;
      body.push(fxBox('horizontal', [fxStat(rs.length, 'ใบเบิก', FX.teal), fxStat(got, 'รับของ/เซ็นแล้ว', FX.green), fxStat(rs.length - got, 'ยังไม่รับ', FX.amber)], { spacing: 'sm', margin: 'none' }));
    }
    body = body.concat(rows, fxMore(rs.length, 20, 'ใบ'), [fxSep('lg'),
      fxBox('horizontal', [fxText('รวมทั้งหมด', { weight: 'bold' }), fxText(baht(total) + ' บาท', { weight: 'bold', align: 'end', color: FX.teal })], { margin: 'md' })]);
    return fxBubble(title, sub, color, body);
  }
  function fxItem(db, i, exps) {
    var f = stockFlag(i);
    var color = { neg: FX.red, out: FX.red, low: FX.amber, ok: FX.green }[f];
    var label = { neg: '⚠️ ยอดติดลบ', out: '⛔ หมด', low: '📉 ใกล้หมด', ok: '✅ พร้อมเบิก' }[f];
    var body = [fxText('คงเหลือ', { size: 'sm', color: FX.gray }),
      fxText(commas(i.available_qty) + ' ' + i.unit, { size: '4xl', weight: 'bold', color: color }),
      fxText(label + (i.pack_qty > 0 ? ' · ' + packNote(i, i.available_qty).replace(/^ \(|\)$/g, '') : ''), { size: 'md', weight: 'bold', color: color }),
      fxSep('lg'), fxBox('vertical', [fxKV('ขั้นต่ำ', i.min_qty ? commas(i.min_qty) + ' ' + i.unit : 'ไม่ได้ตั้ง'), fxKV('ที่เก็บ', i.location || '-'), fxKV('หมวด', i.category || '-')],
        { spacing: 'sm', margin: 'lg' })];
    var e = exps.filter(function (x) { return x.item_id === i.id; })[0];
    if (e) body.push(fxBox('vertical', [fxKV('หมดอายุ', thDay(e.expiry_date) + ' (' + expiryWhen(e) + ')', e.days <= 30 ? FX.red : FX.amber)], { margin: 'sm' }));
    return fxBubble(i.name, i.code, color, body);
  }
  function fxMenu() {
    var btn = function (t, i) {
      var b = { type: 'button', style: i ? 'secondary' : 'primary', height: 'md', action: { type: 'message', label: t, text: t } };
      if (!i) b.color = FX.blue;
      return b;
    };
    var body = [fxText('🔎 ค้นหาพัสดุ: พิมพ์ "เช็ค" ตามด้วยชื่อหรือรหัส', { weight: 'bold' }), fxText('เช่น เช็ค ถุงมือ · เช็ค MD-005', { size: 'sm', color: FX.gray }),
      fxBox('vertical', ['สรุป', 'ใกล้หมดอายุ', 'ใกล้หมด', 'เบิกวันนี้', 'ยังไม่รับ', 'สถานะ'].map(btn), { spacing: 'sm', margin: 'lg' })];
    return fxBubble('📋 เมนูค้นหาพัสดุ', 'กดปุ่ม หรือพิมพ์คำสั่งในแชตนี้', FX.blue, body, 'หยุดรับแจ้งเตือน: พิมพ์ "ยกเลิกแจ้งเตือน"');
  }
  // ผลคำสั่งค้นหา: { text, flex } · ไม่ใช่คำสั่ง = null · ทุกคำตอบเป็นการ์ด (ข้อความสั้น เช่น ไม่พบ = การ์ดข้อความ)
  function lineQuery(db, text, today, months) {
    var t = lineQueryText(db, text, today, months);
    if (!t) return null;
    var c = lineCommand(text);
    var x = null;
    if (c.cmd === 'menu') x = fxMenu();
    else if (c.cmd === 'daily') x = fxAlerts(db, today, months, '🔔 สรุปพัสดุ', [10, 5, 10], { exp: true, low: true });
    else if (c.cmd === 'expiry') x = fxAlerts(db, today, months, '⏳ ล็อตหมดอายุ/ใกล้หมดอายุ', [15, 15, 0], { exp: true });
    else if (c.cmd === 'low') x = fxAlerts(db, today, months, '📉 ใกล้หมดสต็อก', [0, 0, 30], { low: true });
    else if (c.cmd === 'today') {
      var rs = todayRequests(db, today);
      if (rs.length) x = fxRequests(db, rs, '📦 ใบเบิกวันนี้', thDay(today), FX.teal, true);
    } else if (c.cmd === 'pending') {
      var wait = pendingRequests(db);
      if (wait.length) {
        x = fxBubble('📝 ยังไม่ติ๊กรับของ/เซ็น', wait.length + ' ใบ (ล่าสุดก่อน)', FX.amber,
          wait.slice(0, 20).map(function (r) { return fxRow(r.request_no + ' ' + r.borrower_name, r.department, thaiStamp(r.created_at).slice(0, -3) + ' น.', FX.gray); })
            .concat(fxMore(wait.length, 20, 'ใบ')));
      }
    } else if (c.q) {
      var hit = searchItems(db, c.q);
      if (hit.length) {
        var exps = expiryAlerts(db, today, months);
        var cards = hit.slice(0, 10).map(function (i) { return fxItem(db, i, exps); });
        if (hit.length > 10) cards.push(fxBubble('และอีก ' + commas(hit.length - 10) + ' รายการ', null, FX.gray, [fxText('พิมพ์คำค้นให้ละเอียดขึ้น เช่น ใส่ขนาดหรือรหัสพัสดุ')]));
        x = cards.length === 1 ? cards[0] : { type: 'carousel', contents: cards };
      }
    }
    if (!x) {
      var title = { daily: '🔔 สรุปพัสดุ', expiry: '⏳ ใกล้หมดอายุ', low: '📉 ใกล้หมดสต็อก', today: '📦 ใบเบิกวันนี้', pending: '📝 ยังไม่รับของ', search: '🔎 ค้นหาพัสดุ' }[c.cmd];
      return { text: t, flex: lineNote(title, t.replace(/^✅ /, ''), /^✅/.test(t) ? 'ok' : /^ไม่พบ/.test(t) ? 'warn' : 'info') };
    }
    return { text: t, flex: fxMsg(t, x) };
  }
  // การ์ดแจ้งเตือน (push): ใบเบิกใหม่ · สรุปหลายใบ · สรุปประจำวัน — ไม่มีข้อมูล = null
  function lineRequestFlex(db, requestId) {
    var r = byId(db.requests, requestId);
    if (!r) return null;
    var dept = find(db.departments, function (d) { return d.name === r.department; });
    var ls = lines(db, r.id);
    var body = [fxBox('vertical', [fxKV('ผู้เบิก', r.borrower_name)].concat(r.head_name ? [fxKV('หัวหน้า', r.head_name)] : [], [fxKV('แผนก', dept && dept.full_name ? dept.full_name + ' (' + r.department + ')' : r.department),
      fxKV('เวลา', thaiStamp(r.created_at) + ' น.')]), { spacing: 'sm' }), fxHead('รายการ (' + ls.length + ')', FX.teal)];
    ls.slice(0, 15).forEach(function (l) {
      var it = byId(db.items, l.item_id) || { name: '(ลบแล้ว)', unit: '' };
      body.push(fxRow(it.name, packNote(it, l.qty).replace(/^ \(|\)$/g, ''), '×' + commas(l.qty) + ' ' + it.unit));
    });
    body = body.concat(fxMore(ls.length, 15, 'รายการ'), [fxSep('lg'),
      fxBox('horizontal', [fxText('รวม', { weight: 'bold' }), fxText(baht(requestValue(db, r.id)) + ' บาท', { weight: 'bold', align: 'end', color: FX.teal })], { margin: 'md' })]);
    var short = ls.map(function (l) { return byId(db.items, l.item_id); }).filter(function (i) { return i && i.available_qty < 0; });
    if (short.length) {
      body.push(fxBox('vertical', [fxText('⚠️ ของไม่พอ (ยอดติดลบ)', { weight: 'bold', color: FX.red })].concat(short.map(function (i) {
        return fxText(i.name + ' ' + commas(i.available_qty) + ' ' + i.unit, { size: 'sm', color: FX.red });
      })), { backgroundColor: FX.red + '14', cornerRadius: 'md', paddingAll: '10px', margin: 'lg' }));
    }
    if (r.note) body.push(fxBox('vertical', [fxKV('หมายเหตุ', r.note)], { margin: 'lg' }));
    return fxMsg(lineRequestText(db, requestId), fxBubble('📦 มีผู้เบิกพัสดุ', r.request_no, FX.teal, body));
  }
  function lineDigestFlex(db, ids) {
    var rs = ids.map(function (id) { return byId(db.requests, id); }).filter(Boolean);
    return rs.length ? fxMsg(lineRequestsDigest(db, ids), fxRequests(db, rs, '📦 มีผู้เบิกพัสดุ ' + rs.length + ' ใบ', 'สรุปรวมรอบล่าสุด', FX.teal)) : null;
  }
  function lineDailyFlex(db, today, months) {
    var x = fxAlerts(db, today, months, '🔔 สรุปพัสดุประจำวัน', [10, 5, 10], { exp: true, low: true });
    return x ? fxMsg(lineDailyText(db, today, months), x) : null;
  }

  // ข้อมูลบริษัทผู้จำหน่าย: การส่งของ (รับเข้าที่ระบุบริษัท ไม่นับยอดยกมา) มูลค่ารวม มูลค่าในปี year พัสดุที่ส่ง และประวัติแยกตามใบส่งของ
  function supplierSummary(db, year) {
    year = str(year);
    var round = function (x) { return Math.round(x * 100) / 100; };
    var out = {};
    var get = function (name) {
      if (!out[name]) {
        var s = find(db.suppliers, function (x) { return x.name === name; });
        out[name] = { name: name, contact: s ? s.contact : '', phone: s ? s.phone : '', email: s ? s.email : '', note: s ? s.note : '', listed: !!s,
          receipts: 0, qty: 0, value: 0, year_value: 0, last_date: '', items: {}, docs: {}, active: !s || s.active !== 0 };
      }
      return out[name];
    };
    db.suppliers.forEach(function (s) { get(s.name); });
    db.movements.forEach(function (m) {
      if (!isReceipt(m) || !str(m.supplier)) return;
      var s = get(m.supplier);
      var item = byId(db.items, m.item_id) || { code: '', name: '(ลบแล้ว)', unit: '' };
      var price = movePrice(db, m);
      var v = round(m.qty * price);
      s.receipts++; s.qty += m.qty; s.value = round(s.value + v);
      if (year && m.created_at.slice(0, 4) === year) s.year_value = round(s.year_value + v);
      if (m.created_at > s.last_date) s.last_date = m.created_at;
      var it = s.items[m.item_id] || (s.items[m.item_id] = { item_id: m.item_id, code: item.code, name: item.name, unit: item.unit, qty: 0, value: 0, times: 0, last_price: 0, last_date: '' });
      it.qty += m.qty; it.value = round(it.value + v); it.times++;
      if (m.created_at >= it.last_date) { it.last_date = m.created_at; it.last_price = price; }
      // ใบส่งของ 1 ใบ = 1 ครั้งที่ส่งของ (ไม่มีเลขใบส่งของ: นับตามวันที่)
      var key = str(m.delivery_no) || m.created_at.slice(0, 10);
      var d = s.docs[key] || (s.docs[key] = { delivery_no: str(m.delivery_no), date: m.created_at, lines: [], qty: 0, value: 0 });
      if (m.created_at < d.date) d.date = m.created_at;
      d.lines.push({ id: m.id, item_id: item.id, code: item.code, name: item.name, unit: item.unit, qty: m.qty, price: price, value: v, expiry_date: m.expiry_date, date: m.created_at, by: m.by });
      if (m.by && (d.by || []).indexOf(m.by) < 0) (d.by || (d.by = [])).push(m.by);
      d.qty += m.qty; d.value = round(d.value + v);
    });
    return Object.keys(out).map(function (k) {
      var s = out[k];
      s.items = Object.keys(s.items).map(function (i) { return s.items[i]; }).sort(function (a, b) { return b.value - a.value || b.qty - a.qty; });
      s.docs = Object.keys(s.docs).map(function (i) { return s.docs[i]; }).sort(function (a, b) { return b.date.localeCompare(a.date); });
      s.deliveries = s.docs.length;
      return s;
    }).sort(function (a, b) { return b.value - a.value || a.name.localeCompare(b.name); });
  }

  // รายงานบัญชีวัสดุประจำปี (แบบฟอร์มตรวจสอบพัสดุ) ช่วง start..end ('YYYY-MM-DD' เช่น ปีงบประมาณ 1 ต.ค. – 30 ก.ย.)
  // (2) รับ = รับเข้าจากบริษัทตามใบส่งของในงวด (มูลค่าตามราคาของล็อต = ตรงกับใบส่งของ)
  // (3) จ่าย = ใบเบิกในงวด · (4) คงเหลือ = ยอด ณ สิ้นงวด
  // (1) ยกมา = (4) − (2) + (3) · รวมยอดยกมาที่ลงเป็นรับเข้า การตรวจนับ/ปรับยอด และของคืน (ไม่ใช่การซื้อหรือการเบิก) ไว้ในยอดยกมา
  // ตามสูตรในแบบฟอร์ม (1) + (2) − (3) = (4) · มูลค่าช่องอื่น = จำนวน × ราคาต่อหน่วยปัจจุบัน
  // (3) จ่าย คิดเต็มจำนวนที่เบิก (รวมส่วนที่เบิกตอนยอดติดลบ) · ยอดคงเหลือติดลบ = มูลค่าติดลบ (จ่ายไปก่อน รอรับเข้า) สูตรจึงลงตัวเสมอ
  function ledgerSummary(db, start, end) {
    var round = function (x) { return Math.round(x * 100) / 100; };
    var rows = {};
    db.items.forEach(function (i) {
      rows[i.id] = { item_id: i.id, code: i.code, name: i.name, unit: i.unit, price: i.price || 0, active: i.active,
        close_qty: i.available_qty, in_qty: 0, in_value: 0, out_qty: 0, adjusted: 0, moved: false };
    });
    var adj = { carry: 0, return: 0, void: 0, adjust: 0 };
    db.movements.forEach(function (m) {
      var r = rows[m.item_id];
      if (!r) return;
      var d = m.created_at.slice(0, 10);
      if (d > end) r.close_qty -= m.qty;
      if (d < start || d > end) return;
      r.moved = true;
      var k = receiveKind(m);
      if (k === 'receipt') { r.in_qty += m.qty; r.in_value = round(r.in_value + m.qty * movePrice(db, m)); return; }
      // รายการที่ไม่ใช่การรับจากบริษัทหรือการเบิก: นับรวมในยอดยกมา
      if (k) { if (m.note !== OPENING) { adj[k]++; r.adjusted++; } } else if (m.type === 'adjust' || m.type === 'lost') { if (m.qty) { adj.adjust++; r.adjusted++; } }
    });
    db.requests.forEach(function (rq) {
      var d = rq.created_at.slice(0, 10);
      if (d < start || d > end) return;
      lines(db, rq.id).forEach(function (l) { var r = rows[l.item_id]; if (r) { r.out_qty += l.qty; r.moved = true; } });
    });
    var t = { open_value: 0, in_value: 0, out_value: 0, close_value: 0, in_qty: 0 };
    var list = Object.keys(rows).map(function (k) { return rows[k]; })
      .map(function (r) { r.open_qty = r.close_qty - r.in_qty + r.out_qty; return r; })
      .filter(function (r) { return r.active || r.moved || r.open_qty || r.close_qty; })
      .sort(function (a, b) { return a.code.localeCompare(b.code); });
    list.forEach(function (r) {
      r.open_value = round(r.open_qty * r.price);
      r.out_value = round(r.out_qty * r.price);
      r.close_value = round(r.close_qty * r.price);
      ['open', 'in', 'out', 'close'].forEach(function (k) { t[k + '_value'] = round(t[k + '_value'] + r[k + '_value']); });
      t.in_qty += r.in_qty;
      delete r.moved;
    });
    t.adjusted_items = list.filter(function (r) { return r.adjusted; }).length;
    return { start: start, end: end, items: list, totals: t, adjustments: adj };
  }

  // ปรับราคา/ยอดตามรายงานบัญชีวัสดุ (เช่น REPORT_2569) และเพิ่มรายชื่อบริษัท — รันซ้ำได้ (รายการที่ตรงแล้วไม่เปลี่ยน)
  // data.items = [[รหัสในระบบ, รหัสในรายงาน, ชื่อ, ราคาต่อหน่วย, 1 = ปรับจำนวนเป็น 0]] · ชื่อในระบบต้องคล้ายชื่อในข้อมูล (กันจับผิดรายการ)
  function supplierKey(s) {
    return str(s).toLowerCase().replace(/บริษัท|จำกัด|\(มหาชน\)|มหาชน|หจก\.?|co\.?,?\s*ltd\.?|ltd\.?|[\s.,()\-\/]/g, '');
  }
  function similar(a, b) {
    var grams = function (s) { s = s.toLowerCase().replace(/\*\*|\([^)]*\)|[\s.,\-_/"'*]/g, ''); var g = {}; for (var i = 0; i < s.length - 1; i++) g[s.substr(i, 2)] = (g[s.substr(i, 2)] || 0) + 1; return g; };
    var A = grams(a), B = grams(b), na = 0, nb = 0, both = 0;
    Object.keys(A).forEach(function (k) { na += A[k]; if (B[k]) both += Math.min(A[k], B[k]); });
    Object.keys(B).forEach(function (k) { nb += B[k]; });
    return na + nb ? (2 * both) / (na + nb) : 1;
  }
  function applyReport(db, data, opts) {
    opts = opts || {};
    var ctx = { now: opts.now || new Date() };
    var res = { priced: [], zeroed: [], suppliers: [], missing: [], mismatch: [], same: 0 };
    data.items.forEach(function (x) {
      var item = find(db.items, function (i) { return i.code === x[0]; });
      if (!item) { res.missing.push({ code: x[0], report: x[1], name: x[2] }); return; }
      if (similar(item.name, x[2]) < 0.5) { res.mismatch.push({ code: x[0], report: x[1], name: item.name, expected: x[2] }); return; }
      var price = money(x[3]);
      var changed = false;
      if ((item.price || 0) !== price) { res.priced.push({ code: item.code, name: item.name, from: item.price || 0, to: price }); item.price = price; changed = true; }
      if (x[4] && item.available_qty !== 0) {
        res.zeroed.push({ code: item.code, name: item.name, from: item.available_qty });
        moveStock(db, ctx, { item_id: item.id, type: 'adjust', delta: -item.available_qty, allowNegative: true, note: data.note });
        changed = true;
      }
      if (!changed) res.same++;
    });
    var keys = {};
    db.suppliers.forEach(function (s) { keys[supplierKey(s.name)] = true; });
    (data.suppliers || []).forEach(function (n) {
      var k = supplierKey(n);
      if (!k || keys[k]) return;
      keys[k] = true;
      db.suppliers.push({ name: str(n), contact: '', phone: '', email: '', note: '' });
      res.suppliers.push(str(n));
    });
    return res;
  }

  // สร้างฐานข้อมูลตั้งต้นจาก SEED_DATA (ไฟล์ seed-data.js / SeedData.gs)
  function seed(now, data) {
    if (!data) data = typeof SEED_DATA !== 'undefined' ? SEED_DATA : { departments: [], categories: [], items: [] };
    var db = emptyDb();
    data.departments.forEach(function (d) { db.departments.push({ name: d[0], full_name: d[1] || '' }); });
    data.categories.forEach(function (n) { db.categories.push({ name: n }); });
    addNames(db, 'units', DEFAULT_UNITS);
    var ctx = { now: now || new Date(), isAdmin: true };
    data.items.forEach(function (x) {
      run(db, 'saveItem', { code: x[0], name: x[1], category: x[2], unit: x[3], initial_qty: x[4], min_qty: x[5], location: x[6], note: OPENING }, ctx);
    });
    return db;
  }

  // เริ่มใช้งานจริง: ล้างใบเบิกและประวัติสต็อกทั้งหมด ตั้งยอดทุกรายการเป็น 0
  // เก็บรายชื่อพัสดุ (ชื่อ รหัส หน่วย หมวดหมู่ ที่เก็บ จุดเตือน) รายชื่อแผนก และหมวดหมู่ไว้เหมือนเดิม
  function resetForLaunch(db) {
    var cleared = { requests: db.requests.length, movements: db.movements.length };
    db.requests = [];
    db.request_items = [];
    db.movements = [];
    db.items.forEach(function (i) { i.available_qty = 0; });
    return cleared;
  }

  // แทนที่รายการพัสดุทั้งหมดด้วยไฟล์ Stock ใหม่ (SEED_DATA): ล้างใบเบิกและประวัติสต็อก
  // พัสดุและยอดคงเหลือเป็นไปตามไฟล์ (บันทึกเป็น "รับเข้า ยอดยกมาเริ่มต้น") เก็บรายชื่อแผนกเดิมไว้
  function replaceStock(db, data, now) {
    var fresh = seed(now, { departments: [], categories: [], items: data.items });
    var before = { items: db.items.length, requests: db.requests.length };
    db.items = fresh.items;
    db.movements = fresh.movements;
    db.requests = [];
    db.request_items = [];
    addNames(db, 'units', fresh.units.map(function (u) { return u.name; }));
    addNames(db, 'locations', fresh.locations.map(function (u) { return u.name; }));
    (data.categories || []).forEach(function (n) {
      if (!find(db.categories, function (c) { return c.name === n; })) db.categories.push({ name: n });
    });
    return before;
  }

  return { sha256: sha256, staffLogin: staffLogin, staffRun: staffRun, staffList: staffList, STAFF_ACTIONS: STAFF_ACTIONS, MASTER_USER: MASTER_USER,
    similarItems: similarItems, STAGE: STAGE, requestStage: requestStage, myRequests: myRequests, ticketCode: ticketCode, parseTicket: parseTicket, findTicket: findTicket, scanChar: scanChar, printQueue: printQueue, todayWork: todayWork, nearReceipts: nearReceipts, lineNote: lineNote, lineQuery: lineQuery, lineRequestFlex: lineRequestFlex, lineDigestFlex: lineDigestFlex, lineDailyFlex: lineDailyFlex, lineQueryText: lineQueryText, LINE_MENU: LINE_MENU, lineRequestText: lineRequestText, lineDailyText: lineDailyText, lineRequestsDigest: lineRequestsDigest, guessPack: guessPack, budgetSummary: budgetSummary, fiscalYear: fiscalYear, fiscalRange: fiscalRange, ledgerSummary: ledgerSummary, applyReport: applyReport, supplierSummary: supplierSummary, expiryAlerts: expiryAlerts, byId: byId, lines: lines, flowSummary: flowSummary, movePrice: movePrice, OPENING: OPENING, stockSummary: stockSummary, linePrice: linePrice, lineValue: lineValue, shortOf: shortOf, receiveKind: receiveKind, itemUsage: itemUsage, RECEIVE_KIND: RECEIVE_KIND, isTempDelivery: isTempDelivery, tempDeliveries: tempDeliveries, tempDeliveryLog: tempDeliveryLog, TEMP_DN: TEMP_DN, requestValue: requestValue, nextItemCode: nextItemCode, replaceStock: replaceStock, resetForLaunch: resetForLaunch, TABLES: TABLES, STATUS: STATUS, MOVE: MOVE, publicView: publicView, findTickets: findTickets, TICKET_DAYS: TICKET_DAYS, monthlySummary: monthlySummary, sheetData: sheetData, thaiStamp: thaiStamp, run: run, seed: seed, normalize: normalize, fieldOf: fieldOf, emptyDb: emptyDb, ymd: ymd };
})();

if (typeof module !== 'undefined') module.exports = BorrowCore;
