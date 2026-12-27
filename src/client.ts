import { FoglessTransport } from './http.js';
import { FoglessMcpClient } from './mcp.js';
import { FoglessRpcClient } from './rpc.js';
import type {
  FoglessClientOptions,
  HealthResponse,
  ReceiptKeyDocument,
  SqlQueryParams,
  SqlQueryResult,
} from './types.js';

export class FoglessSqlClient {
  constructor(private readonly transport: FoglessTransport) {}

  async schema<T = Record<string, unknown>>(): Promise<T> {
    const { data } = await this.transport.requestJson<T>('/api/encoded/sql', { method: 'GET', auth: true });
    return data;
  }

  async query(params: SqlQueryParams): Promise<SqlQueryResult> {
    const { data } = await this.transport.requestJson<SqlQueryResult>('/api/encoded/sql', {
      method: 'POST',
      auth: true,
      body: params,
    });
    return data;
  }
}

export class FoglessClient {
  readonly rpc: FoglessRpcClient;
  readonly mcp: FoglessMcpClient;
  readonly sql: FoglessSqlClient;
  private readonly transport: FoglessTransport;

  constructor(options: FoglessClientOptions = {}) {
    this.transport = new FoglessTransport(options);
    this.rpc = new FoglessRpcClient(this.transport);
    this.mcp = new FoglessMcpClient(this.transport, options.toolset);
    this.sql = new FoglessSqlClient(this.transport);
  }

  async health(): Promise<HealthResponse> {
    const { data } = await this.transport.requestJson<HealthResponse>('/api/health');
    return data;
  }

  async network<T = Record<string, unknown>>(): Promise<T> {
    const { data } = await this.transport.requestJson<T>('/api/network');
    return data;
  }

  async priceSources<T = Record<string, unknown>>(mint?: string): Promise<T> {
    const path = mint ? `/api/price-sources?mint=${encodeURIComponent(mint)}` : '/api/price-sources';
    const { data } = await this.transport.requestJson<T>(path);
    return data;
  }

  async longTail<T = Record<string, unknown>>(): Promise<T> {
    const { data } = await this.transport.requestJson<T>('/api/long-tail');
    return data;
  }

  async receiptKey(): Promise<ReceiptKeyDocument> {
    const { data } = await this.transport.requestJson<ReceiptKeyDocument>('/.well-known/fogless-receipt-key.json');
    return data;
  }

  async llmsTxt(): Promise<string> {
    const { text } = await this.transport.request('/llms.txt', { accept: 'text/plain' });
    return text;
  }
}
