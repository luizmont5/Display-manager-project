export interface TideEvent {
  time: string;
  height: number;
  type?: 'high' | 'low';
}

export interface TideDay {
  date: string;
  weekday: string;
  events: TideEvent[];
}

export interface TidePeriod {
  location: string;
  harborId: string;
  startDate: string;
  endDate: string;
  days: TideDay[];
  latitude?: number;
  longitude?: number;
  utcOffsetHours?: number;
}

export interface TideLocation {
  harborId: string;
  harborName: string;
  state: string;
  year?: number;
  latitude?: number;
  longitude?: number;
  utcOffsetHours?: number;
}

export interface TideProvider {
  getTides(harborId: string, dates: Date[]): Promise<TideDay[]>;
  resolveHarbor(state: string, nameQuery: string): Promise<TideLocation>;
}

export interface TideLoadResult {
  period: TidePeriod;
  source: 'api' | 'cache';
  fetchedAt: string;
  warning?: string;
}

export type TideErrorCode =
  | 'BAD_REQUEST'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'API_GONE'
  | 'RATE_LIMIT'
  | 'SERVER_ERROR'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'INVALID_DATA'
  | 'INCOMPLETE_TIDE_DATA'
  | 'HARBOR_NOT_FOUND'
  | 'UNKNOWN';

export interface TideIpcError {
  code: TideErrorCode;
  message: string;
  retryAfterSeconds?: number;
  details?: Record<string, unknown>;
}

export type TideIpcResult<T> = { ok: true; data: T } | { ok: false; error: TideIpcError };

export class TideError extends Error {
  readonly code: TideErrorCode;
  readonly userMessage: string;
  readonly retryAfterSeconds?: number;
  readonly details?: Record<string, unknown>;

  constructor(options: {
    code: TideErrorCode;
    message: string;
    userMessage: string;
    retryAfterSeconds?: number;
    details?: Record<string, unknown>;
  }) {
    super(options.message);
    this.name = 'TideError';
    this.code = options.code;
    this.userMessage = options.userMessage;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.details = options.details;
  }
}

export function isTideError(error: unknown): error is TideError {
  return error instanceof TideError;
}

export interface SunMoonInfo {
  sunrise: string;
  sunset: string;
  moonPhase: string;
}

const MOON_PHASES = [
  'Lua nova',
  'Crescente',
  'Quarto crescente',
  'Gibosa crescente',
  'Lua cheia',
  'Gibosa minguante',
  'Quarto minguante',
  'Minguante',
] as const;

export function computeSunAndMoon(
  isoDate: string,
  latitude: number,
  longitude: number,
  utcOffsetHours = -3,
): SunMoonInfo {
  return {
    sunrise: formatHour(sunEvent(isoDate, latitude, longitude, utcOffsetHours, true)),
    sunset: formatHour(sunEvent(isoDate, latitude, longitude, utcOffsetHours, false)),
    moonPhase: moonPhaseName(isoDate),
  };
}

function sunEvent(
  isoDate: string,
  latitude: number,
  longitude: number,
  utcOffsetHours: number,
  isSunrise: boolean,
): number | null {
  const [year, month, day] = isoDate.split('-').map(Number);
  const dayOfYear = dayOfYearUtc(year, month, day);
  const zenith = 90.833;
  const lngHour = longitude / 15;
  const approximate = isSunrise
    ? dayOfYear + (6 - lngHour) / 24
    : dayOfYear + (18 - lngHour) / 24;
  const meanAnomaly = 0.9856 * approximate - 3.289;
  const sunLongitude = normalize360(
    meanAnomaly + 1.916 * sinDeg(meanAnomaly) + 0.02 * sinDeg(2 * meanAnomaly) + 282.634,
  );
  let rightAscension = normalize360(atanDeg(0.91764 * tanDeg(sunLongitude)));
  const longitudeQuadrant = Math.floor(sunLongitude / 90) * 90;
  const ascensionQuadrant = Math.floor(rightAscension / 90) * 90;
  rightAscension = (rightAscension + (longitudeQuadrant - ascensionQuadrant)) / 15;
  const sinDeclination = 0.39782 * sinDeg(sunLongitude);
  const cosDeclination = Math.cos(Math.asin(sinDeclination));
  const cosHourAngle =
    (cosDeg(zenith) - sinDeclination * sinDeg(latitude)) / (cosDeclination * cosDeg(latitude));
  if (cosHourAngle > 1 || cosHourAngle < -1) {
    return null;
  }

  const hourAngle = (isSunrise ? 360 - acosDeg(cosHourAngle) : acosDeg(cosHourAngle)) / 15;
  const localMeanTime = hourAngle + rightAscension - 0.06571 * approximate - 6.622;
  return normalize24(localMeanTime - lngHour + utcOffsetHours);
}

function moonPhaseName(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const synodic = 29.53058867;
  const age = ((julianDay(year, month, day) - 2451550.26) / synodic) % 1;
  const normalized = age < 0 ? age + 1 : age;
  return MOON_PHASES[Math.floor(normalized * 8) % 8];
}

function dayOfYearUtc(year: number, month: number, day: number): number {
  return (
    Math.floor((275 * month) / 9) -
    Math.floor((month + 9) / 12) * (1 + (isLeapYear(year) ? 1 : 0)) +
    day -
    30
  );
}

function julianDay(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day, 12) / 86_400_000 + 2_440_587.5;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function formatHour(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }

  const hours = Math.floor(value) % 24;
  const minutes = Math.round((value - Math.floor(value)) * 60);
  if (minutes === 60) {
    return `${String((hours + 1) % 24).padStart(2, '0')}:00`;
  }

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function sinDeg(value: number): number {
  return Math.sin((value * Math.PI) / 180);
}

function cosDeg(value: number): number {
  return Math.cos((value * Math.PI) / 180);
}

function tanDeg(value: number): number {
  return Math.tan((value * Math.PI) / 180);
}

function acosDeg(value: number): number {
  return (Math.acos(value) * 180) / Math.PI;
}

function atanDeg(value: number): number {
  return (Math.atan(value) * 180) / Math.PI;
}

function normalize360(value: number): number {
  const next = value % 360;
  return next < 0 ? next + 360 : next;
}

function normalize24(value: number): number {
  const next = value % 24;
  return next < 0 ? next + 24 : next;
}
