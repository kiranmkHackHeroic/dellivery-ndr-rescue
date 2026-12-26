import { createHash } from 'node:crypto';

const DEFAULT_BASE_URL = 'https://d2fx6o52qv8n2b.cloudfront.net';
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 5;
const DEFAULT_SPACING_MS = 2_100;

function retryDelay(response, attempt) {
  const retryAfter = response.headers.get('retry-after');
  const seconds = Number(retryAfter);

  if (Number.isFinite(seconds) && seconds > 0) {
    return seconds * 1_000;
  }

  // Some servers send Retry-After as an HTTP date instead of seconds.
  if (retryAfter) {
    const dateDelay = Date.parse(retryAfter) - Date.now();

    if (Number.isFinite(dateDelay) && dateDelay > 0) {
      return dateDelay;
    }
  }

  return 500 * 2 ** attempt;
}

export function makeTmsClient({
  baseUrl = process.env.TMS_BASE_URL || DEFAULT_BASE_URL,
  fetchFn = fetch,
  spacingMs = DEFAULT_SPACING_MS,
  sleep = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
} = {}) {
  const nextAllowedRequestAt = new Map();

  return async function requestTms(
    apiKey,
    path,
    { method = 'GET', body, idem } = {},
  ) {
    if (!apiKey) {
      throw new Error('TMS key unavailable after restart');
    }

    if (method !== 'GET' && !idem) {
      throw new Error('TMS writes require an idempotency key');
    }

    // Store a hash so the API key itself is never retained in the limiter map.
    const keyHash = createHash('sha256').update(apiKey).digest('hex');

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const now = Date.now();
      const previousReservation = nextAllowedRequestAt.get(keyHash) || now;
      const waitForSpacing = Math.max(0, previousReservation - now);

      nextAllowedRequestAt.set(
        keyHash,
        Math.max(previousReservation, now) + spacingMs,
      );

      if (waitForSpacing > 0) {
        await sleep(waitForSpacing);
      }

      let response;

      try {
        response = await fetchFn(`${baseUrl}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            ...(idem ? { 'Idempotency-Key': idem } : {}),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (error) {
        if (attempt === MAX_ATTEMPTS - 1) {
          throw error;
        }

        await sleep(500 * 2 ** attempt);
        continue;
      }

      if (response.ok) {
        const responseText = await response.text();

        if (!responseText) {
          return {};
        }

        try {
          return JSON.parse(responseText);
        } catch {
          throw new Error('TMS response was not valid JSON');
        }
      }

      const shouldRetry =
        response.status === 408 ||
        response.status === 425 ||
        response.status === 429 ||
        response.status >= 500;

      if (!shouldRetry) {
        throw new Error(`TMS HTTP ${response.status}`);
      }

      if (attempt === MAX_ATTEMPTS - 1) {
        throw new Error(`TMS HTTP ${response.status}`);
      }

      await sleep(retryDelay(response, attempt));
    }

    throw new Error('TMS request failed after retries');
  };
}
