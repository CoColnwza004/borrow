// ใช้กับ station-windows.ps1: เปิดหน้าเว็บ https ใน Chrome แล้วเรียกโปรแกรมสถานี ดูว่า Chrome ยอมโดยไม่ถามสิทธิ์
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const exe = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const chrome = spawn(exe, ['--headless=new', '--remote-debugging-port=9333', '--no-first-run', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'c-')), 'https://example.com/'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let out = 'no page';
try {
  let tab;
  for (let i = 0; i < 40 && !tab; i++) {
    await sleep(500);
    tab = (await fetch('http://127.0.0.1:9333/json').then((r) => r.json()).catch(() => [])).find((t) => t.type === 'page' && t.url.startsWith('https://example.com') && t.title);
  }
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  const done = new Promise((r) => { ws.onmessage = (m) => r(JSON.parse(m.data)); });
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { awaitPromise: true, returnByValue: true, expression:
    `fetch('${process.argv[2]}/status', { headers: { 'X-Station': '1' }, signal: AbortSignal.timeout(8000) }).then(async (r) => r.status + ' ' + (await r.json()).v + ' ' + navigator.userAgent.match(/Chrome\\/\\d+/)[0], (e) => 'blocked: ' + e.message)` } }));
  out = (await done).result.result.value;
} catch (e) { out = 'failed: ' + e.message; }
console.log(out);
chrome.kill();
process.exit(0);
