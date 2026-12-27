import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { createHmac } from 'node:crypto';

process.env.DB_PATH = ':memory:';
process.env.OPS_TOKEN = 'test';
process.env.ENABLE_EVAL = 'true';
process.env.TEST_NO_LISTEN = 'true';

const tmsWrites = [];
let reattemptCount = 0;

globalThis.fetch = async (url, options) => {
  if (url.includes('api.twilio.com')) return new Response(JSON.stringify({sid: 'CA' + 'a'.repeat(32)}));
  if (url.includes('/v1/shipments/') && options.method === 'GET') {
    return new Response(JSON.stringify({ status: 'rto_confirmed', timeline: [{ action: 'rto', created_at: '2026-12-27T01:00:00Z' }], customer_name: 'private-test' }));
  }
  if (url.includes('/v1/ndr?')) {
    const requestedAwb = new URL(url).searchParams.get('awb') || 'TEST';
    return new Response(
      JSON.stringify({
        events: [
          {
            awb: requestedAwb,
            reason_code: 'CUSTOMER_UNREACHABLE',
            language: 'en',
          },
        ],
        next_page: null,
      }),
    );
  }

  if (url.includes('/v1/pincodes/')) {
    return new Response('{}');
  }

  if (options.method === 'POST') {
    tmsWrites.push({
      url,
      idempotencyKey: options.headers['Idempotency-Key'],
      body: options.body,
    });

    if (url.endsWith('/reattempt') && reattemptCount++ === 0) {
      throw new Error('lost response');
    }

    return new Response('{}');
  }

  return new Response('{}');
};

const { server } = await import('../server.js');

function request(method, url, data = {}, authenticated = false) {
  return new Promise((resolve, reject) => {
    const requestStream = Readable.from([
      Buffer.from(JSON.stringify(data)),
    ]);

    requestStream.method = method;
    requestStream.url = url;
    requestStream.headers = authenticated
      ? { authorization: 'Bearer ' + (authenticated === true ? 'test' : authenticated) }
      : {};

    const response = {
      writeHead(statusCode) {
        this.statusCode = statusCode;
      },
      end(body) {
        resolve({
          status: this.statusCode,
          body: JSON.parse(body),
        });
      },
    };

    server.emit('request', requestStream, response);

    const timeout = setTimeout(() => {
      reject(new Error('Request timed out'));
    }, 15_000);

    timeout.unref();
  });
}

function nextValidDate() {
  const date = new Date(
    new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }),
  );

  date.setDate(date.getDate() + 1);

  if (date.getDay() === 0) {
    date.setDate(date.getDate() + 1);
  }

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

test('evaluation flow confirms a slot and honors STOP after resolution', async () => {
  const start = await request('POST', '/api/eval/conversations', {
    awb: 'TEST',
    tms_api_key: 'test-key',
  });

  assert.equal(start.status, 200);

  const conversationId = start.body.conversation_id;
  const date = nextValidDate();

  const firstReply = await request(
    'POST',
    `/api/eval/conversations/${conversationId}/messages`,
    { text: date },
  );
  assert.match(firstReply.body.messages[0].text, /time/i);

  const secondReply = await request(
    'POST',
    `/api/eval/conversations/${conversationId}/messages`,
    { text: 'morning' },
  );
  assert.match(secondReply.body.messages[0].text, /confirm/i);

  const confirmation = await request(
    'POST',
    `/api/eval/conversations/${conversationId}/messages`,
    { text: 'yes' },
  );
  assert.match(confirmation.body.messages[0].text, /recorded/i);

  const reattemptWrites = tmsWrites.filter((write) =>
    write.url.endsWith('/reattempt'),
  );
  assert.equal(reattemptWrites.length, 2);
  assert.equal(
    reattemptWrites[0].idempotencyKey,
    reattemptWrites[1].idempotencyKey,
  );

  const stopped = await request(
    'POST',
    `/api/eval/conversations/${conversationId}/messages`,
    { text: 'STOP' },
  );
  assert.match(stopped.body.messages[0].text, /opted out/i);
  assert.equal(
    tmsWrites.filter((write) => write.url.endsWith('/opt-out')).length,
    1,
  );

  const messageAfterStop = await request(
    'POST',
    `/api/eval/conversations/${conversationId}/messages`,
    { text: 'hello' },
  );
  assert.deepEqual(messageAfterStop.body.messages, []);

  const duplicateStart = await request('POST', '/api/eval/conversations', {
    awb: 'TEST',
    tms_api_key: 'test-key',
  });
  assert.notEqual(duplicateStart.status, 200);
});

test('local demo completes a rescue without calling the real TMS', async () => {
  const tmsWriteCount = tmsWrites.length;
  const start = await request(
    'POST',
    '/api/demo/start',
    { awb: 'DEMO-HI-001' },
    true,
  );

  assert.equal(start.status, 200);
  assert.match(start.body.messages[0].text, /Namaste/i);

  const conversationId = start.body.conversation_id;
  const date = nextValidDate();

  await request(
    'POST',
    `/api/eval/conversations/${conversationId}/messages`,
    { text: date },
  );
  await request(
    'POST',
    `/api/eval/conversations/${conversationId}/messages`,
    { text: 'morning' },
  );

  const completion = await request(
    'POST',
    `/api/eval/conversations/${conversationId}/messages`,
    { text: 'yes' },
  );
  assert.equal(completion.status, 200);
  assert.match(completion.body.messages[0].text, /Dhanyavaad/i);

  const detail = await request(
    'GET',
    `/api/conversations/${conversationId}`,
    {},
    true,
  );
  assert.equal(detail.status, 200);
  assert.ok(
    detail.body.events.some(
      (event) =>
        event.kind === 'tms' && event.text.includes('SIMULATED TMS'),
    ),
  );
  assert.equal(tmsWrites.length, tmsWriteCount);

  const restartedDemo = await request(
    'POST',
    '/api/demo/start',
    { awb: 'DEMO-HI-001' },
    true,
  );
  assert.equal(restartedDemo.status, 200);
  assert.notEqual(restartedDemo.body.conversation_id, conversationId);
});

test('local demo route requires the operations token', async () => {
  const response = await request('POST', '/api/demo/start', {
    awb: 'DEMO-HI-001',
  });

  assert.equal(response.status, 401);
});

test('unknown pincode response never authorizes an address write', async () => {
  const start = await request('POST', '/api/eval/conversations', {
    awb: 'TEST-ADDRESS',
    tms_api_key: 'address-test-key',
  });
  assert.equal(start.status, 200);

  const previousWriteCount = tmsWrites.length;
  const response = await request(
    'POST',
    `/api/eval/conversations/${start.body.conversation_id}/messages`,
    { text: '12 Main Street, near metro, Bengaluru 560019' },
  );

  assert.equal(response.status, 200);
  assert.match(response.body.messages[0].text, /pending|operations/i);
  assert.equal(tmsWrites.length, previousWriteCount);
});

test('human takeover persists, accepts an operator reply, and resumes the agent', async () => {
  const start = await request('POST', '/api/demo/start', { awb: 'DEMO-TA-003' }, true);
  const path = `/api/conversations/${start.body.conversation_id}`;
  const takeover = await request('POST', `${path}/takeover`, { enabled: true }, true);
  assert.equal(takeover.status, 200);
  const during = await request('GET', path, {}, true);
  assert.equal(during.body.conversation.human, 1);
  assert.equal((await request('POST', `${path}/reply`, { text: 'We can help.' }, true)).status, 200);
  const resume = await request('POST', `${path}/takeover`, { enabled: false }, true);
  assert.equal(resume.status, 200);
  const after = await request('GET', path, {}, true);
  assert.equal(after.body.conversation.human, 0);
  assert.ok(after.body.events.some(event => event.kind === 'human' && event.text === 'We can help.'));
});

test('independent shipment read-back is operator-only and masks unrelated customer data', async () => {
  const start = await request('POST', '/api/eval/conversations', { awb: 'READBACK', tms_api_key: 'readback-key' });
  const path = '/api/conversations/' + start.body.conversation_id + '/readback';
  assert.equal((await request('GET', path)).status, 401);
  const result = await request('GET', path, {}, true);
  assert.equal(result.status, 200);
  assert.equal(result.body.status, 'rto_confirmed');
  assert.equal(result.body.timeline[0].type, 'rto');
  assert.equal(JSON.stringify(result.body).includes('private-test'), false);
});

function signedCallback(id, step, fields) {
  const path = '/api/voice/' + id + '/' + step;
  const form = new URLSearchParams({ CallSid: 'CA' + 'a'.repeat(32), ...fields });
  let data = process.env.PUBLIC_BASE_URL + path;
  for (const key of [...form.keys()].sort()) data += key + form.get(key);
  const signature = createHmac('sha1', process.env.TWILIO_AUTH_TOKEN).update(data).digest('base64');
  return new Promise(resolve => {
    const req = Readable.from([Buffer.from(form.toString())]);
    req.method = 'POST'; req.url = path; req.headers = { 'x-twilio-signature': signature };
    server.emit('request', req, { writeHead(code) { this.code = code; }, end(body) { resolve({status:this.code,body}); } });
  });
}

test('voice pilot reserves only one call, confirms keypad outcome and rejects duplicate confirmation', async () => {
  Object.assign(process.env,{ VOICE_ENABLED:'true', TWILIO_ACCOUNT_SID:'AC'+'b'.repeat(32), TWILIO_AUTH_TOKEN:'test', TWILIO_FROM:'+12025550100', VOICE_TEST_TO:'+12025550101', VOICE_TEST_AWB:'VOICE', PUBLIC_BASE_URL:'https://example.test' });
  const start = await request('POST','/api/eval/conversations',{awb:'VOICE',tms_api_key:'voice-test-key'});
  const id = start.body.conversation_id;
  const route = '/api/conversations/'+id+'/voice-test';
  assert.equal((await request('POST',route,{},true)).status,200);
  assert.equal((await request('POST',route,{},true)).status,409);
  assert.equal((await request('POST','/api/voice/'+id+'/menu')).status,403);
  assert.match((await signedCallback(id,'menu',{})).body,/<Gather/);
  assert.match((await signedCallback(id,'choice',{Digits:'2'})).body,/<Gather/);
  const before = tmsWrites.filter(x=>x.url.endsWith('/VOICE/rto')).length;
  await signedCallback(id,'confirm',{Digits:'1'});
  await signedCallback(id,'confirm',{Digits:'1'});
  assert.equal(tmsWrites.filter(x=>x.url.endsWith('/VOICE/rto')).length,before+1);
  const detail = await request('GET','/api/conversations/'+id,{},true);
  assert.equal(detail.body.conversation.status,'resolved');
  delete process.env.VOICE_ENABLED;
});

test('reviewer sessions isolate synthetic dashboards and deny real TMS and voice actions', async () => {
  const reviews = await Promise.all([request('POST','/api/reviewer/session'),request('POST','/api/reviewer/session')]);
  assert.equal(reviews[0].status,200);
  const a = reviews[0].body.token, b = reviews[1].body.token;
  const before = tmsWrites.length;
  const demo = await request('POST','/api/demo/start',{awb:'DEMO-HI-001'},a);
  assert.equal(demo.status,200);
  const id = demo.body.conversation_id;
  const list = await request('GET','/api/conversations',{},a);
  assert.deepEqual(list.body.conversations.map(row=>row.id),[id]);
  assert.equal(list.body.metrics.live.contacted,0);
  assert.equal(list.body.metrics.demo.contacted,1);
  assert.equal((await request('GET','/api/conversations/'+id,{},b)).status,403);
  assert.equal((await request('GET','/api/conversations',{},b)).body.conversations.length,0);
  assert.equal((await request('POST','/api/sandbox',{},a)).status,403);
  assert.equal((await request('POST','/api/poll',{},a)).status,403);
  assert.equal((await request('POST','/api/backup',{},a)).status,403);
  assert.equal((await request('POST','/api/conversations/'+id+'/voice-test',{},a)).status,403);
  assert.equal((await request('GET','/api/conversations/'+id+'/readback',{},a)).status,403);
  assert.equal((await request('POST','/api/conversations/'+id+'/takeover',{enabled:true},a)).status,200);
  assert.equal((await request('POST','/api/conversations/'+id+'/reply',{text:'Operator reviewing.'},a)).status,200);
  assert.equal((await request('POST','/api/conversations/'+id+'/takeover',{enabled:false},a)).status,200);
  await request('POST','/api/conversations/'+id+'/customer',{text:nextValidDate()+' morning'},a);
  await request('POST','/api/conversations/'+id+'/customer',{text:'yes'},a);
  const detail = await request('GET','/api/conversations/'+id,{},a);
  assert.equal(detail.body.conversation.status,'resolved');
  assert.ok(detail.body.events.some(event=>event.text.includes('SIMULATED TMS')));
  assert.equal(tmsWrites.length,before);
});
