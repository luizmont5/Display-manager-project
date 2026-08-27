import { computeSunAndMoon, type TideDay, type TideLoadResult, type TideLocation, type TidePeriod } from './tide';

export const TEMPLATE_CANVAS_WIDTH = 1536;
export const TEMPLATE_CANVAS_HEIGHT = 864;
export const DEFAULT_TEMPLATE_ID = 'tide-table';
export const CANVAS_ASPECT_RATIO = 16 / 9;
export const MIN_CANVAS_WIDTH = 640;
export const MAX_CANVAS_WIDTH = 3840;
export const DAYS_PER_CANVAS = 4;
export const MAX_DAY_BOXES = 31;
export const DAY_BOX_WIDTH = Math.round((280 * TEMPLATE_CANVAS_WIDTH) / 1400);
export const DAY_BOX_HEIGHT = Math.round((237 * TEMPLATE_CANVAS_HEIGHT) / 800);
export const FONT_DISPLAY = 'Cormorant Garamond';
export const FONT_UI = 'Outfit';
export const EDITOR_FONT_FAMILIES = [
  FONT_DISPLAY,
  FONT_UI,
  'Georgia',
  'Segoe UI',
  'Arial',
  'Times New Roman',
  'Verdana',
  'Trebuchet MS',
] as const;
const BINDING_SOURCE = '\\{\\{\\s*([a-z0-9_]+)\\s*\\}\\}';

export type TemplateObjectType = 'text' | 'image' | 'rect' | 'day-box' | 'path';

interface TemplateObjectBase {
  id: string;
  type: TemplateObjectType;
  left: number;
  top: number;
  scaleX: number;
  scaleY: number;
  angle: number;
}

export const BRAND_CREAM = '#FAF6F0';
export const BRAND_WHITE = '#FFFFFF';
export const BRAND_ORANGE = '#D0672D';
export const BRAND_TEAL = '#5FA2A9';
export const BRAND_INK = '#1B2321';
export const BRAND_MUTED = '#6A7572';

export const TEMPLATE_COLOR_PALETTE = [
  BRAND_CREAM,
  BRAND_WHITE,
  BRAND_ORANGE,
  BRAND_TEAL,
  BRAND_INK,
  BRAND_MUTED,
] as const;

export interface BindingFieldPreset {
  key: string;
  label: string;
  group: 'periodo' | 'dia' | 'mare';
}

export function listBindingFieldPresets(dayCount = DAYS_PER_CANVAS, eventCount = 4): BindingFieldPreset[] {
  const fields: BindingFieldPreset[] = [
    { key: 'periodo', label: 'Período', group: 'periodo' },
    { key: 'periodo_extenso', label: 'Período (extenso)', group: 'periodo' },
    { key: 'local', label: 'Local', group: 'periodo' },
  ];

  for (let day = 1; day <= dayCount; day += 1) {
    fields.push(
      { key: `dia_${day}_data`, label: `Dia ${day} · data`, group: 'dia' },
      { key: `dia_${day}_semana`, label: `Dia ${day} · semana`, group: 'dia' },
      { key: `dia_${day}_cabecalho`, label: `Dia ${day} · cabeçalho`, group: 'dia' },
    );
    for (let event = 1; event <= eventCount; event += 1) {
      fields.push(
        {
          key: `dia_${day}_mare_${event}_hora`,
          label: `Dia ${day} · maré ${event} · hora`,
          group: 'mare',
        },
        {
          key: `dia_${day}_mare_${event}_altura`,
          label: `Dia ${day} · maré ${event} · altura`,
          group: 'mare',
        },
      );
    }
  }

  return fields;
}

export function collectTemplateColors(template: Template): string[] {
  const colors = new Set<string>(TEMPLATE_COLOR_PALETTE.map((color) => color.toUpperCase()));
  colors.add(normalizeHexColor(template.background));

  for (const object of template.objects) {
    if (object.type === 'text' || object.type === 'rect' || object.type === 'day-box') {
      colors.add(normalizeHexColor(object.fill));
    }
    if (object.type === 'path') {
      if (object.fill) {
        colors.add(normalizeHexColor(object.fill));
      }
      if (object.stroke) {
        colors.add(normalizeHexColor(object.stroke));
      }
    }
  }

  return [...colors].filter((color) => /^#[0-9A-F]{6}$/.test(color));
}

export function normalizeHexColor(value: string): string {
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return trimmed.toUpperCase();
}

export interface TemplateTextObject extends TemplateObjectBase {
  type: 'text';
  text: string;
  fontSize: number;
  fontFamily: string;
  fill: string;
  binding?: string;
  originX?: 'left' | 'center' | 'right';
  fontWeight?: string | number;
  charSpacing?: number;
}

export interface TemplateImageObject extends TemplateObjectBase {
  type: 'image';
  src: string;
  width?: number;
  height?: number;
}

export interface TemplateRectObject extends TemplateObjectBase {
  type: 'rect';
  width: number;
  height: number;
  fill: string;
  rx?: number;
}

export interface TemplatePathObject extends TemplateObjectBase {
  type: 'path';
  path: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
}

export type DayBoxVariant = 'standard' | 'featured' | 'compact';
export type TemplateLayoutId = 'day' | 'tv' | 'week' | 'month';

export const NINIVE_LOGO_SRC =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="32" viewBox="0 0 48 32">
      <g fill="none" stroke="#D0672D" stroke-width="2.2" stroke-linecap="round">
        <path d="M24 30 L24 6"/>
        <path d="M24 30 L16 9"/>
        <path d="M24 30 L32 9"/>
        <path d="M24 30 L9 15"/>
        <path d="M24 30 L39 15"/>
        <path d="M24 30 L4 23"/>
        <path d="M24 30 L44 23"/>
      </g>
      <circle cx="24" cy="6" r="2.4" fill="#D0672D"/>
      <circle cx="16" cy="10" r="1.8" fill="#D0672D"/>
      <circle cx="32" cy="10" r="1.8" fill="#D0672D"/>
    </svg>`,
  );

export const NINIVE_WAVE_SRC =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="16" viewBox="0 0 40 16">
      <g fill="none" stroke="#5FA2A9" stroke-width="2" stroke-linecap="round">
        <path d="M2 4 C8 1 12 7 18 4 C24 1 28 7 34 4 C36 3 38 4 38 4"/>
        <path d="M2 8 C8 5 12 11 18 8 C24 5 28 11 34 8 C36 7 38 8 38 8"/>
        <path d="M2 12 C8 9 12 15 18 12 C24 9 28 15 34 12 C36 11 38 12 38 12"/>
      </g>
    </svg>`,
  );

export interface TemplateDayBoxObject extends TemplateObjectBase {
  type: 'day-box';
  dayIndex: number;
  date?: string;
  variant?: DayBoxVariant;
  width: number;
  height: number;
  fill: string;
  eventCount: number;
  rx?: number;
}

export type TemplateObject =
  | TemplateTextObject
  | TemplateImageObject
  | TemplateRectObject
  | TemplateDayBoxObject
  | TemplatePathObject;

export interface Template {
  version: 1;
  name: string;
  width: number;
  height: number;
  background: string;
  objects: TemplateObject[];
}

export interface TemplateBinding {
  key: string;
}

export type BindingValues = Record<string, string>;

export interface TemplateSummary {
  id: string;
  name: string;
  width: number;
  height: number;
}

export interface CanvasSizePreset {
  id: string;
  label: string;
  width: number;
  height: number;
}

export const CANVAS_SIZE_PRESETS: CanvasSizePreset[] = [
  { id: 'hd', label: 'HD 1280×720', width: 1280, height: 720 },
  { id: 'tv', label: 'TV 1536×864', width: 1536, height: 864 },
  { id: 'fhd', label: 'Full HD 1920×1080', width: 1920, height: 1080 },
  { id: 'qhd', label: 'QHD 2560×1440', width: 2560, height: 1440 },
  { id: 'uhd', label: '4K 3840×2160', width: 3840, height: 2160 },
];

export type TemplateErrorCode = 'INVALID_TEMPLATE' | 'NOT_FOUND' | 'FILESYSTEM_ERROR';

export interface TemplateIpcError {
  code: TemplateErrorCode;
  message: string;
}

export type TemplateIpcResult<T> = { ok: true; data: T } | { ok: false; error: TemplateIpcError };

export interface ExportImageFile {
  filename: string;
  dataUrl: string;
}

export interface ExportResult {
  directory: string;
  files: string[];
}

export type ExportErrorCode = 'CANCELLED' | 'FILESYSTEM_ERROR' | 'INVALID_DATA';

export interface ExportIpcError {
  code: ExportErrorCode;
  message: string;
}

export type ExportIpcResult<T> = { ok: true; data: T } | { ok: false; error: ExportIpcError };

export class TemplateError extends Error {
  readonly code: TemplateErrorCode;
  readonly userMessage: string;

  constructor(options: { code: TemplateErrorCode; message: string; userMessage: string }) {
    super(options.message);
    this.name = 'TemplateError';
    this.code = options.code;
    this.userMessage = options.userMessage;
  }
}

export function isTemplateError(error: unknown): error is TemplateError {
  return error instanceof TemplateError;
}

export interface SerializableCanvasObject {
  id?: string;
  type?: string;
  left: number;
  top: number;
  scaleX: number;
  scaleY: number;
  angle: number;
  text?: string;
  sourceText?: string;
  fontSize?: number;
  fontFamily?: string;
  fill?: unknown;
  width?: number;
  height?: number;
  rx?: number;
  src?: string;
  binding?: string;
  originX?: 'left' | 'center' | 'right';
  fontWeight?: string | number;
  charSpacing?: number;
  boxKind?: string;
  dayIndex?: number;
  eventCount?: number;
  boxFill?: string;
  boxDate?: string;
  date?: string;
  boxVariant?: string;
  variant?: string;
  path?: string;
  stroke?: string;
  strokeWidth?: number;
  getSrc?: (filtered?: boolean) => string;
}

export function getDisplayScale(availableWidth: number, logicalWidth = TEMPLATE_CANVAS_WIDTH): number {
  return Math.max(0.35, Math.min(1, availableWidth / logicalWidth));
}

export function formatCanvasSize(width: number, height: number): string {
  return `${width}×${height}`;
}

export function canvasHeightForWidth(width: number): number {
  return Math.round(width / CANVAS_ASPECT_RATIO);
}

export function isAllowedCanvasSize(width: number, height: number): boolean {
  if (!Number.isInteger(width) || !Number.isInteger(height)) {
    return false;
  }

  if (width < MIN_CANVAS_WIDTH || width > MAX_CANVAS_WIDTH) {
    return false;
  }

  return Math.abs(height - canvasHeightForWidth(width)) <= 2;
}

export function sizePresetMatching(width: number, height: number): CanvasSizePreset | undefined {
  return CANVAS_SIZE_PRESETS.find((preset) => preset.width === width && preset.height === height);
}

export function templateIdFromName(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

  return slug || 'template';
}

export function scaleTemplate(template: Template, width: number, height: number): Template {
  if (template.width === width && template.height === height) {
    return { ...template, width, height };
  }

  if (!isAllowedCanvasSize(width, height)) {
    throw invalidTemplate(`A resolução ${width} × ${height} não é suportada. Use proporção 16:9.`);
  }

  const scaleX = width / template.width;
  const scaleY = height / template.height;
  const fontScale = Math.min(scaleX, scaleY);

  return {
    ...template,
    width,
    height,
    objects: template.objects.map((object) => scaleTemplateObject(object, scaleX, scaleY, fontScale)),
  };
}

function scaleTemplateObject(
  object: TemplateObject,
  scaleX: number,
  scaleY: number,
  fontScale: number,
): TemplateObject {
  if (object.type === 'text') {
    return {
      ...object,
      left: object.left * scaleX,
      top: object.top * scaleY,
      fontSize: Math.max(8, object.fontSize * fontScale),
    };
  }

  if (object.type === 'rect' || object.type === 'day-box') {
    return {
      ...object,
      left: object.left * scaleX,
      top: object.top * scaleY,
      width: object.width * scaleX,
      height: object.height * scaleY,
    };
  }

  if (object.type === 'path') {
    return {
      ...object,
      left: object.left * scaleX,
      top: object.top * scaleY,
      strokeWidth: Math.max(0.5, object.strokeWidth * fontScale),
    };
  }

  return {
    ...object,
    left: object.left * scaleX,
    top: object.top * scaleY,
    width: object.width === undefined ? undefined : object.width * scaleX,
    height: object.height === undefined ? undefined : object.height * scaleY,
  };
}

export function createEmptyTemplate(): Template {
  return createTideTableTemplate();
}

export function normalizeBindingKey(key: string): string {
  return key.trim().toLowerCase();
}

export function extractBindingKeys(text: string): string[] {
  const keys: string[] = [];
  for (const match of text.matchAll(new RegExp(BINDING_SOURCE, 'gi'))) {
    if (match[1]) {
      keys.push(normalizeBindingKey(match[1]));
    }
  }
  return keys;
}

export function applyBindings(text: string, values: BindingValues, empty = '—'): string {
  return text.replace(new RegExp(BINDING_SOURCE, 'gi'), (_match, key: string) => {
    const value = values[normalizeBindingKey(key)];
    if (value === undefined || value === '') {
      return empty;
    }

    return value;
  });
}

export function collectBindingKeys(template: Template): string[] {
  const keys = new Set<string>();

  for (const object of template.objects) {
    if (object.type === 'day-box') {
      for (const key of dayBoxKeys(object.dayIndex, object.eventCount, object.date)) {
        keys.add(normalizeBindingKey(key));
      }
      continue;
    }

    if (object.type !== 'text') {
      continue;
    }

    if (object.binding) {
      keys.add(normalizeBindingKey(object.binding));
    }

    for (const key of extractBindingKeys(object.text)) {
      keys.add(key);
    }
  }

  return [...keys];
}

export function unresolvedBindingKeys(template: Template, values: BindingValues): string[] {
  return collectBindingKeys(template).filter((key) => {
    const value = values[key];
    return value === undefined || value === '';
  });
}

export type GenerationCheckId = 'api' | 'data' | 'template' | 'dates' | 'complete' | 'canvas';

export interface GenerationCheck {
  id: GenerationCheckId;
  label: string;
  ok: boolean;
  detail?: string;
}

export interface GenerationValidation {
  ok: boolean;
  checks: GenerationCheck[];
  errors: string[];
}

export interface GenerationValidationInput {
  location: TideLocation | null;
  result: TideLoadResult | null;
  tideError?: string | null;
  template: Template | null;
  templateError?: string | null;
  startDate: string;
  endDate: string;
}

const TIDE_TIME_PATTERN = /^([01]?\d|2[0-3]):[0-5]\d$/;

export function validateGeneration(input: GenerationValidationInput): GenerationValidation {
  const api = validateApiCheck(input);
  const data = validateDataCheck(input);
  const template = validateTemplateCheck(input);
  const dates = validateDatesCheck(input);
  const complete = validateCompleteDataCheck(input);
  const canvas = validateCanvasCheck(input);
  const checks = [api, data, template, dates, complete, canvas];
  const errors = checks.flatMap((check) => (check.ok || !check.detail ? [] : [check.detail]));

  return {
    ok: checks.every((check) => check.ok),
    checks,
    errors,
  };
}

export function isPngDataUrl(value: string): boolean {
  return value.startsWith('data:image/png') && value.length > 128;
}

function validateApiCheck(input: GenerationValidationInput): GenerationCheck {
  if (input.location) {
    return {
      id: 'api',
      label: 'API disponível',
      ok: true,
      detail: `${input.location.harborName} · ${input.location.harborId}`,
    };
  }

  return {
    id: 'api',
    label: 'API disponível',
    ok: false,
    detail: input.tideError ?? 'Não foi possível localizar o Porto de Cabedelo na API.',
  };
}

function validateDataCheck(input: GenerationValidationInput): GenerationCheck {
  const days = input.result?.period.days.length ?? 0;
  if (input.result && days > 0) {
    return {
      id: 'data',
      label: 'Dados carregados',
      ok: true,
      detail: `${days} dia(s) · ${input.result.source === 'cache' ? 'cache' : 'API'}`,
    };
  }

  return {
    id: 'data',
    label: 'Dados carregados',
    ok: false,
    detail: input.tideError ?? 'Atualize os dados de maré antes de gerar as imagens.',
  };
}

function validateTemplateCheck(input: GenerationValidationInput): GenerationCheck {
  if (input.templateError) {
    return {
      id: 'template',
      label: 'Template carregado',
      ok: false,
      detail: input.templateError,
    };
  }

  if (input.template && input.template.objects.length > 0) {
    return {
      id: 'template',
      label: 'Template carregado',
      ok: true,
      detail: input.template.name,
    };
  }

  return {
    id: 'template',
    label: 'Template carregado',
    ok: false,
    detail: 'Nenhum template válido está carregado.',
  };
}

function validateDatesCheck(input: GenerationValidationInput): GenerationCheck {
  if (!isIsoDate(input.startDate) || !isIsoDate(input.endDate)) {
    return {
      id: 'dates',
      label: 'Datas válidas',
      ok: false,
      detail: 'Informe a data inicial e a data final no formato correto.',
    };
  }

  if (input.startDate > input.endDate) {
    return {
      id: 'dates',
      label: 'Datas válidas',
      ok: false,
      detail: 'A data inicial não pode ser posterior à data final.',
    };
  }

  const period = input.result?.period;
  if (!period) {
    return {
      id: 'dates',
      label: 'Datas válidas',
      ok: false,
      detail: 'Carregue o período selecionado antes de gerar.',
    };
  }

  if (period.startDate !== input.startDate || period.endDate !== input.endDate) {
    return {
      id: 'dates',
      label: 'Datas válidas',
      ok: false,
      detail: 'O período exibido não corresponde às datas selecionadas. Clique em Atualizar dados.',
    };
  }

  const invalidDay = period.days.find(
    (day) => !isIsoDate(day.date) || day.date < period.startDate || day.date > period.endDate,
  );
  if (invalidDay) {
    return {
      id: 'dates',
      label: 'Datas válidas',
      ok: false,
      detail: `A data ${invalidDay.date} está fora do período carregado.`,
    };
  }

  return {
    id: 'dates',
    label: 'Datas válidas',
    ok: true,
    detail: `${formatIsoDate(input.startDate)} a ${formatIsoDate(input.endDate)}`,
  };
}

function validateCompleteDataCheck(input: GenerationValidationInput): GenerationCheck {
  const template = input.template;
  const period = input.result?.period;
  if (!template || !period) {
    return {
      id: 'complete',
      label: 'Dados completos',
      ok: false,
      detail: 'É necessário ter template e dados de maré para conferir os horários.',
    };
  }

  const problems: string[] = [];
  const boxes = template.objects.filter((object) => object.type === 'day-box');
  const daysByDate = new Map(period.days.map((day) => [day.date, day]));

  for (const box of boxes) {
    const day = box.date
      ? daysByDate.get(box.date)
      : period.days[box.dayIndex - 1];
    const expected = box.eventCount;
    const received = day?.events.length ?? 0;

    if (!day) {
      if (box.date) {
        problems.push(
          `${formatIsoDate(box.date)}:\n- Dados de maré incompletos.\n- Esperados ${expected} eventos.\n- Recebidos 0 eventos.`,
        );
      }
      continue;
    }

    const validEvents = day.events.filter(
      (event) => TIDE_TIME_PATTERN.test(event.time) && Number.isFinite(event.height),
    );
    if (validEvents.length === 0) {
      problems.push(
        `${formatIsoDate(day.date)}:\n- Dados de maré incompletos.\n- Esperados ${expected} eventos.\n- Recebidos ${received} eventos.`,
      );
    }
  }

  if (problems.length > 0) {
    return {
      id: 'complete',
      label: 'Dados completos',
      ok: false,
      detail: problems.join('\n\n'),
    };
  }

  return {
    id: 'complete',
    label: 'Dados completos',
    ok: true,
    detail: 'Horários e alturas conferidos para as boxes do template.',
  };
}

function validateCanvasCheck(input: GenerationValidationInput): GenerationCheck {
  const template = input.template;
  if (!template) {
    return {
      id: 'canvas',
      label: 'Canvas válido',
      ok: false,
      detail: 'O canvas só pode ser validado com um template carregado.',
    };
  }

  if (!isAllowedCanvasSize(template.width, template.height)) {
    return {
      id: 'canvas',
      label: 'Canvas válido',
      ok: false,
      detail: `A resolução ${template.width} × ${template.height} precisa ser 16:9.`,
    };
  }

  if (countDayBoxes(template) === 0) {
    return {
      id: 'canvas',
      label: 'Canvas válido',
      ok: false,
      detail: 'O template precisa de pelo menos uma box de dia para gerar a tábua.',
    };
  }

  return {
    id: 'canvas',
    label: 'Canvas válido',
    ok: true,
    detail: `${formatCanvasSize(template.width, template.height)} · ${countDayBoxes(template)} box(es)`,
  };
}

export function withResolvedBindings(template: Template, values: BindingValues): Template {
  return {
    ...template,
    objects: template.objects.map((object) => {
      if (object.type !== 'text') {
        return object;
      }

      return {
        ...object,
        text: resolveTemplateText(object, values),
      };
    }),
  };
}

export function dayBoxPrefix(dayIndex: number, date?: string): string {
  return date && isIsoDate(date) ? `date_${compactIsoDate(date)}` : `dia_${dayIndex}`;
}

export function dayBoxKeys(dayIndex: number, eventCount = 4, date?: string): string[] {
  const prefix = dayBoxPrefix(dayIndex, date);
  const keys = [
    `${prefix}_data`,
    `${prefix}_semana`,
    `${prefix}_cabecalho`,
    `${prefix}_nascer_sol`,
    `${prefix}_por_sol`,
    `${prefix}_fase_lunar`,
  ];
  for (let event = 1; event <= eventCount; event += 1) {
    keys.push(
      `${prefix}_mare_${event}_hora`,
      `${prefix}_mare_${event}_altura`,
      `${prefix}_mare_${event}_tipo`,
    );
  }
  return keys;
}

export function listDaySlots(count = DAYS_PER_CANVAS): Array<{ dayIndex: number; label: string }> {
  return Array.from({ length: count }, (_, index) => ({
    dayIndex: index + 1,
    label: `Dia ${index + 1}`,
  }));
}

export function dayBoxPosition(dayIndex: number): { left: number; top: number } {
  return {
    left: 56 + (dayIndex - 1) * (DAY_BOX_WIDTH + 20),
    top: 196,
  };
}

export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function compactIsoDate(isoDate: string): string {
  return isoDate.replaceAll('-', '');
}

export function addIsoDays(isoDate: string, amount: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const next = new Date(year, month - 1, day + amount);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
}

export function formatIsoDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

export function countDayBoxes(template: Template): number {
  return template.objects.filter((object) => object.type === 'day-box').length;
}

export function templateUsesPinnedDates(template: Template): boolean {
  return template.objects.some((object) => object.type === 'day-box' && Boolean(object.date));
}

export function daysPerExportCanvas(template: Template): number {
  const boxes = countDayBoxes(template);
  return boxes > 0 ? boxes : DAYS_PER_CANVAS;
}

export function splitDaysForTemplate(template: Template, days: TideDay[]): TideDay[][] {
  if (templateUsesPinnedDates(template)) {
    return days.length > 0 ? [days] : [];
  }

  return chunkTideDays(days, daysPerExportCanvas(template));
}

export function tideImageFilename(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `mare-${day}-${month}-${year}.png`;
}

export function chunkTideDays(days: TideDay[], size = DAYS_PER_CANVAS): TideDay[][] {
  const chunks: TideDay[][] = [];
  for (let index = 0; index < days.length; index += size) {
    chunks.push(days.slice(index, index + size));
  }
  return chunks;
}

export function buildTideBindings(period: TidePeriod, days = period.days): BindingValues {
  const start = days[0]?.date ?? period.startDate;
  const end = days[days.length - 1]?.date ?? period.endDate;
  const values: Record<string, string> = {
    local: 'PORTO DE CABEDELO - PB',
    periodo: `${formatIsoDate(start)} a ${formatIsoDate(end)}`,
    periodo_extenso: formatPeriodExtenso(start, end),
  };

  days.forEach((day, dayIndex) => {
    const dayNumber = dayIndex + 1;
    const prefixes = [`dia_${dayNumber}`, `date_${compactIsoDate(day.date)}`];

    for (const prefix of prefixes) {
      values[`${prefix}_data`] = formatIsoDate(day.date);
      values[`${prefix}_semana`] = capitalize(day.weekday);
      values[`${prefix}_cabecalho`] = formatDayHeading(day.date, day.weekday);
      if (
        period.latitude !== undefined &&
        period.longitude !== undefined &&
        Number.isFinite(period.latitude) &&
        Number.isFinite(period.longitude)
      ) {
        const astro = computeSunAndMoon(
          day.date,
          period.latitude,
          period.longitude,
          period.utcOffsetHours ?? -3,
        );
        values[`${prefix}_nascer_sol`] = astro.sunrise;
        values[`${prefix}_por_sol`] = astro.sunset;
        values[`${prefix}_fase_lunar`] = astro.moonPhase;
      }
    }

    day.events.forEach((event, eventIndex) => {
      const eventNumber = eventIndex + 1;
      for (const prefix of prefixes) {
        values[`${prefix}_mare_${eventNumber}_hora`] = event.time;
        values[`${prefix}_mare_${eventNumber}_altura`] = formatHeight(event.height);
        values[`${prefix}_mare_${eventNumber}_tipo`] = tideTypeLabel(event.type);
      }
    });
  });

  return values;
}

export function resolveTemplateText(object: TemplateTextObject, values: BindingValues): string {
  if (object.binding && extractBindingKeys(object.text).length === 0) {
    const value = values[normalizeBindingKey(object.binding)];
    return value === undefined || value === '' ? '—' : value;
  }

  return applyBindings(object.text, values);
}

export function createTideTableTemplate(): Template {
  return createLayoutTemplate('tv');
}

export function createLayoutTemplate(
  layout: TemplateLayoutId,
  dates: string[] = [],
  size?: { width: number; height: number; name?: string },
): Template {
  const width = size?.width ?? TEMPLATE_CANVAS_WIDTH;
  const height = size?.height ?? TEMPLATE_CANVAS_HEIGHT;
  const template: Template = {
    version: 1,
    name: size?.name ?? layoutTemplateName(layout),
    width: TEMPLATE_CANVAS_WIDTH,
    height: TEMPLATE_CANVAS_HEIGHT,
    background: BRAND_CREAM,
    objects: [
      ...headerObjects(layout),
      ...layoutDayBoxes(layout, dates),
      ...layoutDayAccessories(layout, dates),
      ...footerObjects(),
    ],
  };

  if (width === TEMPLATE_CANVAS_WIDTH && height === TEMPLATE_CANVAS_HEIGHT) {
    return template;
  }

  return scaleTemplate(template, width, height);
}

function layoutTemplateName(layout: TemplateLayoutId): string {
  if (layout === 'day') {
    return 'Tábua do dia';
  }

  if (layout === 'week') {
    return 'Tábua semanal';
  }

  if (layout === 'month') {
    return 'Tábua do mês';
  }

  return 'Tábua de Marés';
}

export function monthIsoDates(isoDate: string): string[] {
  const [year, month] = isoDate.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return Array.from({ length: lastDay }, (_, index) => {
    const day = String(index + 1).padStart(2, '0');
    const monthToken = String(month).padStart(2, '0');
    return `${year}-${monthToken}-${day}`;
  });
}

export function weekIsoDates(startDate: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addIsoDays(startDate, index));
}

export function tvIsoDates(startDate: string): string[] {
  return Array.from({ length: DAYS_PER_CANVAS }, (_, index) => addIsoDays(startDate, index));
}

function fx(value: number): number {
  return (value * TEMPLATE_CANVAS_WIDTH) / 1400;
}

function fy(value: number): number {
  return (value * TEMPLATE_CANVAS_HEIGHT) / 800;
}

function headerObjects(layout: TemplateLayoutId): TemplateObject[] {
  const title = 'TÁBUA DE MARÉS';
  const center = TEMPLATE_CANVAS_WIDTH / 2;
  const logoWidth = fx(48);
  const logoHeight = fy(32);

  return [
    imageObject('corner-tl', concentricCirclesSrc(BRAND_ORANGE), fx(-150), fy(-150), fx(300), fy(300)),
    imageObject('corner-tr', concentricCirclesSrc(BRAND_TEAL), fx(1250), fy(-150), fx(300), fy(300)),
    imageObject('logo', NINIVE_LOGO_SRC, center - logoWidth / 2, fy(40), logoWidth, logoHeight),
    textObject('hotel', 'NÍNIVE', center, fy(78), fy(36), BRAND_TEAL, {
      originX: 'center',
      fontFamily: FONT_DISPLAY,
      fontWeight: 400,
    }),
    textObject('hotel-sub', 'BOUTIQUE HOTEL', center, fy(120), fy(11), BRAND_ORANGE, {
      originX: 'center',
      fontFamily: FONT_UI,
      fontWeight: 700,
    }),
    textObject('title', title, center, fy(147), layout === 'month' ? fy(40) : fy(52), BRAND_INK, {
      originX: 'center',
      fontFamily: FONT_DISPLAY,
      fontWeight: 700,
    }),
    textObject('period', '{{periodo_extenso}}', center, fy(203), fy(16), BRAND_TEAL, {
      binding: 'periodo_extenso',
      originX: 'center',
      fontFamily: FONT_UI,
      fontWeight: 700,
    }),
  ];
}

function footerObjects(): TemplateObject[] {
  return [
    textObject(
      'footer-note',
      'OS HORÁRIOS E ALTURAS ESTÃO EXPRESSOS EM HORÁRIO LOCAL (UTC -03:00)',
      TEMPLATE_CANVAS_WIDTH / 2,
      fy(749),
      fy(11),
      BRAND_MUTED,
      {
        originX: 'center',
        fontFamily: FONT_UI,
        fontWeight: 700,
      },
    ),
  ];
}

function layoutDayBoxes(layout: TemplateLayoutId, dates: string[]): TemplateDayBoxObject[] {
  return dayBoxSlots(layout, dates).map((slot) =>
    createDayBoxObject(
      slot.dayIndex,
      { left: slot.left, top: slot.top, width: slot.width, height: slot.height },
      slot.date,
      slot.variant,
    ),
  );
}

function layoutDayAccessories(layout: TemplateLayoutId, dates: string[]): TemplateObject[] {
  if (layout === 'month') {
    return [];
  }

  return dayBoxSlots(layout, dates).flatMap((slot) => [
    imageObject(
      `wave-${slot.dayIndex}`,
      NINIVE_WAVE_SRC,
      slot.left + slot.width / 2 - fx(20),
      slot.top + slot.height + fy(16),
      fx(40),
      fy(16),
    ),
    textObject(
      `porto-${slot.dayIndex}`,
      '{{local}}',
      slot.left + slot.width / 2,
      slot.top + slot.height + fy(42),
      fy(11),
      BRAND_INK,
      {
        binding: 'local',
        originX: 'center',
        fontFamily: FONT_UI,
        fontWeight: 700,
      },
    ),
  ]);
}

function dayBoxSlots(
  layout: TemplateLayoutId,
  dates: string[],
): Array<{
  dayIndex: number;
  left: number;
  top: number;
  width: number;
  height: number;
  date?: string;
  variant: DayBoxVariant;
}> {
  if (layout === 'day') {
    return [
      {
        dayIndex: 1,
        left: fx(64),
        top: fy(352),
        width: fx(1272),
        height: DAY_BOX_HEIGHT,
        date: dates[0],
        variant: 'featured',
      },
    ];
  }

  if (layout === 'week') {
    return placeBoxSlots(7, 7, 'standard', dates, { top: fy(352), height: DAY_BOX_HEIGHT, gap: fx(12) });
  }

  if (layout === 'tv') {
    return placeCenteredRow(DAYS_PER_CANVAS, dates, {
      top: fy(352),
      width: DAY_BOX_WIDTH,
      height: DAY_BOX_HEIGHT,
      gap: fx(24),
    });
  }

  const monthDates = dates.length > 0 ? dates : [];
  const count = Math.min(MAX_DAY_BOXES, Math.max(28, monthDates.length || 31));
  return placeBoxSlots(count, 7, 'compact', monthDates, { top: fy(250), height: fy(430), gap: fx(8) });
}

function placeCenteredRow(
  count: number,
  dates: string[],
  options: { top: number; width: number; height: number; gap: number },
): Array<{
  dayIndex: number;
  left: number;
  top: number;
  width: number;
  height: number;
  date?: string;
  variant: DayBoxVariant;
}> {
  const rowWidth = count * options.width + (count - 1) * options.gap;
  const left0 = (TEMPLATE_CANVAS_WIDTH - rowWidth) / 2;

  return Array.from({ length: count }, (_, index) => ({
    dayIndex: index + 1,
    left: left0 + index * (options.width + options.gap),
    top: options.top,
    width: options.width,
    height: options.height,
    date: dates[index],
    variant: 'standard' as const,
  }));
}

function placeBoxSlots(
  count: number,
  columns: number,
  variant: DayBoxVariant,
  dates: string[],
  options: { top: number; height: number; gap?: number },
): Array<{
  dayIndex: number;
  left: number;
  top: number;
  width: number;
  height: number;
  date?: string;
  variant: DayBoxVariant;
}> {
  const gap = options.gap ?? 12;
  const paddingX = 40;
  const rows = Math.ceil(count / columns);
  const width = (TEMPLATE_CANVAS_WIDTH - paddingX * 2 - gap * (columns - 1)) / columns;
  const height = (options.height - gap * (rows - 1)) / rows;
  const pinDates = variant === 'compact';

  return Array.from({ length: count }, (_, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    return {
      dayIndex: index + 1,
      left: paddingX + column * (width + gap),
      top: options.top + row * (height + gap),
      width,
      height,
      date: pinDates ? dates[index] : undefined,
      variant,
    };
  });
}

export function createDayBoxObject(
  dayIndex: number,
  position: { left: number; top: number; width?: number; height?: number } = dayBoxPosition(dayIndex),
  date?: string,
  variant: DayBoxVariant = 'standard',
): TemplateDayBoxObject {
  return {
    id: `day-box-${dayIndex}-${crypto.randomUUID().slice(0, 8)}`,
    type: 'day-box',
    left: position.left,
    top: position.top,
    scaleX: 1,
    scaleY: 1,
    angle: 0,
    dayIndex,
    date,
    variant,
    width: position.width ?? DAY_BOX_WIDTH,
    height: position.height ?? DAY_BOX_HEIGHT,
    fill: BRAND_WHITE,
    eventCount: 4,
    rx: variant === 'compact' ? 10 : 16,
  };
}

export function migrateTemplateToDayBoxes(template: Template): Template {
  if (template.objects.some((object) => object.type === 'day-box')) {
    return template;
  }

  const hadLegacyDayFields = template.objects.some(isLegacyDayObject);
  if (!hadLegacyDayFields) {
    return template;
  }

  return {
    ...template,
    objects: [
      ...template.objects.filter((object) => !isLegacyDayObject(object)),
      ...listDaySlots().map((slot) => createDayBoxObject(slot.dayIndex)),
    ],
  };
}

export function parseTemplate(value: unknown): Template {
  if (!isRecord(value)) {
    throw invalidTemplate('O template precisa ser um objeto JSON.');
  }

  if (value.version !== 1) {
    throw invalidTemplate('Somente templates na versão 1 são suportados.');
  }

  const width = requiredNumber(value.width, 'A largura do template é inválida.');
  const height = requiredNumber(value.height, 'A altura do template é inválida.');
  if (!isAllowedCanvasSize(width, height)) {
    throw invalidTemplate(
      `O canvas precisa ter proporção 16:9, entre ${MIN_CANVAS_WIDTH}×${canvasHeightForWidth(MIN_CANVAS_WIDTH)} e ${MAX_CANVAS_WIDTH}×${canvasHeightForWidth(MAX_CANVAS_WIDTH)}.`,
    );
  }

  if (typeof value.background !== 'string' || value.background.trim() === '') {
    throw invalidTemplate('A cor de fundo do template é inválida.');
  }

  if (!Array.isArray(value.objects)) {
    throw invalidTemplate('A lista de objetos do template é inválida.');
  }

  const parsed: Template = {
    version: 1,
    name: parsedTemplateName(value.name),
    width,
    height,
    background: value.background,
    objects: value.objects.map((object, index) => parseTemplateObject(object, index)),
  };
  return migrateTemplateToDayBoxes(parsed);
}

export function toTemplateObject(source: SerializableCanvasObject): TemplateObject | null {
  const id = source.id && source.id.trim() !== '' ? source.id : crypto.randomUUID();
  const base = {
    id,
    left: source.left,
    top: source.top,
    scaleX: source.scaleX,
    scaleY: source.scaleY,
    angle: source.angle,
  };

  if (source.type === 'text' || source.type === 'i-text' || source.type === 'textbox') {
    return {
      ...base,
      type: 'text',
      text: source.sourceText ?? source.text ?? '',
      fontSize: source.fontSize ?? 32,
      fontFamily: source.fontFamily ?? 'Georgia',
      fill: typeof source.fill === 'string' ? source.fill : BRAND_INK,
      binding: source.binding?.trim() ? source.binding : undefined,
      originX: source.originX,
      fontWeight: source.fontWeight,
      charSpacing: source.charSpacing,
    };
  }

  if (source.type === 'rect') {
    return {
      ...base,
      type: 'rect',
      width: source.width ?? 100,
      height: source.height ?? 100,
      fill: typeof source.fill === 'string' ? source.fill : '#21463c',
      rx: source.rx,
    };
  }

  if (source.type === 'day-box' || source.boxKind === 'day-box') {
    return {
      ...base,
      type: 'day-box',
      dayIndex: source.dayIndex && source.dayIndex > 0 ? source.dayIndex : 1,
      date: optionalIsoDate(source.date ?? source.boxDate),
      variant: parseDayBoxVariant(source.variant ?? source.boxVariant),
      width: source.width ?? DAY_BOX_WIDTH,
      height: source.height ?? DAY_BOX_HEIGHT,
      fill: typeof source.fill === 'string' ? source.fill : (source.boxFill ?? '#21463c'),
      eventCount: source.eventCount && source.eventCount > 0 ? source.eventCount : 4,
      rx: source.rx ?? 22,
    };
  }

  if (source.type === 'image') {
    const src = source.getSrc?.() || source.src || '';
    if (!src) {
      return null;
    }

    return {
      ...base,
      type: 'image',
      src,
      width: source.width,
      height: source.height,
    };
  }

  if (source.type === 'path') {
    const pathData = source.path?.trim();
    if (!pathData) {
      return null;
    }

    return {
      ...base,
      type: 'path',
      path: pathData,
      fill: typeof source.fill === 'string' ? source.fill : 'transparent',
      stroke: typeof source.stroke === 'string' ? source.stroke : BRAND_INK,
      strokeWidth: source.strokeWidth ?? 2,
    };
  }

  return null;
}

function parseTemplateObject(value: unknown, index: number): TemplateObject {
  if (!isRecord(value)) {
    throw invalidTemplate(`O objeto ${index + 1} do template é inválido.`);
  }

  const id = requiredString(value.id, `O objeto ${index + 1} precisa de um id.`);
  const left = requiredNumber(value.left, `A posição X do objeto ${index + 1} é inválida.`);
  const top = requiredNumber(value.top, `A posição Y do objeto ${index + 1} é inválida.`);
  const scaleX = optionalNumber(value.scaleX, 1);
  const scaleY = optionalNumber(value.scaleY, 1);
  const angle = optionalNumber(value.angle, 0);
  const base = { id, left, top, scaleX, scaleY, angle };

  if (value.type === 'text') {
    const binding = optionalString(value.binding);
    return {
      ...base,
      type: 'text',
      text: requiredString(value.text, `O texto do objeto ${index + 1} é inválido.`),
      fontSize: requiredNumber(
        value.fontSize,
        `O tamanho da fonte do objeto ${index + 1} é inválido.`,
      ),
      fontFamily: requiredString(value.fontFamily, `A fonte do objeto ${index + 1} é inválida.`),
      fill: requiredString(value.fill, `A cor do objeto ${index + 1} é inválida.`),
      binding,
      originX: parseOriginX(value.originX),
      fontWeight: parseFontWeight(value.fontWeight),
      charSpacing: optionalNumber(value.charSpacing, undefined),
    };
  }

  if (value.type === 'rect') {
    return {
      ...base,
      type: 'rect',
      width: requiredNumber(value.width, `A largura do objeto ${index + 1} é inválida.`),
      height: requiredNumber(value.height, `A altura do objeto ${index + 1} é inválida.`),
      fill: requiredString(value.fill, `A cor do objeto ${index + 1} é inválida.`),
      rx: optionalNumber(value.rx, undefined),
    };
  }

  if (value.type === 'day-box') {
    const dayIndex = requiredNumber(value.dayIndex, `O índice do dia do objeto ${index + 1} é inválido.`);
    if (dayIndex < 1 || dayIndex > MAX_DAY_BOXES) {
      throw invalidTemplate(`O índice do dia do objeto ${index + 1} precisa estar entre 1 e ${MAX_DAY_BOXES}.`);
    }

    return {
      ...base,
      type: 'day-box',
      dayIndex,
      date: optionalIsoDate(value.date),
      variant: parseDayBoxVariant(value.variant),
      width: requiredNumber(value.width, `A largura do objeto ${index + 1} é inválida.`),
      height: requiredNumber(value.height, `A altura do objeto ${index + 1} é inválida.`),
      fill: requiredString(value.fill, `A cor do objeto ${index + 1} é inválida.`),
      eventCount: optionalNumber(value.eventCount, 4),
      rx: optionalNumber(value.rx, 22),
    };
  }

  if (value.type === 'image') {
    return {
      ...base,
      type: 'image',
      src: requiredString(value.src, `A imagem do objeto ${index + 1} não possui origem.`),
      width: optionalNumber(value.width, undefined),
      height: optionalNumber(value.height, undefined),
    };
  }

  if (value.type === 'path') {
    return {
      ...base,
      type: 'path',
      path: requiredString(value.path, `O traço do objeto ${index + 1} é inválido.`),
      fill: optionalString(value.fill) ?? 'transparent',
      stroke: requiredString(value.stroke, `A cor do traço do objeto ${index + 1} é inválida.`),
      strokeWidth: optionalNumber(value.strokeWidth, 2),
    };
  }

  throw invalidTemplate(`O tipo do objeto ${index + 1} não é suportado.`);
}

function textObject(
  id: string,
  text: string,
  left: number,
  top: number,
  fontSize: number,
  fill: string,
  extra?: {
    binding?: string;
    originX?: 'left' | 'center' | 'right';
    fontFamily?: string;
    fontWeight?: string | number;
    charSpacing?: number;
  },
): TemplateTextObject {
  return {
    id,
    type: 'text',
    left,
    top,
    scaleX: 1,
    scaleY: 1,
    angle: 0,
    text,
    fontSize,
    fontFamily: extra?.fontFamily ?? 'Georgia',
    fill,
    binding: extra?.binding,
    originX: extra?.originX,
    fontWeight: extra?.fontWeight,
    charSpacing: extra?.charSpacing,
  };
}

function imageObject(
  id: string,
  src: string,
  left: number,
  top: number,
  width: number,
  height: number,
): TemplateImageObject {
  return {
    id,
    type: 'image',
    left,
    top,
    scaleX: 1,
    scaleY: 1,
    angle: 0,
    src,
    width,
    height,
  };
}

function formatHeight(height: number): string {
  return (Math.round(height * 10) / 10).toFixed(1).replace('.', ',');
}

function formatDayHeading(isoDate: string, weekday: string): string {
  const [, month, day] = isoDate.split('-');
  return `${Number(day)} DE ${monthName(Number(month))} | ${weekday.replaceAll('-', ' ').toUpperCase()}`;
}

function formatPeriodExtenso(startIso: string, endIso: string): string {
  const start = parseIsoParts(startIso);
  const end = parseIsoParts(endIso);
  if (start.month === end.month && start.year === end.year) {
    return `MARÉS DE ${start.day} A ${end.day} DE ${start.monthName}`;
  }

  return `MARÉS DE ${start.day} DE ${start.monthName} A ${end.day} DE ${end.monthName}`;
}

function parseIsoParts(isoDate: string): { year: number; month: number; day: number; monthName: string } {
  const [year, month, day] = isoDate.split('-').map(Number);
  return { year, month, day, monthName: monthName(month) };
}

function monthName(month: number): string {
  return [
    'JANEIRO',
    'FEVEREIRO',
    'MARÇO',
    'ABRIL',
    'MAIO',
    'JUNHO',
    'JULHO',
    'AGOSTO',
    'SETEMBRO',
    'OUTUBRO',
    'NOVEMBRO',
    'DEZEMBRO',
  ][month - 1] ?? '';
}

function concentricCirclesSrc(color: string): string {
  return (
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">
        <g fill="none" stroke="${color}" stroke-width="1" opacity="0.30">
          <circle cx="150" cy="150" r="149.5"/>
          <circle cx="150" cy="150" r="119.5"/>
          <circle cx="150" cy="150" r="89.5"/>
        </g>
      </svg>`,
    )
  );
}

export function isOutdatedDefaultTemplate(template: Template): boolean {
  if (template.background !== BRAND_CREAM) {
    return true;
  }

  if (
    !template.objects.some((object) => object.type === 'text' && object.binding === 'periodo_extenso')
  ) {
    return true;
  }

  if (!template.objects.some((object) => object.type === 'text' && object.binding === 'local')) {
    return true;
  }

  if (template.objects.some((object) => object.id === 'corner-bl' || object.id === 'corner-br')) {
    return true;
  }

  const hotel = template.objects.find((object) => object.id === 'hotel');
  if (hotel?.type === 'text' && hotel.fontFamily !== FONT_DISPLAY) {
    return true;
  }

  const dayBox = template.objects.find((object) => object.type === 'day-box');
  return Boolean(dayBox && dayBox.height > 320);
}

function parseOriginX(value: unknown): 'left' | 'center' | 'right' | undefined {
  if (value === 'left' || value === 'center' || value === 'right') {
    return value;
  }

  return undefined;
}

function parseFontWeight(value: unknown): string | number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string' && value.trim() !== '') {
    return value;
  }

  return undefined;
}

function isLegacyDayObject(object: TemplateObject): boolean {
  if (object.id.startsWith('day-card-') || object.id.startsWith('dia-')) {
    return true;
  }

  if (object.type !== 'text') {
    return false;
  }

  if (object.binding?.startsWith('dia_')) {
    return true;
  }

  return /\{\{\s*dia_\d+_/.test(object.text);
}

function tideTypeLabel(type: TideDay['events'][number]['type']): string {
  if (type === 'high') {
    return 'Alta';
  }

  if (type === 'low') {
    return 'Baixa';
  }

  return 'Maré';
}

function capitalize(value: string): string {
  if (value.length === 0) {
    return value;
  }

  return value
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('-');
}

function invalidTemplate(userMessage: string): TemplateError {
  return new TemplateError({
    code: 'INVALID_TEMPLATE',
    message: userMessage,
    userMessage,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown, message: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw invalidTemplate(message);
  }

  return value;
}

function parsedTemplateName(value: unknown): string {
  if (value === undefined || value === null || value === '') {
    return 'Tábua de Marés';
  }

  if (typeof value !== 'string' || value.trim() === '') {
    throw invalidTemplate('O nome do template é inválido.');
  }

  return value.trim();
}

function optionalString(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw invalidTemplate('O binding do template é inválido.');
  }

  return value;
}

function optionalIsoDate(value: unknown): string | undefined {
  const date = optionalString(value);
  if (!date) {
    return undefined;
  }

  if (!isIsoDate(date)) {
    throw invalidTemplate('A data da box de maré precisa estar no formato AAAA-MM-DD.');
  }

  return date;
}

function parseDayBoxVariant(value: unknown): DayBoxVariant | undefined {
  if (value === 'featured' || value === 'compact' || value === 'standard') {
    return value;
  }

  return undefined;
}

function requiredNumber(value: unknown, message: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw invalidTemplate(message);
  }

  return value;
}

function optionalNumber(value: unknown, fallback: number): number;
function optionalNumber(value: unknown, fallback: undefined): number | undefined;
function optionalNumber(value: unknown, fallback: number | undefined): number | undefined {
  if (value === undefined) {
    return fallback;
  }

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw invalidTemplate('O template contém um número inválido.');
  }

  return value;
}
