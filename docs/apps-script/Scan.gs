/**
 * สแกนใบส่งของด้วย AI (Claude) — อ่านรูป/PDF ใบส่งของ แล้วส่งข้อมูลกลับไปกรอกฟอร์ม "รับพัสดุเข้า" ให้เจ้าหน้าที่ตรวจก่อนบันทึก
 * ไม่บันทึกอะไรลงชีตเอง (เจ้าหน้าที่กดบันทึกรับเข้าเองเหมือนเดิม)
 *
 * ตั้งค่าครั้งเดียว: Apps Script → ตั้งค่าโปรเจ็กต์ (⚙) → คุณสมบัติของสคริปต์ → เพิ่ม
 *   CLAUDE_API_KEY = คีย์จาก console.anthropic.com (ขึ้นต้น sk-ant-…) · ห้ามวางคีย์ในโค้ด
 *   (ไม่บังคับ) CLAUDE_MODEL = รุ่น AI (ค่าตั้งต้น claude-opus-5-5) · CLAUDE_EFFORT = low / medium / high (ค่าตั้งต้น low = เร็ว)
 * ภาพใบส่งของถูกส่งไปประมวลผลที่ Anthropic (เอกสารบริษัท ไม่มีข้อมูลผู้ป่วย)
 */
var SCAN_MODEL = 'claude-opus-5-5';
var SCAN_MAX_BYTES = 9 * 1024 * 1024; // ขนาดไฟล์รวม (base64 ถอดแล้ว) ต่อการสแกน 1 ครั้ง

function scanProps_() { return PropertiesService.getScriptProperties(); }
function scanStatus_() {
  var p = scanProps_();
  return { configured: !!p.getProperty('CLAUDE_API_KEY'), model: p.getProperty('CLAUDE_MODEL') || SCAN_MODEL };
}

// ค่าว่างได้ (null) ใน JSON schema
function scanNullable_(type) { return { anyOf: [{ type: type }, { type: 'null' }] }; }
function scanSchema_() {
  var line = {
    type: 'object',
    properties: {
      printed_name: { type: 'string' },
      printed_code: scanNullable_('string'),
      qty_printed: scanNullable_('number'),
      unit_printed: scanNullable_('string'),
      price_printed: scanNullable_('number'),
      amount: scanNullable_('number'),
      expiry: scanNullable_('string'),
      lot: scanNullable_('string'),
      item_code: scanNullable_('string'),
      qty: scanNullable_('number'),
      price: scanNullable_('number'),
      confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
      note: scanNullable_('string'),
    },
    required: ['printed_name', 'printed_code', 'qty_printed', 'unit_printed', 'price_printed', 'amount', 'expiry', 'lot', 'item_code', 'qty', 'price', 'confidence', 'note'],
    additionalProperties: false,
  };
  return {
    type: 'object',
    properties: {
      supplier_printed: scanNullable_('string'),
      supplier: scanNullable_('string'),
      delivery_no: scanNullable_('string'),
      date: scanNullable_('string'),
      lines_total: scanNullable_('number'),
      lines: { type: 'array', items: line },
      warnings: { type: 'array', items: { type: 'string' } },
    },
    required: ['supplier_printed', 'supplier', 'delivery_no', 'date', 'lines_total', 'lines', 'warnings'],
    additionalProperties: false,
  };
}

var SCAN_SYSTEM = [
  'You read delivery notes / invoices (ใบส่งของ / ใบกำกับภาษี) that suppliers send to the supply unit of a Thai hospital, and extract them for a stock-receiving form. A staff member checks every field before saving.',
  'Rules:',
  '- Read every product line on every page. Skip only non-product rows (subtotal, VAT, discount, shipping, signatures).',
  '- printed_* fields: copy what is printed. qty_printed / price_printed / amount are numbers without commas; price_printed is the unit price per unit_printed as printed (do not add or remove VAT).',
  '- item_code: the code of the matching item from ITEMS (same product, same size/variant). If no item clearly matches, use null; never guess a different size or variant.',
  '- qty and price: quantity and unit price converted to the matched item\'s unit. ITEMS lines show "unit" and, when the item has a pack size, "1 unit = N pack_unit". Example: item unit กล่อง with 1 กล่อง = 100 ชิ้น and the note says 500 ชิ้น @ 2 บาท → qty 5, price 200. If the units already match, copy qty_printed and price_printed. If you cannot convert, set qty and price to null and explain in note.',
  '- confidence: high = sure of the match and the numbers; medium = small doubt (blurry digit, close variant); low = unsure. Explain medium/low in note (Thai).',
  '- expiry: expiry date of that line as YYYY-MM-DD (Christian year). Thai documents often use Buddhist years: subtract 543 (2570 → 2027). Two-digit years like 12/27 or 12/70 mean month/year; use the last day of that month. null if not printed.',
  '- date: the document date as YYYY-MM-DD (Christian year). delivery_no: the delivery note / invoice number exactly as printed.',
  '- supplier: the exact name from SUPPLIERS that is the same company as the issuer, else null. supplier_printed: the issuing company name as printed (the seller, not the hospital).',
  '- lines_total: the sum of product line amounts as printed before VAT (the subtotal), or null if not printed.',
  '- warnings: short Thai notes for anything the staff should check (unreadable parts, handwritten corrections, missing pages, VAT shown separately, lines you could not read).',
].join('\n');

function scanCatalog_(db) {
  var items = db.items.filter(function (i) { return i.active; }).map(function (i) {
    var pack = i.pack_qty > 1 ? ' | 1 ' + i.unit + ' = ' + i.pack_qty + ' ' + (i.pack_unit || 'ชิ้น') : '';
    return i.code + ' | ' + i.name + ' | ' + i.unit + pack;
  });
  var sups = (db.suppliers || []).map(function (s) { return s.name; });
  return 'ITEMS (code | name | unit | pack):\n' + items.join('\n') + '\n\nSUPPLIERS:\n' + (sups.join('\n') || '(none)');
}

// payload.files = [{ type: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf', data: base64 }]
function scanDelivery_(db, payload) {
  var key = scanProps_().getProperty('CLAUDE_API_KEY');
  if (!key) throw new Error('ยังไม่ได้ตั้งคีย์ AI: Apps Script → ตั้งค่าโปรเจ็กต์ → คุณสมบัติของสคริปต์ → เพิ่ม CLAUDE_API_KEY');
  var files = (payload && payload.files) || [];
  if (!files.length) throw new Error('กรุณาเลือกรูปหรือไฟล์ PDF ใบส่งของ');
  if (files.length > 8) throw new Error('สแกนได้ครั้งละไม่เกิน 8 หน้า');
  var bytes = 0;
  var content = files.map(function (f) {
    var data = String(f.data || '').replace(/^data:[^,]*,/, '').replace(/\s/g, '');
    bytes += Math.floor(data.length * 3 / 4);
    if (f.type === 'application/pdf') return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: data } };
    if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) throw new Error('รองรับเฉพาะรูป (JPG/PNG) และ PDF');
    return { type: 'image', source: { type: 'base64', media_type: f.type, data: data } };
  });
  if (bytes > SCAN_MAX_BYTES) throw new Error('ไฟล์ใหญ่เกินไป (เกิน 9 MB) — ถ่ายรูปใหม่ หรือสแกนทีละหน้า');
  content.push({ type: 'text', text: scanCatalog_(db) + '\n\nExtract this delivery note.' });

  var p = scanProps_();
  var model = p.getProperty('CLAUDE_MODEL') || SCAN_MODEL;
  var effort = p.getProperty('CLAUDE_EFFORT') || 'low';
  var req = {
    model: model,
    max_tokens: 16000,
    system: SCAN_SYSTEM,
    output_config: { effort: effort, format: { type: 'json_schema', schema: scanSchema_() } },
    messages: [{ role: 'user', content: content }],
  };
  var headers = { 'x-api-key': key, 'anthropic-version': '2026-10-21' };
  // ถ้า AI รุ่นหลักปฏิเสธคำขอ (ตัวกรองความปลอดภัย) ให้ระบบส่งต่อรุ่นสำรองให้เอง
  if (/^claude-(opus-5-5|opus-5|sonnet-5-5|fable-5)/.test(model)) {
    headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
    req.fallbacks = 'default';
  }
  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', headers: headers, payload: JSON.stringify(req), muteHttpExceptions: true,
  });
  var code = res.getResponseCode();
  var body;
  try { body = JSON.parse(res.getContentText()); } catch (e) { body = null; }
  if (code !== 200 || !body) {
    var msg = body && body.error && body.error.message ? body.error.message : 'HTTP ' + code;
    if (code === 401) throw new Error('คีย์ AI ไม่ถูกต้อง (CLAUDE_API_KEY) — ตรวจคีย์ในคุณสมบัติของสคริปต์');
    if (code === 429 || code === 529) throw new Error('บริการ AI ไม่ว่างชั่วคราว ลองใหม่อีกครั้งในอีกสักครู่');
    if (/credit|billing|balance/i.test(msg)) throw new Error('เครดิตบัญชี AI หมด — เติมเงินที่ console.anthropic.com');
    throw new Error('อ่านใบส่งของไม่สำเร็จ: ' + msg);
  }
  if (body.stop_reason === 'refusal') throw new Error('AI ไม่สามารถอ่านเอกสารนี้ได้ — กรอกเองตามปกติ');
  if (body.stop_reason === 'max_tokens') throw new Error('ใบส่งของยาวเกินไป — สแกนทีละหน้า');
  var text = (body.content || []).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('');
  var out;
  try { out = JSON.parse(text); } catch (e) { throw new Error('AI ตอบกลับไม่ใช่ข้อมูลที่อ่านได้ ลองใหม่อีกครั้ง'); }
  return scanResult_(db, out, body.usage);
}

// แปลงผลจาก AI เป็นข้อมูลสำหรับฟอร์ม: รหัสพัสดุ → item_id (รหัสที่ไม่มีในระบบ = ยังไม่จับคู่) · ชื่อบริษัทต้องอยู่ในรายชื่อ
function scanResult_(db, out, usage) {
  var byCode = {};
  db.items.forEach(function (i) { byCode[String(i.code).toUpperCase()] = i; });
  var num = function (v) { return typeof v === 'number' && isFinite(v) ? v : null; };
  var ymd = function (v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; };
  var sup = out.supplier && (db.suppliers || []).some(function (s) { return s.name === out.supplier; }) ? out.supplier : '';
  return {
    supplier: sup,
    supplier_printed: out.supplier_printed || '',
    delivery_no: out.delivery_no || '',
    date: ymd(out.date),
    lines_total: num(out.lines_total),
    warnings: (out.warnings || []).map(String),
    lines: (out.lines || []).map(function (l) {
      var item = l.item_code ? byCode[String(l.item_code).toUpperCase()] : null;
      return {
        item_id: item ? item.id : null,
        printed_name: l.printed_name || '', printed_code: l.printed_code || '',
        qty_printed: num(l.qty_printed), unit_printed: l.unit_printed || '', price_printed: num(l.price_printed), amount: num(l.amount),
        qty: item ? num(l.qty) : null, price: item ? num(l.price) : null,
        expiry: ymd(l.expiry), lot: l.lot || '',
        confidence: item ? l.confidence : 'low', note: l.note || '',
      };
    }),
    usage: usage ? { input: usage.input_tokens || 0, output: usage.output_tokens || 0 } : null,
  };
}
