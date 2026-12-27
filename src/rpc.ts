import { FoglessError, mapRpcError } from './errors.js';
import { FoglessTransport, parseCredits } from './http.js';
import {
  FOGLESS_RPC_MAX_BATCH,
  type DexPricesParams,
  type EpochRangeParams,
  type FunderParams,
  type MintLaunchParams,
  type RpcBatchItem,
  type RpcBatchResponse,
  type RpcBatchResultItem,
  type RpcCatalogue,
  type RpcResponse,
  type SameFunderParams,
  type SqlQueryParams,
  type SqlQueryResult,
  type WalletPostingsParams,
} from './types.js';

export class FoglessRpcClient {
  private nextId = 1;

  constructor(private readonly transport: FoglessTransport) {}

  async catalogue(): Promise<RpcCatalogue> {
    const { data } = await this.transport.requestJson<RpcCatalogue>('/api/rpc', { method: 'GET' });
    return data;
  }

  async call<T = unknown>(method: string, params?: Record<string, unknown>): Promise<RpcResponse<T>> {
    const id = this.nextId++;
    const { response, text } = await this.transport.request('/api/rpc', {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) }),
    });
    const parsed = text.trim() ? (JSON.parse(text) as Record<string, unknown>) : null;
    const credits = parseCredits(response.headers);
    if (parsed && typeof parsed === 'object' && 'error' in parsed && parsed.error) {
      const err = parsed.error as { code?: number; message?: string; data?: Record<string, unknown> };
      const retrySec = Number(response.headers.get('Retry-After')) || undefined;
      const jitterSec = Number(response.headers.get('X-Fogless-Retry-After-Jitter')) || undefined;
      throw mapRpcError(
        err.code ?? -32052,
        err.message ?? `Fogless RPC error (HTTP ${response.status})`,
        response.status,
        err.data,
        retrySec,
        jitterSec,
      );
    }
    if (!response.ok || !parsed || !('result' in parsed)) {
      throw new FoglessError(`Fogless RPC HTTP ${response.status}`, { status: response.status });
    }
    return { result: parsed.result as T, credits };
  }

  async batch<T = unknown>(items: RpcBatchItem[]): Promise<RpcBatchResponse<T>> {
    if (items.length === 0 || items.length > FOGLESS_RPC_MAX_BATCH) {
      throw new FoglessError(`JSON-RPC batch must contain between 1 and ${FOGLESS_RPC_MAX_BATCH} requests.`, {
        code: -32600,
      });
    }
    const payload = items.map((item) => ({
      jsonrpc: '2.0',
      id: item.id ?? this.nextId++,
      method: item.method,
      ...(item.params ? { params: item.params } : {}),
    }));
    const { response, text } = await this.transport.request('/api/rpc', {
      method: 'POST',
      auth: true,
      body: JSON.stringify(payload),
    });
    const parsed = text.trim() ? JSON.parse(text) : null;
    const credits = parseCredits(response.headers);
    if (!Array.isArray(parsed)) {
      if (parsed && typeof parsed === 'object' && 'error' in parsed) {
        const err = (parsed as { error: { code?: number; message?: string; data?: Record<string, unknown> } }).error;
        throw mapRpcError(err.code ?? -32600, err.message ?? 'Batch failed', response.status, err.data);
      }
      throw new FoglessError(`Unexpected batch response (HTTP ${response.status})`, { status: response.status });
    }
    return { results: parsed as RpcBatchResultItem<T>[], credits };
  }

  getMethods = () => this.call<RpcCatalogue>('fogless_getMethods');
  getFreshness = (params?: EpochRangeParams) => this.call('fogless_getFreshness', params as Record<string, unknown>);
  getOverview = () => this.call('fogless_getOverview');
  getSchema = () => this.call('fogless_getSchema');
  getEpoch = (epoch: number) => this.call('fogless_getEpoch', { epoch });
  getSlot = (slot: number) => this.call('fogless_getSlot', { slot });
  getRollups = (params?: EpochRangeParams) => this.call('fogless_getRollups', params as Record<string, unknown>);
  getSignatureEffects = (signature: string, range?: EpochRangeParams) =>
    this.call('fogless_getSignatureEffects', { signature, ...range });
  getTransactionEffects = (epoch: number, slot: number, index: number) =>
    this.call('fogless_getTransactionEffects', { epoch, slot, index });
  getWalletEpochs = (address: string, range?: EpochRangeParams) =>
    this.call('fogless_getWalletEpochs', { address, ...range });
  getWalletPostings = (params: WalletPostingsParams) =>
    this.call('fogless_getWalletPostings', params as unknown as Record<string, unknown>);
  getWalletSummary = (address: string, range?: EpochRangeParams) =>
    this.call('fogless_getWalletSummary', { address, ...range });
  getDexPrices = (params: DexPricesParams) =>
    this.call('fogless_getDexPrices', params as unknown as Record<string, unknown>);
  getFirstFunder = (params: FunderParams) =>
    this.call('fogless_getFirstFunder', params as unknown as Record<string, unknown>);
  getSameFunder = (params: SameFunderParams) =>
    this.call('fogless_getSameFunder', params as unknown as Record<string, unknown>);
  getMintLaunch = (params: MintLaunchParams) =>
    this.call('fogless_getMintLaunch', params as unknown as Record<string, unknown>);
  sql = (params: SqlQueryParams) =>
    this.call<SqlQueryResult>('fogless_sql', params as unknown as Record<string, unknown>);

  // Paid-tier Solana DAS methods (Pro / Builder API / Desk)
  getAsset = (id: string, extra?: Record<string, unknown>) => this.call('getAsset', { id, ...extra });
  getAssetProof = (id: string) => this.call('getAssetProof', { id });
  getAssetBatch = (ids: string[]) => this.call('getAssetBatch', { ids });
  getAssetProofBatch = (ids: string[]) => this.call('getAssetProofBatch', { ids });
  getAssetsByOwner = (params: { ownerAddress: string; page?: number; limit?: number; [key: string]: unknown }) =>
    this.call('getAssetsByOwner', params);
  getAssetsByGroup = (params: {
    groupKey: string;
    groupValue: string;
    page?: number;
    limit?: number;
    [key: string]: unknown;
  }) => this.call('getAssetsByGroup', params);
  searchAssets = (params: Record<string, unknown>) => this.call('searchAssets', params);
}
