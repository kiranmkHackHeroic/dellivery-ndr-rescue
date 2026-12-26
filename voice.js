import { createHmac, timingSafeEqual } from 'node:crypto';

const e164 = /^\+[1-9]\d{7,14}$/;

export function voiceConfig(env = process.env) {
  if (env.VOICE_ENABLED !== 'true') return null;
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from,
          VOICE_TEST_TO: to, VOICE_TEST_AWB: awb, PUBLIC_BASE_URL: base } = env;
  if (!/^AC[a-f0-9]{32}$/i.test(sid || '') || !token || !e164.test(from || '') ||
      !e164.test(to || '') || !awb || !/^https:\/\/[^/?#]+$/.test(base || '')) return null;
  return { sid, token, from, to, awb, base };
}

export function voiceUrl(config, id, step) {
  return `${config.base}/api/voice/${id}/${step}`;
}

// Form-encoded Twilio webhooks: verify exact public URL and all sorted parameters.
export function validVoiceSignature(config, url, params, signature) {
  if (typeof signature !== 'string') return false;
  let data = url;
  for (const key of [...new Set(params.keys())].sort()) {
    for (const value of [...new Set(params.getAll(key))].sort()) data += key + value;
  }
  const expected = createHmac('sha1', config.token).update(data).digest('base64');
  const actual = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}

const xml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
const voices = { en: 'en-IN', hinglish: 'hi-IN', hi: 'hi-IN', ta: 'ta-IN' };
const prompts = {
  en: { menu: 'This is a delivery rescue test call. Press 1 to request the next available morning, 2 to return the shipment, 9 to stop contact.', confirm: 'Press 1 to confirm your request, or 2 to cancel. Press 9 to stop contact.', done: 'Thank you. Goodbye.', review: 'Your request needs review by an operator. Goodbye.' },
  hi: { menu: 'यह डिलीवरी सहायता की परीक्षण कॉल है। अगली उपलब्ध सुबह डिलीवरी के लिए एक, वापसी के लिए दो, संपर्क बंद करने के लिए नौ दबाएं।', confirm: 'पुष्टि के लिए एक, रद्द करने के लिए दो, संपर्क बंद करने के लिए नौ दबाएं।', done: 'धन्यवाद।', review: 'ऑपरेटर आपकी मदद करेंगे। धन्यवाद।' },
  ta: { menu: 'இது டெலிவரி உதவி சோதனை அழைப்பு. அடுத்த கிடைக்கும் காலை நேரத்திற்கு ஒன்று, திருப்பி அனுப்ப இரண்டு, தொடர்பை நிறுத்த ஒன்பது அழுத்தவும்.', confirm: 'உறுதிப்படுத்த ஒன்று, ரத்து செய்ய இரண்டு, தொடர்பை நிறுத்த ஒன்பது அழுத்தவும்.', done: 'நன்றி.', review: 'உங்கள் கோரிக்கையை குழு பரிசீலிக்கும். நன்றி.' }
};

export function voiceResponse(language, kind, action, details = '') {
  const locale = language === 'hinglish' ? 'hi' : language;
  const words = prompts[locale] || prompts.en;
  const say = text => `<Say language="${voices[language] || voices.en}">${xml(text)}</Say>`;
  const text = [details, words[kind]].filter(Boolean).join(' ');
  return '<?xml version="1.0" encoding="UTF-8"?><Response>' +
    (action ? `<Gather input="dtmf" numDigits="1" timeout="8" actionOnEmptyResult="true" method="POST" action="${xml(action)}">${say(text)}</Gather>` : say(text)) +
    '<Hangup/></Response>';
}

// No automatic POST retry: the provider might have accepted a call despite a lost response.
export async function placeVoiceCall(config, id, fetchFn = fetch) {
  const fields = new URLSearchParams({
    To: config.to, From: config.from, Url: voiceUrl(config, id, 'menu'),
    StatusCallback: voiceUrl(config, id, 'status'),
  });
  // Use the trial-compatible subset. Provider defaults are POST and completed callback.
  const result = await fetchFn(`https://api.twilio.com/2010-04-01/Accounts/${config.sid}/Calls.json`, {
    method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(config.sid + ':' + config.token).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded' }, body: fields, signal: AbortSignal.timeout(12000),
  });
  if (!result.ok) {
    const error = new Error('Voice provider returned HTTP ' + result.status);
    error.httpStatus = result.status;
    try {
      const data = await result.json();
      if (Number.isInteger(data.code)) error.providerCode = data.code;
    } catch { /* No response body is needed for safe diagnostics. */ }
    throw error;
  }
  const data = await result.json();
  if (!/^CA[a-f0-9]{32}$/i.test(data.sid || '')) throw new Error('Call identifier unavailable');
  return data.sid;
}
