import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fetchJson, type FetchJsonOptions } from "../dc-http/dc-fetch.ts";

export const DEFAULT_CLIPROXY_URL = "http://127.0.0.1:8317";
export const DEFAULT_MGMT_KEY_FILE = path.join(os.homedir(), ".config/cliproxy/mgmt-key");
export const DEFAULT_MODELS_MAX_SIZE_BYTES = 20 * 1024 * 1024;

export interface CliProxyModelDefinition {
  id: string;
  display_name?: string;
  context_length?: number;
  max_completion_tokens?: number;
  thinking?: {
    min?: number;
    max?: number;
    zero_allowed?: boolean;
    dynamic_allowed?: boolean;
    disable_type?: string;
    levels?: string[];
  };
}

export interface CliProxyReasoningLevel {
  effort?: string;
  description?: string;
  [key: string]: unknown;
}

export interface CliProxyModelItem {
  id: string;
  slug?: string;
  display_name?: string;
  object?: string;
  created?: number;
  owned_by?: string;
  supported_reasoning_levels?: (CliProxyReasoningLevel | string)[];
  default_reasoning_level?: string;
  context_window?: number;
  max_tokens?: number;
  [key: string]: unknown;
}

export interface CliProxyModelsResponse {
  object?: string;
  data?: CliProxyModelItem[];
}

export interface AuthFileSummary {
  name?: string;
  email?: string;
  [key: string]: unknown;
}

export interface AuthFilesResponse {
  files?: AuthFileSummary[];
}

export interface CliProxyClientOptions {
  baseUrl?: string;
  managementKey?: string;
  mgmtKeyFile?: string;
  timeoutMs?: number;
}

export class CliProxyClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private explicitKey?: string;
  private readonly mgmtKeyFile: string;

  constructor(options: CliProxyClientOptions = {}) {
    const rawUrl = options.baseUrl ?? process.env.CLIPROXY_BASE_URL ?? DEFAULT_CLIPROXY_URL;
    this.baseUrl = rawUrl.replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.explicitKey = options.managementKey;
    this.mgmtKeyFile = options.mgmtKeyFile ?? DEFAULT_MGMT_KEY_FILE;
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  getManagementKey(): string | null {
    if (this.explicitKey) {
      return this.explicitKey;
    }
    // Check environment variable first
    const envKey = process.env.CLIPROXY_MGMT_KEY?.trim();
    if (envKey) {
      return envKey;
    }
    // Optional fallback to local config file
    try {
      if (fs.existsSync(this.mgmtKeyFile)) {
        const fileContent = fs.readFileSync(this.mgmtKeyFile, "utf8").trim();
        if (fileContent) {
          return fileContent;
        }
      }
    } catch {
      // Safe fallback if file cannot be read
    }
    return null;
  }

  hasManagementKey(): boolean {
    return this.getManagementKey() !== null;
  }

  private authHeaders(): Record<string, string> {
    const key = this.getManagementKey();
    if (!key) {
      return {};
    }
    return {
      Authorization: `Bearer ${key}`,
    };
  }

  async getManagement<T>(endpointPath: string, options: FetchJsonOptions = {}): Promise<T> {
    const cleanPath = endpointPath.startsWith("/") ? endpointPath : `/${endpointPath}`;
    const url = `${this.baseUrl}/v0/management${cleanPath}`;
    return fetchJson<T>(url, {
      ...options,
      headers: {
        ...this.authHeaders(),
        ...options.headers,
      },
      timeoutMs: options.timeoutMs ?? this.timeoutMs,
    });
  }

  async postManagementApiCall<T>(
    body: Record<string, unknown>,
    options: FetchJsonOptions = {},
  ): Promise<T> {
    return fetchJson<T>(`${this.baseUrl}/v0/management/api-call`, {
      ...options,
      method: "POST",
      body,
      headers: {
        ...this.authHeaders(),
        ...options.headers,
      },
      timeoutMs: options.timeoutMs ?? this.timeoutMs,
    });
  }

  /** Retrieve auth files list from CLIProxy management API. */
  async getAuthFiles(): Promise<AuthFilesResponse> {
    return this.getManagement<AuthFilesResponse>("/auth-files");
  }

  /** Download auth file metadata (to extract account email / prefix mapping). */
  async downloadAuthFile<T = unknown>(fileName: string): Promise<T> {
    const query = encodeURIComponent(fileName);
    return this.getManagement<T>(`/auth-files/download?name=${query}`);
  }

  /** Fetch authoritative model definitions for a channel (e.g. "claude") from CLIProxy management API. */
  async getModelDefinitions(channel = "claude"): Promise<CliProxyModelDefinition[]> {
    try {
      const encoded = encodeURIComponent(channel);
      const res = await this.getManagement<{ models?: CliProxyModelDefinition[] }>(
        `/model-definitions/${encoded}`,
      );
      return Array.isArray(res?.models) ? res.models : [];
    } catch {
      return [];
    }
  }

  /** Fetch raw model catalog from CLIProxy OpenAI-compatible endpoint. Uses client_version=1 for rich reasoning/effort metadata. */
  async getModels(apiKey = "DC20DEV26CAPI#"): Promise<CliProxyModelItem[]> {
    try {
      const res = await fetchJson<any>(`${this.baseUrl}/v1/models?client_version=1`, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        timeoutMs: this.timeoutMs,
        maxSizeBytes: DEFAULT_MODELS_MAX_SIZE_BYTES,
      });
      if (Array.isArray(res?.models) && res.models.length > 0) {
        return res.models.map((m: any) => ({
          ...m,
          id: m.slug || m.id,
        }));
      }
      if (Array.isArray(res?.data) && res.data.length > 0) {
        return res.data;
      }
    } catch {
      // Fallback below
    }

    try {
      const res = await fetchJson<CliProxyModelsResponse>(`${this.baseUrl}/v1/models`, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        timeoutMs: this.timeoutMs,
        maxSizeBytes: DEFAULT_MODELS_MAX_SIZE_BYTES,
      });
      return Array.isArray(res.data) ? res.data : [];
    } catch {
      return [];
    }
  }

  /** Build account prefix-to-email dictionary across all auth files. */
  async fetchPrefixEmails(): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (!this.hasManagementKey()) {
      return out;
    }

    try {
      const data = await this.getAuthFiles();
      const files = data.files ?? [];

      await Promise.all(
        files.map(async (f) => {
          if (!f.name) return;
          try {
            const body = await this.downloadAuthFile<{ prefix?: string }>(f.name);
            if (body.prefix && f.email) {
              out.set(body.prefix.toLowerCase(), f.email);
            }
          } catch {
            // One failed file does not abort other accounts
          }
        }),
      );
    } catch {
      // Management unavailable returns empty map
    }

    return out;
  }
}

export const cliProxyClient = new CliProxyClient();
