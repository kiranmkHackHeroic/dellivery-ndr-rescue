import { randomUUID } from 'node:crypto';

const DEFAULT_BASE_URL = 'https://d2fx6o52qv8n2b.cloudfront.net';
const MAX_ATTEMPTS = 5;

function retryDelay(response, attempt) {
  const retryAfter = response.headers.get('retry-after');
  const seconds = Number(retryAfter);

  if (Number.isFinite(seconds) && seconds > 0) {
    return seconds * 1_000;
  }

  if (retryAfter) {
    const dateDelay = Date.parse(retryAfter) - Date.now();

    if (Number.isFinite(dateDelay) && dateDelay > 0) {
      return dateDelay;
    }
  }

  return 500 * 2 ** attempt;
}

function errorMessage(responseText) {
  if (!responseText) {
    return '';
  }

  try {
    const body = JSON.parse(responseText);

    if (typeof body.error === 'string') {
      return body.error;
    }

    if (typeof body.message === 'string') {
      return body.message;
    }
  } catch {
    // Some proxies return an HTML or plain-text error page.
  }

  return responseText
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function createSandboxTenant({
  baseUrl = process.env.TMS_BASE_URL || DEFAULT_BASE_URL,
  fetchFn = fetch,
  sleep = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
  idempotencyKey = randomUUID(),
} = {}) {
  let lastError;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    let response;

    try {
      response = await fetchFn(`${baseUrl}/v1/sandbox/tenants`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({ name: 'Rescue evaluation demo' }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      lastError = error;

      if (attempt === MAX_ATTEMPTS - 1) {
        break;
      }

      await sleep(500 * 2 ** attempt);
      continue;
    }

    if (response.ok) {
      let body;

      try {
        body = await response.json();
      } catch {
        throw new Error('Sandbox tenant response was not valid JSON');
      }

      const apiKey =
        body.api_key || body.key || body.token || body.tenant?.api_key;

      if (typeof apiKey !== 'string' || !apiKey) {
        throw new Error('Sandbox tenant response missing API key');
      }

      return apiKey;
    }

    let responseText = '';

    try {
      responseText = await response.text();
    } catch {
      // Keep the HTTP status even when the server sends no readable body.
    }

    const message = errorMessage(responseText);
    lastError = new Error(
      `Sandbox tenant creation failed: HTTP ${response.status}` +
        (message ? ` — ${message.slice(0, 160)}` : ''),
    );

    const retryable =
      response.status === 408 ||
      response.status === 425 ||
      response.status === 429 ||
      response.status >= 500;

    if (!retryable) {
      throw lastError;
    }

    if (attempt === MAX_ATTEMPTS - 1) {
      break;
    }

    await sleep(retryDelay(response, attempt));
  }

  throw lastError || new Error('Sandbox tenant creation failed');
}
