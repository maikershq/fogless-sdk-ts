export const DEFAULT_BASE_URL = 'https://fogless.xyz';
export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_MAX_RETRIES = 2;
export const FOGLESS_RPC_MAX_BATCH = 10;
export const MCP_PROTOCOL_VERSION = '2026-07-28';
export const MCP_LEGACY_VERSION = '2025-11-25';

export type McpToolset = 'all' | 'core' | 'discover' | 'forensics' | 'investigator' | 'prices' | 'sql';

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export interface FoglessClientOptions {
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  toolset?: McpToolset;
  userAgent?: string;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
}

export interface RpcCredits {
  cost: number | null;
  remaining: number | null;
  limit: number | null;
  resetAt: string | null;
}

export interface RpcResponse<T = unknown> {
  result: T;
  credits: RpcCredits | null;
}

export interface RpcBatchItem {
  method: string;
  params?: Record<string, unknown>;
  id?: string | number;
}

export interface RpcBatchResultItem<T = unknown> {
  id: string | number | null;
  result?: T;
  error?: { code: number; message: string; data?: Record<string, unknown> };
}

export interface RpcBatchResponse<T = unknown> {
  results: RpcBatchResultItem<T>[];
  credits: RpcCredits | null;
}

export interface RpcMethodSpec {
  name: string;
  category: string;
  credits: number;
  minTier: 'any_key' | 'paid' | 'api_or_desk';
  summary: string;
}

export interface RpcCatalogue {
  name: string;
  endpoint: string;
  protocol: string;
  readOnly: boolean;
  notValidatorRpc: boolean;
  scope: string;
  auth: string;
  rateLimitPerMinutePerWallet: number;
  maxBatch: number;
  tiers: Record<string, string>;
  methods: RpcMethodSpec[];
}

export interface EpochRangeParams {
  from?: number;
  to?: number;
}

export interface WalletPostingsParams extends EpochRangeParams {
  address: string;
  minSlot?: number;
  maxSlot?: number;
  roles?: number;
  limit?: number;
  offset?: number;
  order?: 'asc' | 'desc';
}

export interface DexPricesParams extends EpochRangeParams {
  mint: string;
  fromTime?: number;
  toTime?: number;
  bucketSec?: number;
  minSol?: number;
  minUsd?: number;
}

export interface FunderParams extends EpochRangeParams {
  address: string;
  minLamports?: number;
}

export interface SameFunderParams extends FunderParams {
  windowSecs?: number;
  limit?: number;
}

export interface MintLaunchParams extends EpochRangeParams {
  mint: string;
  blocks?: number;
}

export interface SqlQueryParams extends EpochRangeParams {
  sql: string;
}

export interface SqlQueryResult {
  columns?: string[];
  rows?: unknown[][];
  warning?: string;
  unfinished?: unknown;
  [key: string]: unknown;
}

export interface McpSyncMeta {
  state: string | null;
  updatedAt: number | null;
  tipSlot: number | null;
  indexedSlot: number | null;
  lagSlots: number | null;
  slotsToSync: number | null;
  estimated: boolean | null;
}

export interface McpRateLimit {
  limit: number | null;
  remaining: number | null;
  resetSec: number | null;
  hourLimit: number | null;
  hourRemaining: number | null;
  tier: string | null;
  multiplier: number | null;
  retryAfterSec: number | null;
  retryAfterJitterSec: number | null;
}

export interface McpReceipt {
  v: 1;
  alg: 'Ed25519';
  keyId: string;
  tool: string;
  argsHash: string;
  slotWatermark: number | null;
  coverageHash: string | null;
  resultSha256: string;
  issuedAt: string;
  sig: string;
}

export interface ReceiptKeyDocument {
  issuer: string;
  format: string;
  alg: 'Ed25519';
  keyId: string;
  ephemeral: boolean;
  publicKeyPem: string;
  publicKeyJwk: Record<string, unknown>;
}

export interface McpToolResult<T = Record<string, unknown>> {
  content: { type: 'text'; text: string }[];
  structuredContent?: T & { receipt?: McpReceipt; sync?: McpSyncMeta };
  isError: boolean;
  receiptVerified?: boolean;
  sync: McpSyncMeta | null;
  rateLimit: McpRateLimit | null;
  raw?: unknown;
}

export interface McpTaskRecord {
  taskId: string;
  status: 'working' | 'completed' | 'failed' | 'cancelled';
  statusMessage?: string;
  pollInterval?: number;
  createdAt?: string;
  lastUpdatedAt?: string;
  ttl?: number | null;
}

export interface HealthResponse {
  ok: boolean;
  [key: string]: unknown;
}
