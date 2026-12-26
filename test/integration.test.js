import assert from 'node:assert/strict';
import { test } from 'node:test';

import { makeTmsClient } from '../tms.js';

test('retries a lost write response with the original idempotency key', async () => {
  const attempts = [];
  const appliedKeys = new Set();

  const fetchFn = async (_url, options) => {
    const idempotencyKey = options.headers['Idempotency-Key'];

    attempts.push(idempotencyKey);
    appliedKeys.add(idempotencyKey);

    if (attempts.length === 1) {
      throw new Error('connection lost after write');
    }

    return new Response('{}', { status: 200 });
  };

  const requestTms = makeTmsClient({
    fetchFn,
    spacingMs: 0,
    sleep: async () => {},
  });

  await requestTms('key', '/v1/shipments/TEST/reattempt', {
    method: 'POST',
    body: { date: '2026-12-28', slot: 'morning' },
    idem: 'one-action',
  });

  assert.deepEqual(attempts, ['one-action', 'one-action']);
  assert.equal(appliedKeys.size, 1);
});

test('honors Retry-After on a 429 response', async () => {
  let calls = 0;
  const delays = [];

  const fetchFn = async () => {
    calls += 1;

    if (calls === 1) {
      return new Response('', {
        status: 429,
        headers: { 'Retry-After': '3' },
      });
    }

    return new Response('{}', { status: 200 });
  };

  const requestTms = makeTmsClient({
    fetchFn,
    spacingMs: 0,
    sleep: async (milliseconds) => delays.push(milliseconds),
  });

  await requestTms('key', '/v1/ndr');

  assert.deepEqual(delays, [3_000]);
  assert.equal(calls, 2);
});

test('requires idempotency keys on writes', async () => {
  const requestTms = makeTmsClient({
    fetchFn: async () => {
      assert.fail('The write must be rejected before fetch');
    },
    spacingMs: 0,
    sleep: async () => {},
  });

  await assert.rejects(
    requestTms('key', '/v1/shipments/TEST/reattempt', {
      method: 'POST',
      body: { date: '2026-12-28', slot: 'morning' },
    }),
    /idempotency key/,
  );
});
