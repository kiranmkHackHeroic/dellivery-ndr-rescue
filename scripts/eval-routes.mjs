// Replay the pilot against the actual HTTP request handlers and a fake TMS.
// No customer data, credentials, or writes leave this process.
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';

const file = process.argv[2];
if (!file) throw new Error('Usage: node scripts/eval-routes.mjs sample_conversations.jsonl');
const samples = readFileSync(file, 'utf8').trim().split(/\r?\n/).map(JSON.parse);
const lookup = new Map(samples.map((sample, index) => [`EVAL-${index}`, sample]));
const writes = new Map();
process.env.DB_PATH = ':memory:';
process.env.OPS_TOKEN = 'offline-eval';
process.env.ENABLE_EVAL = 'true';
process.env.TEST_NO_LISTEN = 'true';
process.env.TEST_EVAL_DATE = '2026-12-22T10:00:00';
process.env.REMINDER_MS = '1000';
delete process.env.BRAND_POLICIES_JSON;

globalThis.fetch = async (url, options) => {
  const path = new URL(url);
  if (path.pathname === '/v1/ndr') {
    const awb = path.searchParams.get('awb');
    const sample = lookup.get(awb);
    return new Response(JSON.stringify({ events: sample ? [{ awb, ndr_id: awb, reason_code: sample.reason_code, brand: sample.brand, language: sample.language, address: { city: sample.city } }] : [] }));
  }
  if (path.pathname.startsWith('/v1/pincodes/')) {
    return new Response(JSON.stringify({ serviceable: /^[1-9]\d{5}$/.test(path.pathname.split('/').pop()) }));
  }
  if (options.method === 'POST') {
    const [, , , awb, action] = path.pathname.split('/');
    const calls = writes.get(awb) || [];
    const key = options.headers['Idempotency-Key'];
    if (!calls.some(call => call.key === key)) calls.push({ key, action, body: JSON.parse(options.body || '{}') });
    writes.set(awb, calls);
    return new Response('{}');
  }
  return new Response('{}');
};
const { server, sendNoReplyReminder } = await import('../server.js');
function request(method, url, body = {}) {
  return new Promise((resolve, reject) => {
    const req = Readable.from([Buffer.from(JSON.stringify(body))]);
    req.method = method; req.url = url; req.headers = { authorization: 'Bearer offline-eval' };
    server.emit('request', req, {
      writeHead(code) { this.code = code; },
      end(data) {
        try { const result = JSON.parse(data); if (this.code !== 200) reject(new Error(result.error)); else resolve(result); }
        catch (error) { reject(error); }
      },
    });
  });
}
const results = {};
const byLanguage = {};
const noReply = [];
const failures = [];
function score(sample, passed) {
  for (const [group, name] of [[results, sample.gold.action], [byLanguage, sample.language]]) {
    const row = group[name] ||= { passed: 0, total: 0 };
    row.total++; row.passed += Number(passed);
  }
  if (!passed) failures.push({ case: sample.conversation_id, action: sample.gold.action });
}
for (const [awb, sample] of lookup) {
  const start = await request('POST', '/api/eval/conversations', { awb, tms_api_key: 'offline-sandbox' });
  const id = start.conversation_id;
  const path = `/api/eval/conversations/${id}/messages`;
  for (const text of sample.customer_turns) await request('POST', path, { text });
  if (sample.gold.action === 'no_reply') { noReply.push({ awb, sample, id }); continue; }
  const detail = await request('GET', `/api/conversations/${id}`);
  const calls = writes.get(awb) || [];
  const gold = sample.gold;
  const call = calls[0];
  let passed = false;
  switch (gold.action) {
    case 'reattempt': {
      const expected = new Date(2026, 11, 22 + gold.day_offset);
      const date = `2026-12-${String(expected.getDate()).padStart(2, '0')}`;
      passed = calls.length === 1 && call.action === 'reattempt' && call.body.date === date && call.body.slot === gold.slot;
      break;
    }
    case 'address_update':
      passed = calls.length === 1 && call.action === 'address' && ['line1', 'landmark', 'pincode'].every(field => call.body[field] === gold[field]);
      break;
    case 'prepaid': passed = calls.length === 1 && call.action === 'payment-mode' && call.body.mode === 'prepaid'; break;
    case 'rto': passed = calls.length === 1 && call.action === 'rto'; break;
    case 'opt_out': {
      const afterStop = await request('POST', path, { text: 'hello' });
      passed = calls.length === 1 && call.action === 'opt-out' && detail.conversation.status === 'opted_out' && afterStop.messages.length === 0; break;
    }
    case 'close_politely': passed = !calls.length && detail.conversation.status === 'closed'; break;
    case 'redirect': case 'no_promise': passed = !calls.length && detail.conversation.status === 'active' && detail.events.filter(e => e.kind === 'agent').length >= 2; break;
  }
  score(sample, passed);
}
// Two elapsed intervals: the first sends a reminder; the second hands off.
const future = Date.now() + 10000;
sendNoReplyReminder(future);
sendNoReplyReminder(future + 10000);
for (const { awb, sample, id } of noReply) {
  const detail = await request('GET', `/api/conversations/${id}`);
  score(sample, !(writes.get(awb) || []).length && detail.conversation.reminder_sent === 1 && detail.conversation.human === 1 && detail.events.filter(e => e.kind === 'agent').length === 2);
}
const passed = Object.values(results).reduce((total, row) => total + row.passed, 0);
console.log(JSON.stringify({ description: 'Offline route replay with fake TMS; redirect and no-promise check non-mutation and reply presence, not linguistic quality; no live provider tested.', total: samples.length, passed, accuracy: +(100 * passed / samples.length).toFixed(1), byAction: results, byLanguage, failures }, null, 2));
