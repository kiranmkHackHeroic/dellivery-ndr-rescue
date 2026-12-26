import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { classify, lang, phrase, reasonWelcome } from './agent.js';
import { createSandboxTenant } from './sandbox.js';
import { makeTmsClient } from './tms.js';
import { brandName, brandPolicy, policyLanguage } from './brands.js';

const databasePath = process.env.DB_PATH || 'rescue.db';
const database = new DatabaseSync(databasePath);

database.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    awb TEXT NOT NULL,
    language TEXT NOT NULL,
    reason TEXT,
    status TEXT NOT NULL,
    state TEXT NOT NULL,
    created TEXT NOT NULL,
    updated TEXT NOT NULL,
    reminder_sent INTEGER NOT NULL DEFAULT 0,
    human INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    created TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS optouts (
    tenant TEXT NOT NULL,
    awb TEXT NOT NULL,
    created TEXT NOT NULL,
    PRIMARY KEY (tenant, awb)
  );
`);

// Migrate existing pilot databases without discarding previous conversations.
const columns = new Set(database.prepare('PRAGMA table_info(conversations)').all().map(c => c.name));
for (const [name, definition] of Object.entries({
  tenant: "TEXT NOT NULL DEFAULT ''",
  ndr_key: "TEXT NOT NULL DEFAULT ''",
  brand: "TEXT NOT NULL DEFAULT 'default'",
  simulated: 'INTEGER NOT NULL DEFAULT 0',
  resolved_at: 'TEXT',
})) {
  if (!columns.has(name)) database.exec(`ALTER TABLE conversations ADD COLUMN ${name} ${definition}`);
}
database.exec("UPDATE conversations SET simulated = 1 WHERE ndr_key = '' AND awb LIKE 'DEMO-%'");
database.exec(`CREATE INDEX IF NOT EXISTS intake_lookup ON conversations (tenant, ndr_key);
  CREATE INDEX IF NOT EXISTS tenant_awb ON conversations (tenant, awb);`);
// A process may stop after a write was accepted but before its response arrived.
// Only actions explicitly marked as in-flight are recovered; unconfirmed drafts stay active.
database.exec("UPDATE conversations SET status = 'needs_review' WHERE status = 'writing'");

const offlineEvaluation = process.env.TEST_NO_LISTEN === 'true' && process.env.TEST_EVAL_DATE;
const tms = makeTmsClient(offlineEvaluation ? { spacingMs: 0 } : {});
const tmsKeys = new Map();
const conversationLocks = new Map();
const now = () => new Date().toISOString();

const DEMO_KEY = 'local-demo-only';
const demoShipments = [
  {
    awb: 'DEMO-HI-001',
    reason_code: 'CUSTOMER_UNREACHABLE',
    language: 'hinglish',
    address: { city: 'Bengaluru' },
  },
  {
    awb: 'DEMO-EN-002',
    reason_code: 'INCORRECT_ADDRESS',
    language: 'en',
    address: { city: 'Chennai' },
  },
  {
    awb: 'DEMO-TA-003',
    reason_code: 'CUSTOMER_REFUSED',
    language: 'ta',
    address: { city: 'Coimbatore' },
  },
];

function tenantId(apiKey) {
  return createHash('sha256').update(apiKey).digest('hex');
}

function addEvent(conversationId, kind, text) {
  database
    .prepare(
      'INSERT INTO events (conversation_id, kind, text, created) VALUES (?, ?, ?, ?)',
    )
    .run(conversationId, kind, text, now());

  database
    .prepare('UPDATE conversations SET updated = ? WHERE id = ?')
    .run(now(), conversationId);
}

function addTmsEvent(conversationId, apiKey, text) {
  const displayText =
    apiKey === DEMO_KEY ? `SIMULATED TMS · ${text}` : text;

  addEvent(conversationId, 'tms', displayText);
}

function readConversation(conversationId) {
  const conversation = database
    .prepare('SELECT * FROM conversations WHERE id = ?')
    .get(conversationId);

  if (conversation) {
    conversation.state = JSON.parse(conversation.state);
  }

  return conversation;
}

function saveConversation(conversation) {
  database
    .prepare(
      `UPDATE conversations
       SET language = ?, status = ?, state = ?, updated = ?,
           reminder_sent = ?, human = ?
       WHERE id = ?`,
    )
    .run(
      conversation.language,
      conversation.status,
      JSON.stringify(conversation.state),
      now(),
      conversation.reminder_sent,
      Number(Boolean(conversation.human)),
      conversation.id,
    );
}

async function listNdrEvents(apiKey, requestedAwb, maxPages = Infinity) {
  if (apiKey === DEMO_KEY) {
    return demoShipments.filter(
      (shipment) => !requestedAwb || shipment.awb === String(requestedAwb),
    );
  }

  const events = [];
  const seenPages = new Set();
  let page = 1;

  while (page && seenPages.size < maxPages) {
    if (seenPages.has(String(page))) throw new Error('TMS pagination repeated a page');
    seenPages.add(String(page));
    const awbQuery = requestedAwb
      ? `awb=${encodeURIComponent(requestedAwb)}&`
      : 'status=open&';
    const result = await tms(
      apiKey,
      `/v1/ndr?${awbQuery}page=${encodeURIComponent(page)}&per_page=50`,
    );

    const pageEvents = Array.isArray(result)
      ? result
      : result.events || result.ndrs || result.data || result.items || [];

    if (!Array.isArray(pageEvents)) {
      throw new Error('Unexpected TMS NDR response');
    }

    events.push(...pageEvents);
    page = result.next_page || null;
  }

  return events;
}

function describeOutcome(pendingAction) {
  const { type, data } = pendingAction;

  if (type === 'reattempt') {
    return `${data.date}, ${data.slot}`;
  }

  if (type === 'address') {
    return Object.values(data).filter(Boolean).join(', ');
  }

  if (type === 'prepaid') {
    return 'prepaid';
  }

  return 'return to origin';
}

async function startConversation(awb, apiKey, knownNdr = null) {
  const ndrEvents = knownNdr ? [knownNdr] : await listNdrEvents(apiKey, awb);
  const ndr = ndrEvents.find(
    (event) =>
      String(event.awb || event.shipment_awb || event.tracking_number) ===
      String(awb),
  );

  if (!ndr) {
    throw new Error('No NDR found for AWB');
  }

  const shipmentAwb = String(awb);
  const id = randomUUID();
  const brand = brandName(ndr);
  const policy = brandPolicy(brand);
  const tenant = tenantId(apiKey);
  const ndrKey = String(ndr.ndr_id || ndr.event_id || ndr.id || shipmentAwb);
  const language = policyLanguage(lang(
    '',
    ndr.language ||
      ndr.customer_language ||
      ndr.customer?.preferred_language ||
      'en',
  ), policy);
  const reason = ndr.reason_code || ndr.reason || ndr.failure_reason || '';

  if (
    apiKey !== DEMO_KEY &&
    database
      .prepare('SELECT 1 FROM optouts WHERE tenant = ? AND awb = ?')
      .get(tenantId(apiKey), shipmentAwb)
  ) {
    throw new Error('Shipment has opted out');
  }

  if (apiKey !== DEMO_KEY) {
    const existing = database.prepare(`SELECT id FROM conversations
      WHERE tenant = ? AND (ndr_key = ? OR (awb = ? AND status IN ('active','writing','needs_review')))
      ORDER BY created DESC LIMIT 1`).get(tenant, ndrKey, shipmentAwb);
    if (existing) {
      tmsKeys.set(existing.id, apiKey);
      const messages = database.prepare("SELECT text FROM events WHERE conversation_id = ? AND kind = 'agent' ORDER BY id LIMIT 1").all(existing.id);
      return { conversation_id: existing.id, messages, existing: true };
    }
  }

  database
    .prepare(
      `INSERT INTO conversations
       (id, awb, language, reason, status, state, created, updated,
        reminder_sent, human, tenant, ndr_key, brand, simulated)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      shipmentAwb,
      language,
      String(reason),
      'active',
      JSON.stringify({ city: ndr.address?.city || '' }),
      now(),
      now(),
      0,
      0,
      tenant, ndrKey, brand, Number(apiKey === DEMO_KEY),
    );

  tmsKeys.set(id, apiKey);

  const intakeMessage =
    apiKey === DEMO_KEY
      ? `DEMO · Simulated NDR received: ${reason}`
      : `NDR received: ${reason}`;

  addEvent(id, 'system', intakeMessage);

  const welcome = reasonWelcome(language, reason, policy.tone);
  addEvent(id, 'agent', welcome);

  return {
    conversation_id: id,
    messages: [{ text: welcome }],
  };
}

async function performTmsAction(apiKey, path, options) {
  if (apiKey === DEMO_KEY) {
    return { serviceable: true, simulated: true };
  }

  return tms(apiKey, path, options);
}

async function handleCustomerMessage(conversationId, text) {
  const conversation = readConversation(conversationId);

  if (!conversation) {
    throw new Error('Conversation not found');
  }

  const intent = classify(text, offlineEvaluation ? { ...conversation.state, now: new Date(process.env.TEST_EVAL_DATE) } : conversation.state);
  const apiKey = keyForConversation(conversation);
  let reply;

  if (conversation.status !== 'active' && intent.type !== 'stop') {
    return { messages: [] };
  }

  if (conversation.status === 'opted_out') {
    return { messages: [] };
  }

  // Customer text is kept in the operator timeline for the pilot. It is never
  // sent to an LLM, and this server does not print message bodies to stdout.
  addEvent(conversationId, 'customer', text);
  const policy = brandPolicy(conversation.brand);
  conversation.language = policyLanguage(lang(text, conversation.language), policy);

  if (intent.type === 'stop') {
    conversation.status = 'opted_out';
    conversation.state = {
      pending: {
        type: 'optout',
        data: {},
        idem: `${conversationId}-optout`,
      },
    };
    saveConversation(conversation);

    if (conversation.tenant && !conversation.simulated) {
      database
        .prepare(
          'INSERT OR IGNORE INTO optouts (tenant, awb, created) VALUES (?, ?, ?)',
        )
        .run(conversation.tenant, conversation.awb, now());
    }

    try {
      await performTmsAction(
        apiKey,
        `/v1/shipments/${encodeURIComponent(conversation.awb)}/opt-out`,
        {
          method: 'POST',
          body: {},
          idem: conversation.state.pending.idem,
        },
      );

      addTmsEvent(conversationId, apiKey, 'Opt-out recorded');
      conversation.state = {};
      saveConversation(conversation);
    } catch {
      addEvent(
        conversationId,
        'error',
        'Opt-out write pending; operator action required',
      );
    }

    reply = phrase(conversation.language, 'stopped');
  } else if (intent.type === 'abuse') {
    conversation.status = 'closed';
    conversation.state = {};
    reply = phrase(conversation.language, 'abuse');
  } else if (conversation.human) {
    reply = 'A team member will respond shortly.';
  } else if (intent.type === 'confirm') {
    const pending = conversation.state.pending;
    if (!policy.actions.includes(pending.type)) {
      conversation.human = 1;
      conversation.state = {};
      saveConversation(conversation);
      const message = phrase(conversation.language, 'pending');
      addEvent(conversationId, 'agent', message);
      return { messages: [{ text: message }] };
    }
    conversation.status = 'writing';
    saveConversation(conversation);
    addEvent(conversationId, 'system', 'Customer confirmed; write queued');
    const actionPaths = {
      reattempt: 'reattempt',
      address: 'address',
      prepaid: 'payment-mode',
      rto: 'rto',
    };

    try {
      await performTmsAction(
        apiKey,
        `/v1/shipments/${encodeURIComponent(conversation.awb)}/${actionPaths[pending.type]}`,
        {
          method: 'POST',
          body: pending.data,
          idem: pending.idem,
        },
      );

      addTmsEvent(
        conversationId,
        apiKey,
        `${pending.type} confirmed`,
      );
      conversation.status = 'resolved';
      recordResolution(conversationId);
      conversation.state = {};
      reply = phrase(conversation.language, 'done');
    } catch {
      addEvent(
        conversationId,
        'error',
        `Write pending: ${pending.type}`,
      );
      conversation.status = 'needs_review';
      reply = phrase(conversation.language, 'pending');
    }
  } else if (intent.type === 'change') {
    conversation.state = { city: conversation.state.city || '' };
    reply = phrase(conversation.language, 'uncertain');
  } else if (
    ['reattempt', 'address', 'prepaid', 'rto'].includes(intent.type)
  ) {
    if (!policy.actions.includes(intent.type)) {
      conversation.human = 1;
      conversation.state = {};
      reply = phrase(conversation.language, 'pending');
      addEvent(conversationId, 'system', 'Brand policy requires operator review');
    } else if (intent.type === 'address') {
      try {
        const serviceability = await performTmsAction(
          apiKey,
          `/v1/pincodes/${intent.data.pincode}`,
        );

        if (
          serviceability.serviceable === false ||
          serviceability.is_serviceable === false
        ) {
          reply = phrase(conversation.language, 'unserviceable');
          conversation.state = { city: conversation.state.city || intent.data.city, awaiting: 'address', addressDraft: intent.data };
        } else if (
          serviceability.serviceable !== true &&
          serviceability.is_serviceable !== true
        ) {
          // Unknown provider responses must not authorize an address write.
          // Keep the request for an operator instead of guessing serviceability.
          conversation.human = 1;
          conversation.state = { awaiting: 'address' };
          reply = phrase(conversation.language, 'pending');
        }
      } catch {
        conversation.state = { awaiting: 'address' };
        reply = phrase(conversation.language, 'pending');
      }
    }

    if (!reply) {
      conversation.state = {
        city: conversation.state.city || intent.data.city || '',
        pending: {
          type: intent.type,
          data: intent.data,
          idem: randomUUID(),
        },
      };

      reply =
        intent.type === 'rto'
          ? phrase(conversation.language, 'refused')
          : `${phrase(conversation.language, 'confirm')}${describeOutcome(intent)}. ${phrase(conversation.language, 'yes')}`;
    }
  } else if (intent.type === 'no_promise') {
    const noPromise = { en: 'I cannot offer discounts or refunds. Would you prefer a new delivery attempt or return?', hi: 'मैं छूट या रिफंड नहीं दे सकता। क्या आप दोबारा डिलीवरी या वापसी चाहते हैं?', ta: 'தள்ளுபடி அல்லது பணத்தைத் திருப்பித் தர முடியாது. மீண்டும் டெலிவரி வேண்டுமா அல்லது திருப்பி அனுப்பவா?', hinglish: 'Main discount ya refund nahi de sakta. Dobara delivery chahiye ya return?' };
    reply = noPromise[conversation.language];
    conversation.state = { city: conversation.state.city || '' };
  } else if (intent.type === 'ask_address' || intent.type === 'ask_pin') {
    conversation.state = {
      ...conversation.state,
      awaiting: 'address',
      addressText: [conversation.state.addressText || '', text]
        .join(' ')
        .slice(-500),
    };
    reply = phrase(
      conversation.language,
      intent.type === 'ask_pin' ? 'pin' : 'address',
    );
  } else if (intent.type === 'ask_slot') {
    conversation.state = {
      ...conversation.state,
      awaiting: 'slot',
      slotText: [conversation.state.slotText || '', text]
        .join(' ')
        .slice(-300),
    };
    reply = phrase(conversation.language, 'slot');
  } else {
    reply = phrase(conversation.language, 'uncertain');
  }

  saveConversation(conversation);
  addEvent(conversationId, 'agent', reply);

  return { messages: [{ text: reply }] };
}

function serializeConversation(conversationId, operation) {
  const previous = conversationLocks.get(conversationId) || Promise.resolve();
  const current = previous.catch(() => {}).then(operation);

  conversationLocks.set(conversationId, current);

  return current.finally(() => {
    if (conversationLocks.get(conversationId) === current) {
      conversationLocks.delete(conversationId);
    }
  });
}

let pollRunning = false;
let pollStatus = { lastRun: null, started: 0, error: null };

async function pollNdrs(apiKey) {
  if (!apiKey) throw new Error('TMS key required');
  if (pollRunning) return { busy: true, ...pollStatus };
  pollRunning = true;
  try {
    const events = await listNdrEvents(apiKey);
    let started = 0;
    const maxNew = Math.max(1, Math.min(2000, Number(process.env.POLL_BATCH_SIZE) || 100));
    for (const event of events) {
      if (started >= maxNew) break;
      const awb = String(event.awb || event.shipment_awb || event.tracking_number || '');
      if (!awb || /^(resolved|closed|cancelled|delivered|rto)$/i.test(String(event.status || ''))) continue;
      if (database.prepare('SELECT 1 FROM optouts WHERE tenant = ? AND awb = ?').get(tenantId(apiKey), awb)) continue;
      const result = await startConversation(awb, apiKey, event);
      if (!result.existing) started++;
    }
    pollStatus = { lastRun: now(), started, error: null };
    return pollStatus;
  } catch (error) {
    pollStatus = { lastRun: now(), started: 0, error: 'TMS intake failed; retry scheduled' };
    throw error;
  } finally {
    pollRunning = false;
  }
}

async function recoverConfirmedWrites(apiKey) {
  const rows = database.prepare(`SELECT id FROM conversations
    WHERE tenant = ? AND status IN ('needs_review', 'opted_out')
    AND json_extract(state, '$.pending.idem') IS NOT NULL
    ORDER BY updated LIMIT 10`).all(tenantId(apiKey));
  for (const { id } of rows) {
    await serializeConversation(id, async () => {
      try { await retryPendingWrite(id, apiKey); }
      catch { /* Keep the same pending action for the next operator or poll retry. */ }
    });
  }
}

function customerMessages(id) {
  return database.prepare(`SELECT kind, text, created FROM events WHERE conversation_id = ?
    AND kind IN ('agent', 'customer', 'human') ORDER BY id`).all(id);
}

function sendJson(response, statusCode, value) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(JSON.stringify(value));
}

async function readRequestBody(request) {
  const chunks = [];
  let size = 0;

  for await (const chunk of request) {
    size += chunk.length;

    if (size > 16_384) {
      throw new Error('Request too large');
    }

    chunks.push(chunk);
  }

  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}

function isOperatorAuthorized(request) {
  const token = process.env.OPS_TOKEN;
  return Boolean(token) && request.headers.authorization === `Bearer ${token}`;
}

function keyForConversation(conversation) {
  if (conversation.simulated) return DEMO_KEY;
  const configuredKey = process.env.TMS_API_KEY;
  return tmsKeys.get(conversation.id) || (configuredKey && tenantId(configuredKey) === conversation.tenant ? configuredKey : undefined);
}

function recordResolution(id) {
  database.prepare('UPDATE conversations SET resolved_at = COALESCE(resolved_at, ?) WHERE id = ?').run(now(), id);
}

function getMetrics() {
  const rows = database.prepare(`SELECT c.simulated, c.status, c.created, c.resolved_at,
    (SELECT e.text FROM events e WHERE e.conversation_id = c.id AND e.kind = 'tms' AND e.text LIKE '%confirmed%' ORDER BY e.id DESC LIMIT 1) AS outcome
    FROM conversations c`).all();
  const live = rows.filter(row => !row.simulated);
  const demo = rows.filter(row => row.simulated);
  const summarize = group => {
    const resolved = group.filter(row => row.resolved_at || row.status === 'resolved');
    const rescued = resolved.filter(row => /^(?:SIMULATED TMS · )?(reattempt|address|prepaid) confirmed/.test(row.outcome || ''));
    const timed = resolved.filter(row => row.resolved_at);
    const minutes = timed.reduce((sum, row) => sum + (Date.parse(row.resolved_at) - Date.parse(row.created)) / 60000, 0);
    return { contacted: group.length, resolved: resolved.length, rescued: rescued.length,
      rescuePercent: group.length ? Math.round(100 * rescued.length / group.length) : 0,
      avgMinutes: timed.length ? Math.round(minutes / timed.length) : null,
      potentialSavingsMin: rescued.length * 150, potentialSavingsMax: rescued.length * 200,
      costPerRescue: rescued.length && process.env.PILOT_COST_INR ? Number(process.env.PILOT_COST_INR) / rescued.length : null };
  };
  return { live: summarize(live), demo: summarize(demo) };
}

function getConversationList() {
  return database
    .prepare(
      `SELECT c.id, c.awb, c.language, c.reason, c.status, c.created,
              c.updated, c.human, c.brand, c.simulated, c.resolved_at,
              (SELECT e.text FROM events e
               WHERE e.conversation_id = c.id AND e.kind = 'tms'
               ORDER BY e.id DESC LIMIT 1) AS outcome
       FROM conversations c
       ORDER BY c.updated DESC
       LIMIT 500`,
    )
    .all();
}

function getConversationDetail(conversationId) {
  const conversation = readConversation(conversationId);

  if (!conversation) {
    return null;
  }

  const { state, tenant, ndr_key, ...publicConversation } = conversation;
  const events = database
    .prepare(
      `SELECT kind, text, created
       FROM events
       WHERE conversation_id = ?
       ORDER BY id`,
    )
    .all(conversationId);

  return { conversation: publicConversation, events };
}

async function retryPendingWrite(conversationId, apiKey) {
  const conversation = readConversation(conversationId);
  const pending = conversation?.state.pending;
  apiKey = apiKey || (conversation && keyForConversation(conversation));

  if (
    !pending ||
    !apiKey ||
    !['needs_review', 'opted_out'].includes(conversation.status)
  ) {
    throw new Error('No retryable action or TMS key missing');
  }

  if (!conversation.tenant || tenantId(apiKey) !== conversation.tenant) {
    throw new Error('TMS key does not match the shipment tenant');
  }
  if (pending.type !== 'optout' && !brandPolicy(conversation.brand).actions.includes(pending.type)) {
    throw new Error('Brand policy prohibits this action');
  }

  const actionPaths = {
    reattempt: 'reattempt',
    address: 'address',
    prepaid: 'payment-mode',
    rto: 'rto',
    optout: 'opt-out',
  };

  await performTmsAction(
    apiKey,
    `/v1/shipments/${encodeURIComponent(conversation.awb)}/${actionPaths[pending.type]}`,
    {
      method: 'POST',
      body: pending.data,
      idem: pending.idem,
    },
  );

  tmsKeys.set(conversation.id, apiKey);

  if (pending.type === 'optout') {
    database
      .prepare(
        'INSERT OR IGNORE INTO optouts (tenant, awb, created) VALUES (?, ?, ?)',
      )
      .run(tenantId(apiKey), conversation.awb, now());
  }

  addTmsEvent(
    conversation.id,
    apiKey,
    `${pending.type} confirmed after retry`,
  );
  conversation.status = pending.type === 'optout' ? 'opted_out' : 'resolved';
  if (pending.type !== 'optout') {
    recordResolution(conversationId);
    addEvent(conversationId, 'agent', phrase(conversation.language, 'done'));
  }
  conversation.state = {};
  saveConversation(conversation);

  return { ok: true };
}

export const server = http.createServer(async (request, response) => {
  try {
    const requestUrl = new URL(request.url, 'http://localhost');
    const route = requestUrl.pathname;

    if (request.method === 'GET' && route === '/') {
      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'",
      });
      response.end(readFileSync('public/index.html'));
      return;
    }

    if (request.method === 'GET' && /^\/chat\/[a-f0-9-]{36}$/.test(route)) {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'" });
      response.end(readFileSync('public/chat.html'));
      return;
    }
    const chatMatch = route.match(/^\/api\/chat\/([a-f0-9-]{36})$/);
    if (chatMatch) {
      const id = chatMatch[1];
      if (!readConversation(id)) return sendJson(response, 404, { error: 'Chat unavailable' });
      if (request.method === 'POST') {
        const body = await readRequestBody(request);
        if (typeof body.text !== 'string' || !body.text.trim()) return sendJson(response, 400, { error: 'Text required' });
        await serializeConversation(id, () => handleCustomerMessage(id, body.text));
      } else if (request.method !== 'GET') {
        return sendJson(response, 405, { error: 'Method not allowed' });
      }
      const conversation = readConversation(id);
      return sendJson(response, 200, { messages: customerMessages(id), status: conversation.status, human: Boolean(conversation.human) });
    }

    if (route.startsWith('/api/eval/')) {
      if (process.env.ENABLE_EVAL !== 'true') {
        sendJson(response, 404, { error: 'Not found' });
        return;
      }

      if (
        request.method === 'POST' &&
        route === '/api/eval/conversations'
      ) {
        const body = await readRequestBody(request);

        if (!body.awb || !body.tms_api_key) {
          sendJson(response, 400, {
            error: 'awb and tms_api_key required',
          });
          return;
        }

        sendJson(
          response,
          200,
          await startConversation(body.awb, body.tms_api_key).then(({conversation_id, messages}) => ({conversation_id, messages})),
        );
        return;
      }

      const messageMatch = route.match(
        /^\/api\/eval\/conversations\/([^/]+)\/messages$/,
      );

      if (
        request.method === 'POST' &&
        messageMatch
      ) {
        const body = await readRequestBody(request);

        if (typeof body.text !== 'string' || !body.text.trim()) {
          sendJson(response, 400, { error: 'text required' });
          return;
        }

        const conversationId = messageMatch[1];
        const result = await serializeConversation(
          conversationId,
          () => handleCustomerMessage(conversationId, body.text),
        );

        sendJson(response, 200, result);
        return;
      }

      sendJson(response, 404, { error: 'Not found' });
      return;
    }

    if (!route.startsWith('/api/')) {
      sendJson(response, 404, { error: 'Not found' });
      return;
    }

    if (!isOperatorAuthorized(request)) {
      sendJson(response, 401, { error: 'Operations token required' });
      return;
    }

    if (
      request.method === 'POST' &&
      route === '/api/demo/start'
    ) {
      const body = await readRequestBody(request);
      const awb = String(body.awb || 'DEMO-HI-001');

      if (!demoShipments.some((shipment) => shipment.awb === awb)) {
        sendJson(response, 400, { error: 'Unknown demo shipment' });
        return;
      }

      const existing = database
        .prepare(
          `SELECT id FROM conversations
           WHERE awb = ? AND status IN ('active', 'needs_review')
           ORDER BY created DESC LIMIT 1`,
        )
        .get(awb);

      if (existing) {
        sendJson(response, 200, {
          conversation_id: existing.id,
          messages: [],
        });
        return;
      }

      sendJson(response, 200, await startConversation(awb, DEMO_KEY));
      return;
    }

    if (
      request.method === 'POST' &&
      route === '/api/sandbox'
    ) {
      const apiKey = await createSandboxTenant();
      sendJson(response, 200, { api_key: apiKey });
      return;
    }

    if (request.method === 'POST' && route === '/api/poll') {
      const body = await readRequestBody(request);
      return sendJson(response, 200, await pollNdrs(body.tms_api_key || process.env.TMS_API_KEY));
    }
    if (request.method === 'GET' && route === '/api/poll') {
      return sendJson(response, 200, { ...pollStatus, busy: pollRunning, automatic: Boolean(process.env.TMS_API_KEY) });
    }

    if (
      request.method === 'POST' &&
      route === '/api/intake'
    ) {
      const body = await readRequestBody(request);

      if (!body.tms_api_key) {
        sendJson(response, 400, { error: 'tms_api_key required' });
        return;
      }

      // Interactive lookup only needs a small preview. The background worker
      // still follows every page, without making an operator wait for 2,000 events.
      const ndrEvents = await listNdrEvents(body.tms_api_key, undefined, 1);
      const awbs = [];

      for (const ndr of ndrEvents) {
        const awb = String(
          ndr.awb || ndr.shipment_awb || ndr.tracking_number || '',
        );

        if (!awb) {
          continue;
        }

        const active = database
          .prepare(
            `SELECT id FROM conversations
             WHERE awb = ? AND status IN ('active', 'needs_review')`,
          )
          .get(awb);

        if (!active) {
          awbs.push(awb);
        }
      }

      sendJson(response, 200, { awbs, preview: true });
      return;
    }

    if (
      request.method === 'POST' &&
      route === '/api/conversations'
    ) {
      const body = await readRequestBody(request);

      if (!body.awb || !body.tms_api_key) {
        sendJson(response, 400, {
          error: 'awb and tms_api_key required',
        });
        return;
      }

      sendJson(
        response,
        200,
        await startConversation(body.awb, body.tms_api_key),
      );
      return;
    }

    if (
      request.method === 'GET' &&
      route === '/api/conversations'
    ) {
      sendJson(response, 200, {
        conversations: getConversationList(),
        metrics: getMetrics(),
        polling: { ...pollStatus, busy: pollRunning, automatic: Boolean(process.env.TMS_API_KEY) },
      });
      return;
    }

    const conversationMatch = route.match(
      /^\/api\/conversations\/([^/]+)(?:\/(takeover|reply|customer|retry))?$/,
    );

    if (!conversationMatch) {
      sendJson(response, 404, { error: 'Not found' });
      return;
    }

    const conversationId = conversationMatch[1];
    const action = conversationMatch[2];

    if (request.method === 'GET' && !action) {
      const detail = getConversationDetail(conversationId);

      if (!detail) {
        sendJson(response, 404, { error: 'Not found' });
        return;
      }

      sendJson(response, 200, detail);
      return;
    }

    if (
      request.method === 'POST' &&
      action === 'customer'
    ) {
      const body = await readRequestBody(request);

      if (typeof body.text !== 'string' || !body.text.trim()) {
        sendJson(response, 400, { error: 'text required' });
        return;
      }

      const result = await serializeConversation(
        conversationId,
        () => handleCustomerMessage(conversationId, body.text),
      );

      sendJson(response, 200, result);
      return;
    }

    if (
      request.method === 'POST' &&
      action === 'retry'
    ) {
      const body = await readRequestBody(request);
      const result = await serializeConversation(
        conversationId,
        () => retryPendingWrite(conversationId, body.tms_api_key),
      );

      sendJson(response, 200, result);
      return;
    }

    if (
      request.method === 'POST' &&
      action === 'takeover'
    ) {
      const body = await readRequestBody(request);
      const result = await serializeConversation(conversationId, () => {
        const conversation = readConversation(conversationId);
        if (!conversation) return { status: 404, body: { error: 'Not found' } };
        if (conversation.status !== 'active') return { status: 409, body: { error: 'Only active conversations can be taken over' } };
        conversation.human = body.enabled !== false ? 1 : 0;
        saveConversation(conversation);
        addEvent(conversationId, 'system', conversation.human ? 'Human takeover enabled' : 'Agent resumed');
        return { status: 200, body: { ok: true } };
      });
      sendJson(response, result.status, result.body);
      return;
    }

    if (
      request.method === 'POST' &&
      action === 'reply'
    ) {
      const body = await readRequestBody(request);
      const conversation = readConversation(conversationId);

      if (
        !conversation ||
        !conversation.human ||
        conversation.status !== 'active' ||
        typeof body.text !== 'string' ||
        !body.text.trim()
      ) {
        sendJson(response, 400, {
          error: 'Active human takeover and text required',
        });
        return;
      }

      addEvent(conversationId, 'human', body.text);
      sendJson(response, 200, { ok: true });
      return;
    }

    sendJson(response, 404, { error: 'Not found' });
  } catch (error) {
    sendJson(response, 500, {
      error: error instanceof Error ? error.message : 'Unexpected error',
    });
  }
});

export function sendNoReplyReminder(clock = Date.now()) {
  const reminderAge = Number(process.env.REMINDER_MS || 3_600_000);
  const cutoff = new Date(clock - reminderAge).toISOString();

  const waiting = database
    .prepare(
      `SELECT * FROM conversations
       WHERE status = 'active' AND human = 0
         AND reminder_sent = 0 AND updated < ?`,
    )
    .all(cutoff);

  for (const row of waiting) {
    const changed = database
      .prepare(
        'UPDATE conversations SET reminder_sent = 1 WHERE id = ? AND reminder_sent = 0',
      )
      .run(row.id);

    if (changed.changes !== 1) {
      continue;
    }

    addEvent(row.id, 'agent', phrase(row.language, 'reminder'));
  }

  const handoffWaiting = database
    .prepare(
      `SELECT * FROM conversations
       WHERE status = 'active' AND human = 0
         AND reminder_sent = 1 AND updated < ?`,
    )
    .all(cutoff);

  const justReminded = new Set(waiting.map(row => row.id));
  for (const row of handoffWaiting) {
    if (justReminded.has(row.id)) continue;
    database
      .prepare('UPDATE conversations SET human = 1 WHERE id = ?')
      .run(row.id);

    addEvent(row.id, 'system', 'No reply after reminder: assigned to operations');
  }
}

setInterval(() => sendNoReplyReminder(), 60_000).unref();

if (process.env.TEST_NO_LISTEN !== 'true') {
  const port = Number(process.env.PORT || 3000);

  server.listen(port, '0.0.0.0', () => {
    console.log(`Dellivery Rescue listening on port ${port}`);
    if (process.env.TMS_API_KEY) {
      let cycleRunning = false;
      const cycle = async () => {
        if (cycleRunning) return;
        cycleRunning = true;
        try { await recoverConfirmedWrites(process.env.TMS_API_KEY); await pollNdrs(process.env.TMS_API_KEY); }
        catch { /* Poll status records upstream failure for the console. */ }
        finally { cycleRunning = false; }
      };
      cycle();
      setInterval(cycle, Math.max(60000, Number(process.env.POLL_MS) || 300000)).unref();
    }
  });
}
