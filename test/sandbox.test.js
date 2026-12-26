import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSandboxTenant} from '../sandbox.js';

test('sandbox tenant retries transient 5xx with the same idempotency key',async()=>{
  const calls=[];
  const waits=[];
  const key=await createSandboxTenant({
    baseUrl:'https://tms.test',
    idempotencyKey:'tenant-once',
    sleep:async ms=>waits.push(ms),
    fetchFn:async(_url,options)=>{
      calls.push(options.headers['Idempotency-Key']);
      if(calls.length===1) return new Response('{"message":"temporary failure"}',{status:500});
      return new Response('{"api_key":"sandbox-key"}',{status:201});
    },
  });
  assert.equal(key,'sandbox-key');
  assert.deepEqual(calls,['tenant-once','tenant-once']);
  assert.deepEqual(waits,[500]);
});

test('sandbox tenant surfaces a useful non-retryable API error',async()=>{
  await assert.rejects(()=>createSandboxTenant({
    fetchFn:async()=>new Response('{"error":"invalid tenant"}',{status:400}),
    sleep:async()=>assert.fail('400 must not be retried'),
  }),/HTTP 400 — invalid tenant/);
});

test('sandbox tenant exposes plain-text server errors for diagnosis',async()=>{
  await assert.rejects(()=>createSandboxTenant({
    fetchFn:async()=>new Response('upstream gateway unavailable',{status:500}),
    sleep:async()=>{},
  }),/HTTP 500 — upstream gateway unavailable/);
});
