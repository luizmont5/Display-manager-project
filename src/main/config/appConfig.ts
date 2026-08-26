import fs from 'node:fs';
import path from 'node:path';

export interface AppConfig {
  tideApiBaseUrl: string;
  tideApiKey?: string;
  requestTimeoutMs: number;
  defaultHarborState: string;
  defaultHarborQuery: string;
}

export function loadLocalEnv(cwd = process.cwd()): void {
  const envPath = path.join(cwd, '.env');
  if (!fs.existsSync(envPath)) {
    return;
  }

  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const separator = trimmed.indexOf('=');
    if (separator === -1) {
      continue;
    }

    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export function getAppConfig(): AppConfig {
  const apiKey = process.env.TIDE_API_KEY?.trim();

  return {
    tideApiBaseUrl: process.env.TIDE_API_BASE_URL?.trim() || 'https://tabuamare.api.br/api/v2',
    tideApiKey: apiKey ? apiKey : undefined,
    requestTimeoutMs: 10_000,
    defaultHarborState: 'pb',
    defaultHarborQuery: 'CABEDELO',
  };
}
