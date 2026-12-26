import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';

process.env.DB_PATH = ':memory:';
process.env.OPS_TOKEN = 'test';
process.env.ENABLE_EVAL = 'true';
process.env.TEST_NO_LISTEN = 'true';

const tmsWrites = [];
let reattemptCount = 0;

globalThis.fetch = async (url, options) => {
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
      ? { authorization: 'Bearer test' }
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
