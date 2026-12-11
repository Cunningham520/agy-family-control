/**
 * Zero-dependency, Zero-Zod MCP Apps Browser Bridge (`2026-01-26` JSON-RPC 2.0 over `window.postMessage`).
 *
 * Implements the exact wire protocol of `@modelcontextprotocol/ext-apps` (`ui/initialize`,
 * `ui/notifications/initialized`, `ui/notifications/size-changed`, `tools/call`,
 * `ui/update-model-context`, `ui/message`, `ui/open-link`, `ping`, and incoming `ui/notifications/*`)
 * without bundling ~330 KiB of `zod` / `zod-to-json-schema` / 40 locale tables into `app.html`.
 */

export const MCP_APPS_PROTOCOL_VERSION = "2026-01-26";

export interface McpAppInfo {
  readonly name: string;
  readonly version: string;
}

export interface McpHostCapabilities {
  readonly openLinks?: Record<string, unknown>;
  readonly downloadFile?: Record<string, unknown>;
  readonly serverTools?: { readonly listChanged?: boolean };
  readonly serverResources?: { readonly listChanged?: boolean };
  readonly updateModelContext?: Record<string, unknown>;
  readonly message?: Record<string, unknown>;
  readonly logging?: Record<string, unknown>;
}

export interface McpHostContext {
  readonly theme?: "light" | "dark";
  readonly displayMode?: "inline" | "fullscreen" | "pip";
  readonly locale?: string;
  readonly styles?: {
    readonly variables?: Record<string, string | undefined>;
    readonly css?: { readonly fonts?: string };
  };
}

export interface McpToolResultPayload {
  readonly content?: Array<Record<string, unknown>>;
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
}

export interface McpToolInputParams {
  readonly arguments?: Record<string, unknown>;
}

export interface McpToolCancelledParams {
  readonly reason?: string;
}

export function applyDocumentTheme(theme: "light" | "dark"): void {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.style.colorScheme = theme;
}

export function applyHostStyleVariables(
  variables: Record<string, string | undefined>,
  target: HTMLElement = document.documentElement,
): void {
  for (const [key, val] of Object.entries(variables)) {
    if (val !== undefined) {
      target.style.setProperty(key, val);
    }
  }
}

interface PendingRpcCall {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

export class App {
  private readonly appInfo: McpAppInfo;
  private readonly capabilities: Record<string, unknown>;
  private readonly autoResize: boolean;
  private hostCapabilities: McpHostCapabilities | undefined;
  private hostContext: McpHostContext | undefined;
  private nextRequestId = 1;
  private readonly pending = new Map<number, PendingRpcCall>();
  private connected = false;
  private resizeCleanup: (() => void) | null = null;
  private messageHandler: ((ev: MessageEvent) => void) | null = null;

  public ontoolinput: ((params: McpToolInputParams) => void) | undefined;
  public ontoolresult: ((result: McpToolResultPayload) => void) | undefined;
  public ontoolcancelled: ((params: McpToolCancelledParams) => void) | undefined;
  public onhostcontextchanged: ((ctx: McpHostContext) => void) | undefined;

  constructor(
    appInfo: McpAppInfo,
    capabilities: Record<string, unknown> = {},
    options: { autoResize?: boolean } = { autoResize: true },
  ) {
    this.appInfo = appInfo;
    this.capabilities = capabilities;
    this.autoResize = options.autoResize !== false;
  }

  public getHostCapabilities(): McpHostCapabilities | undefined {
    return this.hostCapabilities;
  }

  public getHostContext(): McpHostContext | undefined {
    return this.hostContext;
  }

  private postToParent(payload: Record<string, unknown>): void {
    window.parent.postMessage(payload, "*");
  }

  public request<T = Record<string, unknown>>(
    req: { method: string; params?: Record<string, unknown> },
    _schema?: unknown,
    opts?: { timeoutMs?: number },
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = this.nextRequestId++;
      const timeoutMs = opts?.timeoutMs ?? 60_000;
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              this.pending.delete(id);
              reject(new Error(`MCP request timed out: ${req.method}`));
            }, timeoutMs)
          : null;
      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        timer,
      });
      this.postToParent({
        jsonrpc: "2.0",
        id,
        method: req.method,
        ...(req.params !== undefined ? { params: req.params } : {}),
      });
    });
  }

  private notify(method: string, params?: Record<string, unknown>): void {
    this.postToParent({
      jsonrpc: "2.0",
      method,
      ...(params !== undefined ? { params } : {}),
    });
  }

  private setupSizeChangedNotifications(): () => void {
    let scheduled = false;
    let lastWidth = 0;
    let lastHeight = 0;
    const measure = (): void => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        const docEl = document.documentElement;
        const prevHeight = docEl.style.height;
        docEl.style.height = "max-content";
        const h = Math.ceil(docEl.getBoundingClientRect().height);
        docEl.style.height = prevHeight;
        const w = Math.ceil(window.innerWidth);
        if (w !== lastWidth || h !== lastHeight) {
          lastWidth = w;
          lastHeight = h;
          this.notify("ui/notifications/size-changed", { width: w, height: h });
        }
      });
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      return () => {};
    }
    const observer = new ResizeObserver(measure);
    observer.observe(document.documentElement);
    if (document.body) {
      observer.observe(document.body);
    }
    return () => observer.disconnect();
  }

  public async connect(): Promise<void> {
    if (this.connected) {
      return;
    }
    this.messageHandler = (ev: MessageEvent) => {
      if (window.parent && ev.source && ev.source !== window.parent) {
        return;
      }
      const data = ev.data as Record<string, unknown> | null;
      if (!data || typeof data !== "object" || data.jsonrpc !== "2.0") {
        return;
      }

      // Response to one of our outgoing requests
      if (
        typeof data.id === "number" &&
        typeof data.method !== "string" &&
        this.pending.has(data.id)
      ) {
        const entry = this.pending.get(data.id)!;
        this.pending.delete(data.id);
        if (entry.timer !== null) clearTimeout(entry.timer);
        if (data.error && typeof data.error === "object") {
          const errObj = data.error as { message?: unknown };
          entry.reject(
            new Error(
              typeof errObj.message === "string"
                ? errObj.message
                : "MCP JSON-RPC error",
            ),
          );
        } else {
          entry.resolve(data.result);
        }
        return;
      }

      // Incoming host requests (`ping`, `ui/resource-teardown`)
      if (typeof data.method === "string" && data.id !== undefined) {
        if (data.method === "ping" || data.method === "ui/resource-teardown") {
          this.postToParent({ jsonrpc: "2.0", id: data.id, result: {} });
        } else {
          this.postToParent({
            jsonrpc: "2.0",
            id: data.id,
            error: { code: -32601, message: `Method not found: ${data.method}` },
          });
        }
        return;
      }

      // Incoming host notifications
      if (typeof data.method === "string") {
        const params =
          data.params && typeof data.params === "object"
            ? (data.params as Record<string, unknown>)
            : {};
        switch (data.method) {
          case "ui/notifications/tool-input":
            this.ontoolinput?.(params as McpToolInputParams);
            break;
          case "ui/notifications/tool-result":
            this.ontoolresult?.(params as McpToolResultPayload);
            break;
          case "ui/notifications/tool-cancelled":
            this.ontoolcancelled?.(params as McpToolCancelledParams);
            break;
          case "ui/notifications/host-context-changed": {
            const nextCtx = params as McpHostContext;
            this.hostContext = { ...(this.hostContext ?? {}), ...nextCtx };
            this.onhostcontextchanged?.(nextCtx);
            break;
          }
          default:
            break;
        }
      }
    };

    window.addEventListener("message", this.messageHandler);
    this.connected = true;

    try {
      const initResult = await this.request<{
        hostCapabilities?: McpHostCapabilities;
        hostContext?: McpHostContext;
      }>({
        method: "ui/initialize",
        params: {
          appInfo: this.appInfo,
          appCapabilities: this.capabilities,
          protocolVersion: MCP_APPS_PROTOCOL_VERSION,
        },
      });
      this.hostCapabilities = initResult?.hostCapabilities;
      this.hostContext = initResult?.hostContext;
      this.notify("ui/notifications/initialized", {});
      if (this.autoResize) {
        this.resizeCleanup = this.setupSizeChangedNotifications();
      }
    } catch (err) {
      this.close();
      throw err;
    }
  }

  public callServerTool(params: {
    name: string;
    arguments?: Record<string, unknown>;
  }): Promise<McpToolResultPayload> {
    return this.request<McpToolResultPayload>({
      method: "tools/call",
      params,
    });
  }

  public updateModelContext(params: {
    content?: Array<Record<string, unknown>>;
    structuredContent?: Record<string, unknown>;
  }): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>({
      method: "ui/update-model-context",
      params,
    });
  }

  public sendMessage(params: {
    role: "user";
    content: Array<Record<string, unknown>>;
    _meta?: Record<string, unknown>;
  }): Promise<{ isError?: boolean }> {
    return this.request<{ isError?: boolean }>({
      method: "ui/message",
      params,
    });
  }

  public openLink(params: { url: string }): Promise<{ isError?: boolean }> {
    return this.request<{ isError?: boolean }>({
      method: "ui/open-link",
      params,
    });
  }

  public close(): void {
    this.connected = false;
    if (this.resizeCleanup) {
      this.resizeCleanup();
      this.resizeCleanup = null;
    }
    if (this.messageHandler) {
      window.removeEventListener("message", this.messageHandler);
      this.messageHandler = null;
    }
    for (const [id, entry] of this.pending.entries()) {
      if (entry.timer !== null) clearTimeout(entry.timer);
      entry.reject(new Error("MCP App bridge closed"));
      this.pending.delete(id);
    }
  }
}
