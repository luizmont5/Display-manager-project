import { computeSunAndMoon, type TideDay, type TidePeriod } from './tide';

export const TEMPLATE_CANVAS_WIDTH = 1536;
export const TEMPLATE_CANVAS_HEIGHT = 864;
export const DEFAULT_TEMPLATE_ID = 'tide-table';
export const CANVAS_ASPECT_RATIO = 16 / 9;
export const MIN_CANVAS_WIDTH = 640;
export const MAX_CANVAS_WIDTH = 3840;
export const DAYS_PER_CANVAS = 4;
export const MAX_DAY_BOXES = 31;
export const DAY_BOX_WIDTH = 342;
export const DAY_BOX_HEIGHT = 612;
const BINDING_SOURCE = '\\{\\{\\s*([a-z0-9_]+)\\s*\\}\\}';

export type TemplateObjectType = 'text' | 'image' | 'rect' | 'day-box';

interface TemplateObjectBase {
  id: string;
  type: TemplateObjectType;
  left: number;
  top: number;
  scaleX: number;
  scaleY: number;
  angle: number;
}

export interface TemplateTextObject extends TemplateObjectBase {
  type: 'text';
  text: string;
  fontSize: number;
  fontFamily: string;
  fill: string;
  binding?: string;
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

export type DayBoxVariant = 'standard' | 'featured' | 'compact';
export type TemplateLayoutId = 'day' | 'week' | 'month';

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
  | TemplateDayBoxObject;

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
  boxKind?: string;
  dayIndex?: number;
  eventCount?: number;
  boxFill?: string;
  boxDate?: string;
  date?: string;
  boxVariant?: string;
  variant?: string;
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
  const values: Record<string, string> = {
    local: period.location,
    periodo:
      days.length > 0
        ? `${formatIsoDate(days[0].date)} a ${formatIsoDate(days[days.length - 1].date)}`
        : `${formatIsoDate(period.startDate)} a ${formatIsoDate(period.endDate)}`,
  };

  days.forEach((day, dayIndex) => {
    const dayNumber = dayIndex + 1;
    const prefixes = [`dia_${dayNumber}`, `date_${compactIsoDate(day.date)}`];

    for (const prefix of prefixes) {
      values[`${prefix}_data`] = formatIsoDate(day.date);
      values[`${prefix}_semana`] = capitalize(day.weekday);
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
        values[`${prefix}_mare_${eventNumber}_altura`] = `${formatHeight(event.height)} m`;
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
  return createLayoutTemplate('week');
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
    background: '#0f241f',
    objects: [...headerObjects(layout), ...layoutDayBoxes(layout, dates)],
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

  if (layout === 'month') {
    return 'Tábua do mês';
  }

  return 'Tábua semanal';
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

function headerObjects(layout: TemplateLayoutId): TemplateObject[] {
  const title =
    layout === 'day' ? 'Tábua de Marés do dia' : layout === 'month' ? 'Tábua de Marés do mês' : 'Tábua de Marés';
  return [
    rectObject('header-bar', 0, 0, TEMPLATE_CANVAS_WIDTH, 156, '#142821'),
    textObject('hotel', 'Nínive Boutique Hotel', 56, 32, 18, '#c9a56a'),
    textObject('title', title, 56, 58, layout === 'month' ? 42 : 52, '#f4ead6'),
    textObject('period', '{{periodo}}', 56, 114, 22, '#d9e2dc', 'periodo'),
    textObject('location', '{{local}}', 820, 114, 20, '#c9a56a', 'local'),
  ];
}

function layoutDayBoxes(layout: TemplateLayoutId, dates: string[]): TemplateDayBoxObject[] {
  if (layout === 'day') {
    return [
      createDayBoxObject(1, { left: 48, top: 176, width: 1440, height: 656 }, dates[0], 'featured'),
    ];
  }

  if (layout === 'week') {
    return placeBoxesInGrid(7, 7, 'standard', dates, { top: 176, height: 652 });
  }

  const monthDates = dates.length > 0 ? dates : [];
  const count = Math.min(MAX_DAY_BOXES, Math.max(28, monthDates.length || 31));
  return placeBoxesInGrid(count, 7, 'compact', monthDates, { top: 168, height: 672, gap: 8 });
}

function placeBoxesInGrid(
  count: number,
  columns: number,
  variant: DayBoxVariant,
  dates: string[],
  options: { top: number; height: number; gap?: number },
): TemplateDayBoxObject[] {
  const gap = options.gap ?? 12;
  const paddingX = 40;
  const rows = Math.ceil(count / columns);
  const width = (TEMPLATE_CANVAS_WIDTH - paddingX * 2 - gap * (columns - 1)) / columns;
  const height = (options.height - gap * (rows - 1)) / rows;
  const pinDates = variant === 'compact';

  return Array.from({ length: count }, (_, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    return createDayBoxObject(
      index + 1,
      {
        left: paddingX + column * (width + gap),
        top: options.top + row * (height + gap),
        width,
        height,
      },
      pinDates ? dates[index] : undefined,
      variant,
    );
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
    fill: '#21463c',
    eventCount: 4,
    rx: variant === 'compact' ? 12 : 22,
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
      fill: typeof source.fill === 'string' ? source.fill : '#ffffff',
      binding: source.binding?.trim() ? source.binding : undefined,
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

  throw invalidTemplate(`O tipo do objeto ${index + 1} não é suportado.`);
}

function textObject(
  id: string,
  text: string,
  left: number,
  top: number,
  fontSize: number,
  fill: string,
  binding?: string,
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
    fontFamily: 'Georgia',
    fill,
    binding,
  };
}

function rectObject(
  id: string,
  left: number,
  top: number,
  width: number,
  height: number,
  fill: string,
  rx = 0,
): TemplateRectObject {
  return {
    id,
    type: 'rect',
    left,
    top,
    scaleX: 1,
    scaleY: 1,
    angle: 0,
    width,
    height,
    fill,
    rx,
  };
}

function formatHeight(height: number): string {
  return height.toFixed(2).replace('.', ',');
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
