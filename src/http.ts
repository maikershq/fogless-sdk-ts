import {
  FoglessAuthError,
  FoglessError,
  FoglessRateLimitError,
  FoglessTierError,
  FoglessTimeoutError,
} from './errors.js';
import {
  DEFAULT_BASE_URL,
  DEFAULT_MAX_RETRIES,
  DEFAULT_TIMEOUT_MS,
  type FetchLike,
  type FoglessClientOptions,
  type McpRateLimit,
  type McpSyncMeta,
  type RpcCredits,
} from './types.js';

const parseIntHeader = (headers: Headers, name: string): number | null => {
  const raw = headers.get(name);
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};

export function parseCredits(headers: Headers): RpcCredits | null {
  const cost = parseIntHeader(headers, 'X-Fogless-Credits-Cost');
  const remaining = parseIntHeader(headers, 'X-Fogless-Credits-Remaining');
  const limit = parseIntHeader(headers, 'X-Fogless-Credits-Limit');
  const resetAt = headers.get('X-Fogless-Credits-Reset');
  if (cost === null && remaining === null && limit === null && !resetAt) return null;
  return { cost, remaining, limit, resetAt };
}

export function parseSyncMeta(headers: Headers): McpSyncMeta | null {
  const state = headers.get('X-Fogless-Sync-State');
  const updatedAt = parseIntHeader(headers, 'X-Fogless-Sync-Updated-At');
  const tipSlot = parseIntHeader(headers, 'X-Fogless-Tip-Slot');
  const indexedSlot = parseIntHeader(headers, 'X-Fogless-Indexed-Slot');
  const lagSlots = parseIntHeader(headers, 'X-Fogless-Lag-Slots');
  const slotsToSync = parseIntHeader(headers, 'X-Fogless-Slots-To-Sync');
  const estRaw = headers.get('X-Fogless-Sync-Estimated');
  const estimated = estRaw === null ? null : estRaw === 'true';
  if (!state && tipSlot === null && indexedSlot === null) return null;
  return { state, updatedAt, tipSlot, indexedSlot, lagSlots, slotsToSync, estimated };
}

export function parseRateLimit(headers: Headers): McpRateLimit | null {
  const limit = parseIntHeader(headers, 'RateLimit-Limit');
  const remaining = parseIntHeader(headers, 'RateLimit-Remaining');
  const resetSec = parseIntHeader(headers, 'RateLimit-Reset');
  const hourLimit = parseIntHeader(headers, 'X-RateLimit-Limit-Hour');
  const hourRemaining = parseIntHeader(headers, 'X-RateLimit-Remaining-Hour');
  const tier = headers.get('X-Fogless-Tier');
  const multiplier = parseIntHeader(headers, 'X-Fogless-Multiplier');
  const retryAfterSec = parseIntHeader(headers, 'Retry-After');
  const retryAfterJitterSec = parseIntHeader(headers, 'X-Fogless-Retry-After-Jitter');
  if (limit === null && remaining === null && !tier && retryAfterSec === null) return null;
  return {
    limit,
    remaining,
    resetSec,
    hourLimit,
    hourRemaining,
    tier,
    multiplier,
    retryAfterSec,
    retryAfterJitterSec,
  };
}

export class FoglessTransport {
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly maxRetries: number;
  readonly userAgent: string;
  private readonly apiKey?: string;
  private readonly fetchImpl: FetchLike;
  private readonly sleepImpl: (ms: number) => Promise<void>;

  constructor(options: FoglessClientOptions = {}) {
    const envKey = typeof process !== 'undefined' ? process.env?.FOGLESS_API_KEY : undefined;
    this.apiKey = (options.apiKey ?? envKey)?.trim() || undefined;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES);
    this.userAgent = options.userAgent ?? '@maikers/fogless-sdk/0.1.0';
    this.fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.sleepImpl = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  get hasApiKey(): boolean {
    return Boolean(this.apiKey);
  }

  async request(
    path: string,
    init: {
      method?: 'GET' | 'POST';
      auth?: boolean;
      headers?: Record<string, string>;
      body?: string;
      accept?: string;
    } = {},
  ): Promise<{ response: Response; text: string }> {
    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const headers: Record<string, string> = {
      Accept: init.accept ?? 'application/json',
      'User-Agent': this.userAgent,
      ...init.headers,
    };
    if (init.body !== undefined && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (init.auth) {
      if (!this.apiKey) {
        throw new FoglessAuthError(
          'Fogless API key required. Pass apiKey or set FOGLESS_API_KEY (create keys at https://fogless.xyz/agents).',
          { status: 401, code: -32001 },
        );
      }
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    let attempt = 0;
    while (true) {
      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method: init.method ?? 'GET',
          headers,
          body: init.body,
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'TimeoutError') {
          throw new FoglessTimeoutError(`Fogless request timed out after ${this.timeoutMs}ms`, { status: 504 });
        }
        throw new FoglessError(`Fogless network error: ${err instanceof Error ? err.message : String(err)}`, {
          cause: err,
        });
      }

      if ((response.status === 429 || response.status === 503) && attempt < this.maxRetries) {
        const retrySec =
          parseIntHeader(response.headers, 'X-Fogless-Retry-After-Jitter') ??
          parseIntHeader(response.headers, 'Retry-After') ??
          1;
        attempt += 1;
        await this.sleepImpl(Math.min(30, Math.max(1, retrySec)) * 1000);
        continue;
      }

      const text = await response.text();
      return { response, text };
    }
  }

  async requestJson<T>(
    path: string,
    init: { method?: 'GET' | 'POST'; auth?: boolean; headers?: Record<string, string>; body?: unknown } = {},
  ): Promise<{ data: T; response: Response }> {
    const { response, text } = await this.request(path, {
      method: init.method,
      auth: init.auth,
      headers: init.headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    const parsed = text.trim() ? safeParseJson(text) : null;
    if (!response.ok) {
      const msg = extractErrorMessage(parsed, response.status);
      const retryAfterSec = parseIntHeader(response.headers, 'Retry-After') ?? undefined;
      const retryAfterJitterSec = parseIntHeader(response.headers, 'X-Fogless-Retry-After-Jitter') ?? undefined;
      if (response.status === 401) throw new FoglessAuthError(msg, { status: 401 });
      if (response.status === 403) throw new FoglessTierError(msg, { status: 403 });
      if (response.status === 429) {
        throw new FoglessRateLimitError(msg, { status: 429, retryAfterSec, retryAfterJitterSec });
      }
      if (response.status === 504) throw new FoglessTimeoutError(msg, { status: 504 });
      throw new FoglessError(msg, { status: response.status });
    }
    return { data: parsed as T, response };
  }
}

function safeParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function extractErrorMessage(parsed: unknown, status: number): string {
  if (parsed && typeof parsed === 'object') {
    const rec = parsed as Record<string, unknown>;
    if (typeof rec.message === 'string') return rec.message;
    if (typeof rec.error === 'string') return rec.error;
    if (rec.error && typeof rec.error === 'object') {
      const errObj = rec.error as Record<string, unknown>;
      if (typeof errObj.message === 'string') return errObj.message;
    }
  }
  return `Fogless HTTP ${status}`;
}
