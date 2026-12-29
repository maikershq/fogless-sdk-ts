import { verifyToolResultReceipt } from './canonical.js';
import { FoglessError, mapRpcError } from './errors.js';
import { FoglessTransport, parseRateLimit, parseSyncMeta } from './http.js';
import {
  MCP_LEGACY_VERSION,
  MCP_PROTOCOL_VERSION,
  type McpRateLimit,
  type McpSyncMeta,
  type McpTaskRecord,
  type McpToolResult,
  type McpToolset,
  type ReceiptKeyDocument,
} from './types.js';

const VERSION_META = 'io.modelcontextprotocol/protocolVersion';
const CLIENT_CAPS_META = 'io.modelcontextprotocol/clientCapabilities';

export class FoglessMcpClient {
  private nextId = 1;
  private cachedReceiptKey: ReceiptKeyDocument | null = null;

  constructor(
    private readonly transport: FoglessTransport,
    private readonly defaultToolset: McpToolset = 'all',
  ) {}

  private endpoint(toolset?: McpToolset): string {
    const selected = toolset ?? this.defaultToolset;
    return selected && selected !== 'all' ? `/mcp?toolset=${encodeURIComponent(selected)}` : '/mcp';
  }

  private async postModern<T>(
    method: string,
    params: Record<string, unknown> = {},
    opts: { toolset?: McpToolset; toolName?: string } = {},
  ): Promise<{ result: T; sync: McpSyncMeta | null; rateLimit: McpRateLimit | null }> {
    const id = this.nextId++;
    const headers: Record<string, string> = {
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': MCP_PROTOCOL_VERSION,
      'Mcp-Method': method,
      ...(opts.toolName ? { 'Mcp-Name': opts.toolName } : {}),
    };
    const body = {
      jsonrpc: '2.0',
      id,
      method,
      params: {
        ...params,
        _meta: {
          [VERSION_META]: MCP_PROTOCOL_VERSION,
          [CLIENT_CAPS_META]: {},
        },
      },
    };
    const { response, text } = await this.transport.request(this.endpoint(opts.toolset), {
      method: 'POST',
      auth: true,
      headers,
      body: JSON.stringify(body),
    });
    const parsed = text.trim() ? (JSON.parse(text) as Record<string, unknown>) : null;
    const sync = parseSyncMeta(response.headers);
    const rateLimit = parseRateLimit(response.headers);
    if (parsed && 'error' in parsed && parsed.error) {
      const err = parsed.error as { code?: number; message?: string; data?: Record<string, unknown> };
      throw mapRpcError(
        err.code ?? -32052,
        err.message ?? `MCP error (HTTP ${response.status})`,
        response.status,
        err.data,
        rateLimit?.retryAfterSec ?? undefined,
        rateLimit?.retryAfterJitterSec ?? undefined,
      );
    }
    if (!response.ok || !parsed || !('result' in parsed)) {
      throw new FoglessError(`Fogless MCP HTTP ${response.status}`, { status: response.status });
    }
    return { result: parsed.result as T, sync, rateLimit };
  }

  async initialize(clientInfo = { name: '@maikers/fogless-sdk', version: '0.1.0' }) {
    const id = this.nextId++;
    const { response, text } = await this.transport.request(this.endpoint(), {
      method: 'POST',
      auth: true,
      headers: { Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id,
        method: 'initialize',
        params: { protocolVersion: MCP_LEGACY_VERSION, capabilities: {}, clientInfo },
      }),
    });
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if ('error' in parsed && parsed.error) {
      const err = parsed.error as { code?: number; message?: string; data?: Record<string, unknown> };
      throw mapRpcError(err.code ?? -32052, err.message ?? 'Initialize failed', response.status, err.data);
    }
    return parsed.result;
  }

  discover = (toolset?: McpToolset) => this.postModern('server/discover', {}, { toolset });
  listTools = (toolset?: McpToolset) => this.postModern('tools/list', {}, { toolset });
  listResources = () => this.postModern('resources/list');
  readResource = (uri: string) => this.postModern('resources/read', { uri });
  ping = () => this.postModern('ping');
  getTask = (taskId: string) => this.postModern<McpTaskRecord>('tasks/get', { taskId });
  getTaskResult = (taskId: string) => this.postModern<McpToolResult>('tasks/result', { taskId });
  cancelTask = (taskId: string) => this.postModern<McpTaskRecord>('tasks/cancel', { taskId });

  async callTool<T = Record<string, unknown>>(
    name: string,
    args: Record<string, unknown> = {},
    opts: { toolset?: McpToolset; verify?: boolean; publicKeyPem?: string } = {},
  ): Promise<McpToolResult<T>> {
    const { result, sync, rateLimit } = await this.postModern<Record<string, unknown>>(
      'tools/call',
      { name, arguments: args },
      { toolset: opts.toolset, toolName: name },
    );
    const out: McpToolResult<T> = {
      content: Array.isArray(result.content) ? (result.content as { type: 'text'; text: string }[]) : [],
      structuredContent: result.structuredContent as McpToolResult<T>['structuredContent'],
      isError: result.isError === true,
      sync,
      rateLimit,
      raw: result,
    };
    if (opts.verify && !out.isError && out.structuredContent?.receipt) {
      let pem = opts.publicKeyPem;
      if (!pem) {
        if (!this.cachedReceiptKey || this.cachedReceiptKey.keyId !== out.structuredContent.receipt.keyId) {
          const { data } = await this.transport.requestJson<ReceiptKeyDocument>(
            '/.well-known/fogless-receipt-key.json',
          );
          this.cachedReceiptKey = data;
        }
        pem = this.cachedReceiptKey.publicKeyPem;
      }
      out.receiptVerified = await verifyToolResultReceipt(out, pem);
    }
    return out;
  }

  walletQuestion = (address: string, question: string, kind?: string) =>
    this.callTool('wallet_question', { address, question, ...(kind ? { kind } : {}) });
  inspectAddress = (address: string) => this.callTool('inspect_address', { address });
  priceCheck = (mint: string, sizeUsd?: number) =>
    this.callTool('price_check', { mint, ...(sizeUsd !== undefined ? { sizeUsd } : {}) });
  moneyTrail = (address: string) => this.callTool('money_trail', { address });
  launchCheck = (mint: string) => this.callTool('launch_check', { mint });
  holderCheck = (mint: string) => this.callTool('holder_check', { mint });
  linkCheck = (wallets: string[]) => this.callTool('link_check', { wallets });
  riskBrief = (address: string) => this.callTool('risk_brief', { address });
  rpcStatus = () => this.callTool('rpc_status', {});
  discoverTools = (query: string) => this.callTool('discover_tools', { query });
}
