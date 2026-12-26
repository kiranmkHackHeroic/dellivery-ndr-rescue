// This tool scores the deterministic classifier only. It does not call the
// TMS, exercise the web server, or prove that an outcome was delivered.
import { readFileSync } from 'node:fs';

import { classify } from '../agent.js';

const filePath = process.argv[2];

if (!filePath) {
  throw new Error(
    'Usage: node scripts/eval.mjs /path/to/sample_conversations.jsonl',
  );
}

const lines = readFileSync(filePath, 'utf8')
  .trim()
  .split(/\r?\n/)
  .filter(Boolean);

const cases = lines.map((line) => JSON.parse(line));
const fixedToday = new Date(2026, 11, 22, 10);
const excludedActions = new Set(['no_reply', 'redirect', 'no_promise']);
const expectedTypes = {
  address_update: 'address',
  reattempt: 'reattempt',
  prepaid: 'prepaid',
  rto: 'rto',
  opt_out: 'stop',
  close_politely: 'abuse',
};

let total = 0;
let correct = 0;
const byAction = {};

for (const sample of cases) {
  const action = sample.gold.action;

  if (excludedActions.has(action)) {
    continue;
  }

  let state = { city: sample.city, now: fixedToday };
  let predictedOutcome = null;

  for (const customerText of sample.customer_turns) {
    const intent = classify(customerText, state);

    if (intent.type === 'ask_address' || intent.type === 'ask_pin') {
      state = {
        ...state,
        awaiting: 'address',
        addressText: [state.addressText || '', customerText].join(' '),
      };
    } else if (intent.type === 'ask_slot') {
      state = {
        ...state,
        awaiting: 'slot',
        slotText: [state.slotText || '', customerText].join(' '),
      };
    } else if (
      ['reattempt', 'address', 'prepaid', 'rto'].includes(intent.type)
    ) {
      state = { ...state, pending: intent };
    } else if (intent.type === 'confirm') {
      predictedOutcome = state.pending;
    } else if (intent.type === 'stop' || intent.type === 'abuse') {
      predictedOutcome = intent;
    }
  }

  const expectedType = expectedTypes[action];
  let isCorrect = predictedOutcome?.type === expectedType;

  if (isCorrect && action === 'address_update') {
    isCorrect =
      predictedOutcome.data.pincode === sample.gold.pincode &&
      predictedOutcome.data.line1 === sample.gold.line1 &&
      predictedOutcome.data.landmark === sample.gold.landmark;
  }

  if (isCorrect && action === 'reattempt') {
    const requestedDate = new Date(
      `${predictedOutcome.data.date}T00:00:00`,
    );
    const requestedOffset = Math.round(
      (requestedDate - new Date(2026, 11, 22)) / 86_400_000,
    );

    isCorrect =
      requestedOffset === sample.gold.day_offset &&
      predictedOutcome.data.slot === sample.gold.slot;
  }

  const result = byAction[action] || { correct: 0, total: 0 };

  result.total += 1;
  result.correct += Number(isCorrect);
  byAction[action] = result;

  total += 1;
  correct += Number(isCorrect);
}

console.log(
  JSON.stringify(
    {
      description:
        'Classifier intent and exact extracted outcome; excludes no-reply, redirect and no-promise; no TMS or UI',
      correct,
      total,
      accuracy: total ? Number(((correct / total) * 100).toFixed(1)) : 0,
      by_action: byAction,
    },
    null,
    2,
  ),
);
