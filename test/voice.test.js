import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { voiceConfig, validVoiceSignature, voiceResponse, placeVoiceCall, voiceUrl } from '../voice.js';

const env = {
  VOICE_ENABLED: 'true',
  TWILIO_ACCOUNT_SID: 'AC' + 'a'.repeat(32),
  TWILIO_AUTH_TOKEN: 'test-token',
  TWILIO_FROM: '+12025550100',
  VOICE_TEST_TO: '+12025550101',
  VOICE_TEST_AWB: 'TEST',
  PUBLIC_BASE_URL: 'https://example.test',
};
const config = voiceConfig(env);

test('voice is disabled by default and requires an explicit test destination and AWB', () => {
  assert.equal(voiceConfig({}), null);
  assert.equal(voiceConfig({ ...env, VOICE_TEST_AWB: '' }), null);
  assert.equal(config.awb, 'TEST');
});

test('signed provider callback is accepted while forged signatures are rejected', () => {
  const params = new URLSearchParams({ Digits: '1', CallSid: 'CA' + 'a'.repeat(32) });
  const url = voiceUrl(config, 'example', 'choice');
  const signature = createHmac('sha1', config.token).update(url + 'CallSid' + params.get('CallSid') + 'Digits1').digest('base64');
  assert.equal(validVoiceSignature(config, url, params, signature), true);
  assert.equal(validVoiceSignature(config, url, params, 'bad'), false);
  params.set('Digits', '2');
  assert.equal(validVoiceSignature(config, url, params, signature), false);
});

test('voice requests are addressed only to the configured consenting destination and use signed callback URLs', async () => {
  let attempts = 0;
  const sid = 'CA' + 'b'.repeat(32);
  const result = await placeVoiceCall(config, 'example', async (url, options) => {
    attempts++;
    assert.match(url, /Calls\.json$/);
    assert.equal(options.body.get('To'), env.VOICE_TEST_TO);
    assert.deepEqual([...options.body.keys()].sort(), ['From','StatusCallback','To','Url']);
    assert.equal(options.body.get('StatusCallback'), 'https://example.test/api/voice/example/status');
    return new Response(JSON.stringify({ sid }));
  });
  assert.equal(result, sid);
  assert.equal(attempts, 1);
  await assert.rejects(placeVoiceCall(config, 'example', async () => { attempts++; throw new Error('lost response'); }));
  assert.equal(attempts, 2);
  assert.match(voiceResponse('ta', 'menu', 'https://example.test/a'), /language="ta-IN"/);
  assert.match(voiceResponse('en', 'confirm', 'https://example.test/b', '<test>'), /&lt;test&gt;/);
});

test('provider rejection exposes only the HTTP status and numeric code', async () => {
  await assert.rejects(placeVoiceCall(config, 'example', async () => new Response(JSON.stringify({code: 20003, message:'private provider response'}), {status:401})), err => {
    assert.equal(err.httpStatus,401);
    assert.equal(err.providerCode,20003);
    assert.equal(err.message.includes('private provider response'),false);
    return true;
  });
});
