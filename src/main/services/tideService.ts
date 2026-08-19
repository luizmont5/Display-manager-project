import fs from 'node:fs/promises';
import path from 'node:path';
import {
  TideError,
  type TideDay,
  type TideEvent,
  type TideLoadResult,
  type TideLocation,
  type TidePeriod,
  type TideProvider,
} from '../../shared/types/tide';

interface TabuaMareErrorBody {
  code?: number;
  message?: string;
  msg?: string;
}

interface TabuaMareEnvelope<T> {
  data?: T;
  total?: number;
  error?: TabuaMareErrorBody;
}

interface HarborNameRecord {
  id: string | number;
  year?: number;
  harbor_name?: string;
  state?: string;
}

interface TideHourRecord {
  hour?: string;
  level?: number;
}

interface TideDayRecord {
  weekday_name?: string;
  day?: number;
  hours?: TideHourRecord[];
}

interface TideMonthRecord {
  month_name?: string;
  month?: number;
  days?: TideDayRecord[];
}

interface TabuaMareRecord {
  id?: string | number;
  year?: number;
  harbor_name?: string;
  state?: string;
  mean_level?: number;
  months?: TideMonthRecord[];
}

interface HarborDetailRecord {
  harbor_name?: string;
  timezone?: string;
  geo_location?: Array<{ lat?: string; lng?: string }>;
}

export interface TabuaMareApiProviderOptions {
  baseUrl: string;
  apiKey?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export interface TideServiceOptions {
  cacheDir: string;
  state: string;
  harborQuery: string;
}

interface TideCacheFile {
  source: 'tabuamare';
  harborId: string;
  startDate: string;
  endDate: string;
  fetchedAt: string;
  data: TidePeriod;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_WITH_SECONDS = /^(\d{2}):(\d{2})(?::\d{2})?$/;
const HTTP_ERROR_BY_STATUS: Record<number, TideError['code']> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  410: 'API_GONE',
  429: 'RATE_LIMIT',
  500: 'SERVER_ERROR',
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function parseIsoDate(value: string): Date {
  if (!ISO_DATE.test(value)) {
    throw new TideError({
      code: 'INVALID_DATA',
      message: `Invalid ISO date: ${value}`,
      userMessage: 'Informe um período com datas válidas.',
    });
  }

  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function formatIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function weekdayName(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', { weekday: 'long' }).format(date);
}

export function enumerateDates(startDate: string, endDate: string): Date[] {
  const start = parseIsoDate(startDate);
  const end = parseIsoDate(endDate);

  if (start.getTime() > end.getTime()) {
    throw new TideError({
      code: 'INVALID_DATA',
      message: 'startDate is after endDate',
      userMessage: 'A data inicial deve ser anterior ou igual à data final.',
    });
  }

  const dates: Date[] = [];
  const cursor = new Date(start);
  while (cursor.getTime() <= end.getTime()) {
    dates.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  return dates;
}

function normalizeTime(value: string): string | null {
  const match = TIME_WITH_SECONDS.exec(value.trim());
  if (!match) {
    return null;
  }

  return `${match[1]}:${match[2]}`;
}

function classifyEvent(height: number, meanLevel: number | undefined): TideEvent['type'] {
  if (meanLevel === undefined || !Number.isFinite(meanLevel)) {
    return undefined;
  }

  return height >= meanLevel ? 'high' : 'low';
}

function harborIdFrom(value: string | number | undefined): string {
  return value === undefined ? '' : String(value);
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

function readErrorMessage(body: TabuaMareEnvelope<unknown> | undefined, fallback: string): string {
  return body?.error?.message || body?.error?.msg || fallback;
}

function errorFromStatus(
  status: number,
  body: TabuaMareEnvelope<unknown> | undefined,
  retryAfterSeconds?: number,
): TideError {
  const code = HTTP_ERROR_BY_STATUS[status] ?? 'SERVER_ERROR';
  const apiMessage = readErrorMessage(body, `HTTP ${status}`);
  const userMessages: Record<TideError['code'], string> = {
    BAD_REQUEST: 'A consulta de maré foi recusada pela API.',
    UNAUTHORIZED: 'A API recusou a autenticação. Verifique a chave configurada.',
    FORBIDDEN: 'A API recusou o acesso a este recurso.',
    NOT_FOUND: 'Os dados de maré não foram encontrados para o período informado.',
    API_GONE: 'A versão da API não está mais disponível.',
    RATE_LIMIT: retryAfterSeconds
      ? `Limite da API atingido. Tente novamente em aproximadamente ${retryAfterSeconds} segundos.`
      : 'Limite da API atingido. Tente novamente em instantes.',
    SERVER_ERROR: 'A API de marés está indisponível no momento.',
    NETWORK_ERROR: 'Não foi possível conectar à API de marés.',
    TIMEOUT: 'A consulta à API de marés excedeu o tempo limite.',
    INVALID_DATA: 'A API devolveu dados de maré em um formato inesperado.',
    INCOMPLETE_TIDE_DATA: 'Os dados de maré estão incompletos para o período solicitado.',
    HARBOR_NOT_FOUND: 'Não foi possível localizar o Porto de Cabedelo na API.',
    UNKNOWN: 'Não foi possível obter os dados de maré.',
  };

  return new TideError({
    code,
    message: apiMessage,
    userMessage: userMessages[code],
    retryAfterSeconds,
    details: { status },
  });
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof Error && error.name === 'AbortError') ||
    (typeof DOMException !== 'undefined' &&
      error instanceof DOMException &&
      error.name === 'AbortError')
  );
}

export function normalizeTabuaMareResponse(payload: unknown): TideDay[] {
  const envelope = payload as TabuaMareEnvelope<TabuaMareRecord[]>;
  const record = envelope?.data?.[0];

  if (!record || !Array.isArray(record.months) || record.year === undefined) {
    throw new TideError({
      code: 'INVALID_DATA',
      message: 'Tide payload missing data/months/year',
      userMessage: 'A API devolveu dados de maré em um formato inesperado.',
    });
  }

  const daysByDate = new Map<string, TideDay>();

  for (const month of record.months) {
    if (!month || typeof month.month !== 'number' || !Array.isArray(month.days)) {
      continue;
    }

    for (const day of month.days) {
      if (!day || typeof day.day !== 'number') {
        continue;
      }

      const date = `${record.year}-${pad(month.month)}-${pad(day.day)}`;
      if (daysByDate.has(date)) {
        continue;
      }

      const events: TideEvent[] = [];
      for (const hour of day.hours ?? []) {
        if (!hour?.hour || typeof hour.level !== 'number' || !Number.isFinite(hour.level)) {
          continue;
        }

        const time = normalizeTime(hour.hour);
        if (!time) {
          continue;
        }

        events.push({
          time,
          height: hour.level,
          type: classifyEvent(hour.level, record.mean_level),
        });
      }

      const parsed = parseIsoDate(date);
      daysByDate.set(date, {
        date,
        weekday: weekdayName(parsed),
        events,
      });
    }
  }

  return [...daysByDate.values()].sort((left, right) => left.date.localeCompare(right.date));
}

export class TabuaMareApiProvider implements TideProvider {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: TabuaMareApiProviderOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.fetchFn = options.fetchFn ?? fetch;
    this.sleep = options.sleep ?? delay;
  }

  async resolveHarbor(state: string, nameQuery: string): Promise<TideLocation> {
    const payload = await this.request<HarborNameRecord[]>(
      `/harbor_names/${encodeURIComponent(state)}`,
    );
    const harbors = payload.data ?? [];
    const query = normalizeText(nameQuery);
    const match = harbors.find((harbor) => normalizeText(harbor.harbor_name ?? '').includes(query));

    if (!match?.harbor_name || !match.id) {
      throw new TideError({
        code: 'HARBOR_NOT_FOUND',
        message: `Harbor matching "${nameQuery}" not found in state ${state}`,
        userMessage: 'Não foi possível localizar o Porto de Cabedelo na API.',
        details: { state, nameQuery },
      });
    }

    return {
      harborId: harborIdFrom(match.id),
      harborName: match.harbor_name,
      state: match.state ?? state,
      year: match.year,
      ...(await this.readHarborCoordinates(harborIdFrom(match.id))),
    };
  }

  async getTides(harborId: string, dates: Date[]): Promise<TideDay[]> {
    const groups = groupDatesByMonth(dates);
    const days: TideDay[] = [];

    for (const group of groups) {
      const daysParam = encodeURIComponent(`[${group.days.join(',')}]`);
      const payload = await this.request<TabuaMareRecord[]>(
        `/tabua-mare/${encodeURIComponent(harborId)}/${group.month}/${daysParam}`,
      );
      days.push(...normalizeTabuaMareResponse(payload));
    }

    const unique = new Map<string, TideDay>();
    for (const day of days) {
      if (!unique.has(day.date)) {
        unique.set(day.date, day);
      }
    }

    return [...unique.values()].sort((left, right) => left.date.localeCompare(right.date));
  }

  private async readHarborCoordinates(
    harborId: string,
  ): Promise<Pick<TideLocation, 'latitude' | 'longitude' | 'utcOffsetHours'>> {
    try {
      const payload = await this.request<HarborDetailRecord[]>(
        `/harbors/${encodeURIComponent(`[${harborId}]`)}`,
      );
      const harbor = payload.data?.[0];
      const geo = harbor?.geo_location?.[0];
      const latitude = geo?.lat === undefined ? undefined : Number.parseFloat(geo.lat);
      const longitude = geo?.lng === undefined ? undefined : Number.parseFloat(geo.lng);
      const utcOffsetHours = parseUtcOffset(harbor?.timezone);
      const coordinates: Pick<TideLocation, 'latitude' | 'longitude' | 'utcOffsetHours'> = {};
      if (Number.isFinite(latitude)) {
        coordinates.latitude = latitude;
      }
      if (Number.isFinite(longitude)) {
        coordinates.longitude = longitude;
      }
      if (utcOffsetHours !== undefined) {
        coordinates.utcOffsetHours = utcOffsetHours;
      }
      return coordinates;
    } catch {
      return {};
    }
  }

  private async request<T>(pathname: string, attempt = 1): Promise<TabuaMareEnvelope<T>> {
    const url = `${this.baseUrl}${pathname}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    const startedAt = Date.now();

    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (this.apiKey) {
        headers.Authorization = `Bearer ${this.apiKey}`;
      }

      const response = await this.fetchFn(url, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });

      const elapsedMs = Date.now() - startedAt;
      console.debug('[tide-api]', pathname, response.status, `${elapsedMs}ms`);

      const body = await parseJsonBody(response);
      if (!response.ok) {
        const retryAfterSeconds = parseRetryAfter(response.headers.get('Retry-After'));
        const shouldRetry = attempt === 1 && (response.status === 429 || response.status === 500);
        if (shouldRetry) {
          await this.sleep(retryWaitMs(retryAfterSeconds));
          return this.request<T>(pathname, attempt + 1);
        }

        throw errorFromStatus(response.status, body, retryAfterSeconds);
      }

      if (!body || !Array.isArray(body.data)) {
        throw new TideError({
          code: 'INVALID_DATA',
          message: 'Response JSON did not contain a data array',
          userMessage: 'A API devolveu dados de maré em um formato inesperado.',
        });
      }

      return body as TabuaMareEnvelope<T>;
    } catch (error) {
      if (error instanceof TideError) {
        throw error;
      }

      if (isAbortError(error)) {
        throw new TideError({
          code: 'TIMEOUT',
          message: 'Request aborted by timeout',
          userMessage: 'A consulta à API de marés excedeu o tempo limite.',
        });
      }

      throw new TideError({
        code: 'NETWORK_ERROR',
        message: error instanceof Error ? error.message : 'Network error',
        userMessage: 'Não foi possível conectar à API de marés.',
      });
    } finally {
      clearTimeout(timeout);
    }
  }
}

function groupDatesByMonth(dates: Date[]): Array<{ month: number; days: number[] }> {
  const groups = new Map<string, { month: number; days: number[] }>();

  for (const date of dates) {
    const key = `${date.getFullYear()}-${date.getMonth() + 1}`;
    const current = groups.get(key) ?? { month: date.getMonth() + 1, days: [] };
    current.days.push(date.getDate());
    groups.set(key, current);
  }

  return [...groups.values()];
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }

  const seconds = Number.parseInt(value, 10);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

function retryWaitMs(retryAfterSeconds: number | undefined): number {
  const waitSeconds = retryAfterSeconds ?? 1;
  return Math.min(waitSeconds * 1000, 5_000);
}

async function parseJsonBody(response: Response): Promise<TabuaMareEnvelope<unknown> | undefined> {
  try {
    return (await response.json()) as TabuaMareEnvelope<unknown>;
  } catch {
    return undefined;
  }
}

export class TideService {
  private location?: TideLocation;

  constructor(
    private readonly provider: TideProvider,
    private readonly options: TideServiceOptions,
  ) {}

  async getLocation(): Promise<TideLocation> {
    if (!this.location) {
      this.location = await this.provider.resolveHarbor(
        this.options.state,
        this.options.harborQuery,
      );
    }

    return this.location;
  }

  async getPeriod(startDate: string, endDate: string): Promise<TideLoadResult> {
    const cached = await this.readCache(startDate, endDate);
    if (cached) {
      return {
        period: cached.data,
        source: 'cache',
        fetchedAt: cached.fetchedAt,
      };
    }

    return this.fetchAndStore(startDate, endDate);
  }

  async refreshPeriod(startDate: string, endDate: string): Promise<TideLoadResult> {
    try {
      return await this.fetchAndStore(startDate, endDate);
    } catch (error) {
      const cached = await this.readCache(startDate, endDate);
      if (!cached) {
        throw error;
      }

      const warning =
        error instanceof TideError
          ? `Não foi possível atualizar os dados. Exibindo dados armazenados de ${formatFetchedAt(cached.fetchedAt)}.`
          : 'Não foi possível atualizar os dados. Exibindo dados armazenados.';

      return {
        period: cached.data,
        source: 'cache',
        fetchedAt: cached.fetchedAt,
        warning,
      };
    }
  }

  private async fetchAndStore(startDate: string, endDate: string): Promise<TideLoadResult> {
    const location = await this.getLocation();
    const requestedDates = enumerateDates(startDate, endDate);
    const days = await this.provider.getTides(location.harborId, requestedDates);
    const period = this.buildPeriod(location, startDate, endDate, requestedDates, days);
    const fetchedAt = new Date().toISOString();

    await this.writeCache({
      source: 'tabuamare',
      harborId: location.harborId,
      startDate,
      endDate,
      fetchedAt,
      data: period,
    });

    return {
      period,
      source: 'api',
      fetchedAt,
    };
  }

  private buildPeriod(
    location: TideLocation,
    startDate: string,
    endDate: string,
    requestedDates: Date[],
    days: TideDay[],
  ): TidePeriod {
    const byDate = new Map(days.map((day) => [day.date, day]));
    const orderedDays: TideDay[] = [];
    const missing: string[] = [];
    const incomplete: string[] = [];

    for (const date of requestedDates) {
      const iso = formatIsoDate(date);
      const day = byDate.get(iso);
      if (!day) {
        missing.push(iso);
        continue;
      }

      if (day.events.length === 0) {
        incomplete.push(iso);
      }

      orderedDays.push(day);
    }

    if (missing.length > 0 || incomplete.length > 0) {
      throw new TideError({
        code: 'INCOMPLETE_TIDE_DATA',
        message: 'Incomplete tide data for requested period',
        userMessage: formatIncompleteMessage(missing, incomplete),
        details: {
          expected: requestedDates.length,
          received: orderedDays.length,
          missing,
          incomplete,
        },
      });
    }

    return {
      location: location.harborName,
      harborId: location.harborId,
      startDate,
      endDate,
      days: orderedDays,
      latitude: location.latitude,
      longitude: location.longitude,
      utcOffsetHours: location.utcOffsetHours,
    };
  }

  private cacheFile(startDate: string, endDate: string): string {
    return path.join(this.options.cacheDir, `${startDate}_${endDate}.json`);
  }

  private async readCache(startDate: string, endDate: string): Promise<TideCacheFile | undefined> {
    try {
      const raw = await fs.readFile(this.cacheFile(startDate, endDate), 'utf8');
      const parsed = JSON.parse(raw) as TideCacheFile;
      if (!parsed?.data?.days || !parsed.harborId) {
        return undefined;
      }

      return parsed;
    } catch {
      return undefined;
    }
  }

  private async writeCache(payload: TideCacheFile): Promise<void> {
    await fs.mkdir(this.options.cacheDir, { recursive: true });
    await fs.writeFile(
      this.cacheFile(payload.startDate, payload.endDate),
      JSON.stringify(payload, null, 2),
      'utf8',
    );
  }
}

function formatIncompleteMessage(missing: string[], incomplete: string[]): string {
  const lines = ['Os dados de maré estão incompletos para o período solicitado.'];

  for (const date of missing) {
    lines.push(`${formatDisplayDate(date)}: dados de maré ausentes.`);
  }

  for (const date of incomplete) {
    lines.push(`${formatDisplayDate(date)}: nenhum evento de maré válido.`);
  }

  return lines.join('\n');
}

function formatDisplayDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

function formatFetchedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

function parseUtcOffset(value: string | undefined): number | undefined {
  if (!value) {
    return undefined;
  }

  const match = /([+-]?\d+(?:\.\d+)?)/.exec(value);
  if (!match) {
    return undefined;
  }

  const offset = Number.parseFloat(match[1]);
  return Number.isFinite(offset) ? offset : undefined;
}
