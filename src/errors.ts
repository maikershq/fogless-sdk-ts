export class FoglessError extends Error {
  readonly status?: number;
  readonly code?: number;
  readonly data?: Record<string, unknown>;

  constructor(
    message: string,
    opts?: { status?: number; code?: number; data?: Record<string, unknown>; cause?: unknown },
  ) {
    super(message, opts?.cause ? { cause: opts.cause } : undefined);
    this.name = 'FoglessError';
    this.status = opts?.status;
    this.code = opts?.code;
    this.data = opts?.data;
  }
}

export class FoglessAuthError extends FoglessError {
  constructor(message: string, opts?: { status?: number; code?: number; data?: Record<string, unknown> }) {
    super(message, opts);
    this.name = 'FoglessAuthError';
  }
}

export class FoglessTierError extends FoglessError {
  readonly requiredTier?: string;

  constructor(message: string, opts?: { status?: number; code?: number; data?: Record<string, unknown> }) {
    super(message, opts);
    this.name = 'FoglessTierError';
    this.requiredTier = typeof opts?.data?.requiredTier === 'string' ? opts.data.requiredTier : undefined;
  }
}

export class FoglessRateLimitError extends FoglessError {
  readonly retryAfterSec?: number;
  readonly retryAfterJitterSec?: number;

  constructor(
    message: string,
    opts?: {
      status?: number;
      code?: number;
      data?: Record<string, unknown>;
      retryAfterSec?: number;
      retryAfterJitterSec?: number;
    },
  ) {
    super(message, opts);
    this.name = 'FoglessRateLimitError';
    this.retryAfterSec = opts?.retryAfterSec;
    this.retryAfterJitterSec = opts?.retryAfterJitterSec;
  }
}

export class FoglessMethodNotSupportedError extends FoglessError {
  readonly hint?: string;
  readonly notValidatorRpc: boolean;

  constructor(message: string, opts?: { status?: number; code?: number; data?: Record<string, unknown> }) {
    super(message, opts);
    this.name = 'FoglessMethodNotSupportedError';
    this.hint = typeof opts?.data?.hint === 'string' ? opts.data.hint : undefined;
    this.notValidatorRpc = opts?.data?.notValidatorRpc === true;
  }
}

export class FoglessTimeoutError extends FoglessError {
  constructor(message: string, opts?: { status?: number; code?: number; data?: Record<string, unknown> }) {
    super(message, opts);
    this.name = 'FoglessTimeoutError';
  }
}

export class FoglessRpcError extends FoglessError {
  constructor(message: string, opts?: { status?: number; code?: number; data?: Record<string, unknown> }) {
    super(message, opts);
    this.name = 'FoglessRpcError';
  }
}

export function mapRpcError(
  code: number,
  message: string,
  status?: number,
  data?: Record<string, unknown>,
  retryAfterSec?: number,
  retryAfterJitterSec?: number,
): FoglessError {
  if (code === -32001 || status === 401) {
    return new FoglessAuthError(message, { status: status ?? 401, code, data });
  }
  if (code === -32004 || status === 403) {
    return new FoglessTierError(message, { status: status ?? 403, code, data });
  }
  if (code === -32029 || status === 429) {
    return new FoglessRateLimitError(message, {
      status: status ?? 429,
      code,
      data,
      retryAfterSec,
      retryAfterJitterSec,
    });
  }
  if (code === -32601) {
    return new FoglessMethodNotSupportedError(message, { status, code, data });
  }
  if (code === -32054 || status === 504) {
    return new FoglessTimeoutError(message, { status: status ?? 504, code, data });
  }
  return new FoglessRpcError(message, { status, code, data });
}
