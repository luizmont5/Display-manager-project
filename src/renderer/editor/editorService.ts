import { Canvas, FabricImage, FabricObject, FabricText, Group, IText, Rect, type TFiller } from 'fabric';
import {
  applyBindings,
  DAY_BOX_HEIGHT,
  DAY_BOX_WIDTH,
  dayBoxPrefix,
  getDisplayScale,
  addIsoDays,
  MAX_DAY_BOXES,
  parseTemplate,
  resolveTemplateText,
  TEMPLATE_CANVAS_HEIGHT,
  TEMPLATE_CANVAS_WIDTH,
  toTemplateObject,
  type DayBoxVariant,
  type SerializableCanvasObject,
  type BindingValues,
  type Template,
  type TemplateDayBoxObject,
  type TemplateImageObject,
  type TemplateObject,
  type TemplateRectObject,
  type TemplateTextObject,
} from '../../shared/types/template';

declare module 'fabric' {
  interface FabricObject {
    id?: string;
    binding?: string;
    sourceText?: string;
    boxKind?: string;
    dayIndex?: number;
    eventCount?: number;
    boxWidth?: number;
    boxHeight?: number;
    boxFill?: string;
    boxDate?: string;
    boxVariant?: string;
  }

  interface SerializedObjectProps {
    id?: string;
    binding?: string;
    sourceText?: string;
    boxKind?: string;
    dayIndex?: number;
    eventCount?: number;
    boxWidth?: number;
    boxHeight?: number;
    boxFill?: string;
    boxDate?: string;
    boxVariant?: string;
  }
}

FabricObject.customProperties = [
  'id',
  'binding',
  'sourceText',
  'boxKind',
  'dayIndex',
  'eventCount',
  'boxWidth',
  'boxHeight',
  'boxFill',
  'boxDate',
  'boxVariant',
];

const DISPLAY_MAX_WIDTH = 960;

export interface HydrateOptions {
  values?: BindingValues;
  interactive?: boolean;
}

export interface SelectedDayBox {
  id: string;
  dayIndex: number;
  eventCount: number;
  date?: string;
  variant: DayBoxVariant;
}

export type LayerDirection = 'front' | 'forward' | 'backward' | 'back';

interface CanvasMeta {
  name: string;
  width: number;
  height: number;
}

const canvasMeta = new WeakMap<Canvas, CanvasMeta>();

function defaultCanvasMeta(): CanvasMeta {
  return {
    name: 'Tábua de Marés',
    width: TEMPLATE_CANVAS_WIDTH,
    height: TEMPLATE_CANVAS_HEIGHT,
  };
}

function getCanvasMeta(canvas: Canvas): CanvasMeta {
  return canvasMeta.get(canvas) ?? defaultCanvasMeta();
}

export function rememberCanvasMeta(canvas: Canvas, meta: Partial<CanvasMeta>): CanvasMeta {
  const next = { ...getCanvasMeta(canvas), ...meta };
  canvasMeta.set(canvas, next);
  return next;
}

export function createEditorCanvas(
  element: HTMLCanvasElement,
  scale?: number,
  options?: { interactive?: boolean; width?: number; height?: number; name?: string },
): Canvas {
  const width = options?.width ?? TEMPLATE_CANVAS_WIDTH;
  const height = options?.height ?? TEMPLATE_CANVAS_HEIGHT;
  const canvas = new Canvas(element, {
    width,
    height,
    backgroundColor: '#0f241f',
    selection: options?.interactive !== false,
    preserveObjectStacking: true,
    renderOnAddRemove: true,
    enableRetinaScaling: false,
  });

  rememberCanvasMeta(canvas, {
    name: options?.name ?? 'Tábua de Marés',
    width,
    height,
  });
  applyDisplayScale(canvas, scale ?? getDisplayScale(DISPLAY_MAX_WIDTH, width));
  return canvas;
}

export function applyDisplayScale(canvas: Canvas, scale: number): void {
  const { width, height } = getCanvasMeta(canvas);
  canvas.setZoom(scale);
  canvas.setDimensions({
    width: width * scale,
    height: height * scale,
  });
  canvas.getObjects().forEach((object) => object.setCoords());
  canvas.requestRenderAll();
}

export interface AlignBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface AlignGuide {
  axis: 'x' | 'y';
  position: number;
}

export function findAlignmentSnaps(
  moving: AlignBox,
  others: AlignBox[],
  canvasSize: { width: number; height: number },
  threshold: number,
): { dx: number; dy: number; guides: AlignGuide[] } {
  const movingCenterX = (moving.left + moving.right) / 2;
  const movingCenterY = (moving.top + moving.bottom) / 2;
  const xCandidates = [
    0,
    canvasSize.width / 3,
    canvasSize.width / 2,
    (2 * canvasSize.width) / 3,
    canvasSize.width,
  ];
  const yCandidates = [
    0,
    canvasSize.height / 3,
    canvasSize.height / 2,
    (2 * canvasSize.height) / 3,
    canvasSize.height,
  ];

  for (const other of others) {
    xCandidates.push(other.left, (other.left + other.right) / 2, other.right);
    yCandidates.push(other.top, (other.top + other.bottom) / 2, other.bottom);
  }

  const xSnap = nearestSnap(
    [
      { value: moving.left },
      { value: movingCenterX },
      { value: moving.right },
    ],
    xCandidates,
    threshold,
  );
  const ySnap = nearestSnap(
    [
      { value: moving.top },
      { value: movingCenterY },
      { value: moving.bottom },
    ],
    yCandidates,
    threshold,
  );

  const guides: AlignGuide[] = [];
  if (xSnap) {
    guides.push({ axis: 'x', position: xSnap.position });
  }
  if (ySnap) {
    guides.push({ axis: 'y', position: ySnap.position });
  }

  return {
    dx: xSnap?.delta ?? 0,
    dy: ySnap?.delta ?? 0,
    guides,
  };
}

function nearestSnap(
  values: Array<{ value: number }>,
  candidates: number[],
  threshold: number,
): { position: number; delta: number } | null {
  let best: { position: number; delta: number; dist: number } | null = null;

  for (const item of values) {
    for (const position of candidates) {
      const dist = Math.abs(item.value - position);
      if (dist > threshold || (best && dist >= best.dist)) {
        continue;
      }

      best = { position, delta: position - item.value, dist };
    }
  }

  return best;
}

export function enableAlignmentGuides(
  canvas: Canvas,
  isEnabled: () => boolean,
): () => void {
  let snapGuides: AlignGuide[] = [];

  const draw = ({ ctx }: { ctx: CanvasRenderingContext2D }) => {
    if (!isEnabled()) {
      return;
    }

    const viewport = canvas.viewportTransform;
    if (!viewport) {
      return;
    }

    const { width, height } = getCanvasMeta(canvas);
    const zoom = canvas.getZoom() || 1;
    ctx.save();
    ctx.setTransform(viewport[0], viewport[1], viewport[2], viewport[3], viewport[4], viewport[5]);
    ctx.lineWidth = 1 / zoom;
    ctx.strokeStyle = 'rgba(201, 165, 106, 0.45)';
    ctx.setLineDash([10 / zoom, 6 / zoom]);

    for (const x of [width / 3, width / 2, (2 * width) / 3]) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    for (const y of [height / 3, height / 2, (2 * height) / 3]) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    if (snapGuides.length > 0) {
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(244, 234, 214, 0.95)';
      ctx.lineWidth = 2 / zoom;
      for (const guide of snapGuides) {
        ctx.beginPath();
        if (guide.axis === 'x') {
          ctx.moveTo(guide.position, 0);
          ctx.lineTo(guide.position, height);
        } else {
          ctx.moveTo(0, guide.position);
          ctx.lineTo(width, guide.position);
        }
        ctx.stroke();
      }
    }

    ctx.restore();
  };

  const snapMoving = (event: { target?: FabricObject }) => {
    const target = event.target;
    if (!target || !isEnabled() || !target.selectable) {
      snapGuides = [];
      return;
    }

    const { width, height } = getCanvasMeta(canvas);
    const moving = objectAlignBox(target);
    const selected = new Set(canvas.getActiveObjects());
    const others = canvas
      .getObjects()
      .filter((object) => object !== target && !selected.has(object))
      .map(objectAlignBox);
    const snap = findAlignmentSnaps(moving, others, { width, height }, Math.max(6, width * 0.004));

    if (snap.dx !== 0 || snap.dy !== 0) {
      target.set({
        left: (target.left ?? 0) + snap.dx,
        top: (target.top ?? 0) + snap.dy,
      });
      target.setCoords();
    }

    snapGuides = snap.guides;
  };

  const clearSnap = () => {
    if (snapGuides.length === 0) {
      return;
    }

    snapGuides = [];
    canvas.requestRenderAll();
  };

  canvas.on('after:render', draw);
  canvas.on('object:moving', snapMoving);
  canvas.on('object:scaling', snapMoving);
  canvas.on('mouse:up', clearSnap);

  return () => {
    canvas.off('after:render', draw);
    canvas.off('object:moving', snapMoving);
    canvas.off('object:scaling', snapMoving);
    canvas.off('mouse:up', clearSnap);
  };
}

function objectAlignBox(object: FabricObject): AlignBox {
  const coords = object.aCoords ?? object.calcACoords();
  const xs = [coords.tl.x, coords.tr.x, coords.br.x, coords.bl.x];
  const ys = [coords.tl.y, coords.tr.y, coords.br.y, coords.bl.y];
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

export function serializeCanvas(canvas: Canvas): Template {
  const meta = getCanvasMeta(canvas);
  const objects = canvas
    .getObjects()
    .map((object) => serializeCanvasObject(object))
    .filter((object): object is TemplateObject => object !== null);

  return {
    version: 1,
    name: meta.name,
    width: meta.width,
    height: meta.height,
    background: backgroundToColor(canvas.backgroundColor),
    objects,
  };
}

export async function hydrateCanvas(
  canvas: Canvas,
  template: Template,
  options: HydrateOptions = {},
): Promise<void> {
  const parsed = parseTemplate(template);
  rememberCanvasMeta(canvas, {
    name: parsed.name,
    width: parsed.width,
    height: parsed.height,
  });
  const currentZoom = canvas.getZoom() || getDisplayScale(DISPLAY_MAX_WIDTH, parsed.width);
  const interactive = options.interactive !== false;

  canvas.clear();
  canvas.backgroundColor = parsed.background;

  for (const object of parsed.objects) {
    const fabricObject = await createFabricObject(object, options.values);
    fabricObject.selectable = interactive;
    fabricObject.evented = interactive;
    canvas.add(fabricObject);
  }

  applyDisplayScale(canvas, currentZoom);
}

export async function loadTemplate(canvas: Canvas, template: Template): Promise<void> {
  await hydrateCanvas(canvas, template, { interactive: true });
}

export async function renderTemplatePng(
  template: Template,
  values: BindingValues = {},
): Promise<string> {
  const parsed = parseTemplate(template);
  const element = document.createElement('canvas');
  const canvas = new Canvas(element, {
    width: parsed.width,
    height: parsed.height,
    backgroundColor: parsed.background,
    selection: false,
    enableRetinaScaling: false,
    renderOnAddRemove: false,
  });

  rememberCanvasMeta(canvas, {
    name: parsed.name,
    width: parsed.width,
    height: parsed.height,
  });
  canvas.setZoom(1);
  canvas.setDimensions({
    width: parsed.width,
    height: parsed.height,
  });

  await hydrateCanvas(canvas, parsed, { values, interactive: false });
  canvas.setZoom(1);
  canvas.setDimensions({
    width: parsed.width,
    height: parsed.height,
  });
  canvas.requestRenderAll();

  const dataUrl = canvas.toDataURL({
    format: 'png',
    multiplier: 1,
    enableRetinaScaling: false,
  });
  await canvas.dispose();
  return dataUrl;
}

export function setBackgroundColor(canvas: Canvas, color: string): void {
  canvas.backgroundColor = color;
  canvas.requestRenderAll();
}

export function addText(
  canvas: Canvas,
  text = 'Novo texto',
  options?: { binding?: string; left?: number; top?: number },
): IText {
  const object = new IText(text, {
    id: crypto.randomUUID(),
    binding: options?.binding,
    left: options?.left ?? 120,
    top: options?.top ?? 180,
    fontSize: 32,
    fontFamily: 'Georgia',
    fill: '#f4ead6',
    objectCaching: false,
  });

  canvas.add(object);
  canvas.setActiveObject(object);
  canvas.requestRenderAll();
  return object;
}

export function addDayBox(
  canvas: Canvas,
  options: { dayIndex?: number; date?: string; eventCount?: number; select?: boolean } = {},
  values?: BindingValues,
): Group {
  const existing = usedDayIndexes(canvas);
  if (existing.length >= MAX_DAY_BOXES) {
    throw new Error(`O template comporta no máximo ${MAX_DAY_BOXES} boxes de dia.`);
  }

  const dayIndex = options.dayIndex ?? nextAvailableDayIndex(existing);
  const position = staggeredDayBoxPosition(canvas, existing.length);
  const { width: canvasWidth } = getCanvasMeta(canvas);
  const boxScale = canvasWidth / TEMPLATE_CANVAS_WIDTH;
  const box: TemplateDayBoxObject = {
    id: crypto.randomUUID(),
    type: 'day-box',
    left: position.left,
    top: position.top,
    scaleX: 1,
    scaleY: 1,
    angle: 0,
    dayIndex,
    date: options.date,
    width: DAY_BOX_WIDTH * boxScale,
    height: DAY_BOX_HEIGHT * boxScale,
    fill: '#21463c',
    eventCount: options.eventCount ?? 4,
    rx: 22,
    variant: 'standard',
  };
  const group = createDayBoxGroup(box, values);
  canvas.add(group);
  if (options.select !== false) {
    canvas.setActiveObject(group);
  }
  canvas.requestRenderAll();
  return group;
}

export function addDayBoxes(
  canvas: Canvas,
  count: number,
  options?: { startDate?: string; values?: BindingValues },
): number {
  const available = MAX_DAY_BOXES - usedDayIndexes(canvas).length;
  const toAdd = Math.min(Math.max(0, Math.floor(count)), available);
  if (toAdd === 0) {
    throw new Error(`O template já possui ${MAX_DAY_BOXES} boxes de dia.`);
  }

  let last: Group | null = null;
  for (let index = 0; index < toAdd; index += 1) {
    const used = usedDayIndexes(canvas);
    last = addDayBox(
      canvas,
      {
        dayIndex: nextAvailableDayIndex(used),
        date: options?.startDate ? addIsoDays(options.startDate, index) : undefined,
        select: false,
      },
      options?.values,
    );
  }

  if (last) {
    canvas.setActiveObject(last);
    canvas.requestRenderAll();
  }

  return toAdd;
}

export function usedDayIndexes(canvas: Canvas): number[] {
  return canvas
    .getObjects()
    .filter(isDayBoxGroup)
    .map((object) => object.dayIndex ?? 1);
}

export function getSelectedDayBox(canvas: Canvas): SelectedDayBox | null {
  const active = canvas.getActiveObject();
  if (!isDayBoxGroup(active) || !active.id || !active.dayIndex) {
    return null;
  }

  return {
    id: active.id,
    dayIndex: active.dayIndex,
    eventCount: active.eventCount ?? 4,
    date: active.boxDate,
    variant: asDayBoxVariant(active.boxVariant),
  };
}

export function updateSelectedDayBox(
  canvas: Canvas,
  patch: { dayIndex?: number; eventCount?: number; date?: string | null },
  values?: BindingValues,
): Group | null {
  const active = canvas.getActiveObject();
  if (!isDayBoxGroup(active)) {
    return null;
  }

  const stackIndex = canvas.getObjects().indexOf(active);
  const nextDate =
    patch.date === undefined ? active.boxDate : patch.date === null || patch.date === '' ? undefined : patch.date;
  const next: TemplateDayBoxObject = {
    id: active.id ?? crypto.randomUUID(),
    type: 'day-box',
    left: active.left,
    top: active.top,
    scaleX: 1,
    scaleY: 1,
    angle: active.angle,
    dayIndex: patch.dayIndex ?? active.dayIndex ?? 1,
    date: nextDate,
    variant: asDayBoxVariant(active.boxVariant),
    width: Math.max(72, (active.boxWidth ?? DAY_BOX_WIDTH) * (active.scaleX || 1)),
    height: Math.max(72, (active.boxHeight ?? DAY_BOX_HEIGHT) * (active.scaleY || 1)),
    fill: active.boxFill ?? '#21463c',
    eventCount: patch.eventCount ?? active.eventCount ?? 4,
    rx: asDayBoxVariant(active.boxVariant) === 'compact' ? 12 : 22,
  };

  const replacement = createDayBoxGroup(next, values);
  canvas.remove(active);
  canvas.insertAt(Math.max(0, stackIndex), replacement);
  canvas.setActiveObject(replacement);
  canvas.requestRenderAll();
  return replacement;
}

export function refitDayBoxGroup(
  canvas: Canvas,
  group: Group,
  values?: BindingValues,
): Group | null {
  if (!isDayBoxGroup(group)) {
    return null;
  }

  if (Math.abs((group.scaleX || 1) - 1) < 0.01 && Math.abs((group.scaleY || 1) - 1) < 0.01) {
    return group;
  }

  const stackIndex = canvas.getObjects().indexOf(group);
  const next = createDayBoxGroup(dayBoxFromGroup(group), values);
  canvas.remove(group);
  canvas.insertAt(Math.max(0, stackIndex), next);
  canvas.setActiveObject(next);
  canvas.requestRenderAll();
  return next;
}

export function moveSelectedLayer(canvas: Canvas, direction: LayerDirection): boolean {
  const active = canvas.getActiveObject();
  if (!active) {
    return false;
  }

  const moved =
    direction === 'front'
      ? canvas.bringObjectToFront(active)
      : direction === 'back'
        ? canvas.sendObjectToBack(active)
        : direction === 'forward'
          ? canvas.bringObjectForward(active)
          : canvas.sendObjectBackwards(active);

  if (moved) {
    canvas.requestRenderAll();
  }

  return moved;
}

export async function addImageFromUrl(canvas: Canvas, src: string): Promise<FabricImage> {
  const image = await FabricImage.fromURL(src, {}, { id: crypto.randomUUID() });
  const { width, height } = getCanvasMeta(canvas);
  const maxWidth = width * 0.45;
  const maxHeight = height * 0.45;

  if (image.width > maxWidth || image.height > maxHeight) {
    image.scaleToWidth(maxWidth);
    if (image.getScaledHeight() > maxHeight) {
      image.scaleToHeight(maxHeight);
    }
  }

  image.set({
    left: 180,
    top: 220,
  });
  image.setCoords();
  canvas.add(image);
  canvas.setActiveObject(image);
  canvas.requestRenderAll();
  return image;
}

export function removeSelected(canvas: Canvas): number {
  const selected = canvas.getActiveObjects();
  if (selected.length === 0) {
    return 0;
  }

  canvas.discardActiveObject();
  canvas.remove(...selected);
  canvas.requestRenderAll();
  return selected.length;
}

export function updateActiveText(
  canvas: Canvas,
  patch: { text?: string; fontSize?: number; fill?: string; binding?: string },
): void {
  const active = canvas.getActiveObject();
  if (!(active instanceof IText)) {
    return;
  }

  if (patch.text !== undefined) {
    active.set('text', patch.text);
    active.sourceText = undefined;
  }

  if (patch.fontSize !== undefined) {
    active.set('fontSize', patch.fontSize);
  }

  if (patch.fill !== undefined) {
    active.set('fill', patch.fill);
  }

  if (patch.binding !== undefined) {
    active.binding = patch.binding || undefined;
    if (patch.binding) {
      const token = `{{${patch.binding}}}`;
      active.set('text', token);
      active.sourceText = undefined;
    }
  }

  active.setCoords();
  canvas.requestRenderAll();
}

export async function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
        return;
      }

      reject(new Error('Não foi possível ler a imagem selecionada.'));
    };
    reader.onerror = () => {
      reject(new Error('Não foi possível ler a imagem selecionada.'));
    };
    reader.readAsDataURL(file);
  });
}

export function isDayBoxGroup(object: FabricObject | undefined): object is Group {
  return object instanceof Group && object.boxKind === 'day-box';
}

function serializeCanvasObject(object: FabricObject): TemplateObject | null {
  if (isDayBoxGroup(object)) {
    return dayBoxFromGroup(object);
  }

  return toTemplateObject(toSerializableObject(object));
}

async function createFabricObject(
  object: TemplateObject,
  values?: BindingValues,
): Promise<IText | FabricImage | Rect | Group> {
  if (object.type === 'text') {
    return createTextObject(object, values);
  }

  if (object.type === 'rect') {
    return createRectObject(object);
  }

  if (object.type === 'day-box') {
    return createDayBoxGroup(object, values);
  }

  return createImageObject(object);
}

function createDayBoxGroup(box: TemplateDayBoxObject, values?: BindingValues): Group {
  const variant = asDayBoxVariant(box.variant);
  const width = box.width;
  const height = box.height;
  const eventCount = box.eventCount;
  const prefix = dayBoxPrefix(box.dayIndex, box.date);
  const metrics = boxTextMetrics(variant, width, height);
  const children: FabricObject[] =
    variant === 'featured'
      ? featuredBoxChildren(prefix, values, width, height, eventCount, metrics)
      : variant === 'compact'
        ? compactBoxChildren(prefix, values, width, height, eventCount, metrics)
        : standardBoxChildren(prefix, values, width, height, eventCount, metrics);

  const group = new Group(children, {
    left: box.left,
    top: box.top,
    scaleX: 1,
    scaleY: 1,
    angle: box.angle,
    originX: 'left',
    originY: 'top',
    subTargetCheck: false,
    interactive: false,
    objectCaching: false,
    lockRotation: true,
    lockScalingFlip: true,
  });

  group.set({
    id: box.id,
    boxKind: 'day-box',
    dayIndex: box.dayIndex,
    eventCount: box.eventCount,
    boxWidth: width,
    boxHeight: height,
    boxFill: box.fill,
    boxDate: box.date,
    boxVariant: variant,
  });
  group.setCoords();
  return group;
}

function standardBoxChildren(
  prefix: string,
  values: BindingValues | undefined,
  width: number,
  height: number,
  eventCount: number,
  metrics: BoxTextMetrics,
): FabricObject[] {
  const children: FabricObject[] = [
    lockedRect(0, 0, width, height, '#21463c', Math.max(10, 22 * metrics.scale)),
    lockedText(boxLabel(`${prefix}_data`, values, 'Data'), metrics.pad, metrics.pad, metrics.date, '#f4ead6', {
      fontWeight: 700,
    }),
    lockedText(
      boxLabel(`${prefix}_semana`, values, 'Dia da semana'),
      metrics.pad,
      metrics.pad + metrics.date + 8 * metrics.scale,
      metrics.week,
      '#e6d7b8',
    ),
    lockedRect(
      metrics.pad,
      metrics.pad + metrics.date + metrics.week + 18 * metrics.scale,
      width - metrics.pad * 2,
      Math.max(1, 1.5 * metrics.scale),
      'rgba(244, 234, 214, 0.35)',
    ),
  ];

  const rowsTop = metrics.pad + metrics.date + metrics.week + 28 * metrics.scale;
  const rowHeight = (height - rowsTop - metrics.pad) / eventCount;
  for (let event = 1; event <= eventCount; event += 1) {
    const top = rowsTop + (event - 1) * rowHeight;
    children.push(...tideRow(prefix, values, event, metrics.pad, top, width, metrics.tide));
  }

  return children;
}

function featuredBoxChildren(
  prefix: string,
  values: BindingValues | undefined,
  width: number,
  height: number,
  eventCount: number,
  metrics: BoxTextMetrics,
): FabricObject[] {
  const astroHeight = metrics.astro * 3 + 48 * metrics.scale;
  const children: FabricObject[] = [
    lockedRect(0, 0, width, height, '#21463c', 28),
    lockedText(boxLabel(`${prefix}_data`, values, 'Data'), metrics.pad, metrics.pad, metrics.date, '#f4ead6', {
      fontWeight: 700,
    }),
    lockedText(
      boxLabel(`${prefix}_semana`, values, 'Dia da semana'),
      metrics.pad,
      metrics.pad + metrics.date + 10 * metrics.scale,
      metrics.week,
      '#e6d7b8',
    ),
    lockedRect(
      metrics.pad,
      metrics.pad + metrics.date + metrics.week + 24 * metrics.scale,
      width - metrics.pad * 2,
      2,
      'rgba(244, 234, 214, 0.35)',
    ),
  ];

  const rowsTop = metrics.pad + metrics.date + metrics.week + 40 * metrics.scale;
  const rowsBottom = height - astroHeight;
  const rowHeight = Math.max(metrics.tide + 8, (rowsBottom - rowsTop) / eventCount);
  for (let event = 1; event <= eventCount; event += 1) {
    const top = rowsTop + (event - 1) * rowHeight;
    children.push(...tideRow(prefix, values, event, metrics.pad, top, width, metrics.tide));
  }

  const astroTop = height - astroHeight + 8 * metrics.scale;
  children.push(
    lockedRect(metrics.pad, astroTop - 12 * metrics.scale, width - metrics.pad * 2, 2, 'rgba(244, 234, 214, 0.28)'),
    lockedText(
      `Nascer do sol  ${boxLabel(`${prefix}_nascer_sol`, values, '—')}`,
      metrics.pad,
      astroTop,
      metrics.astro,
      '#f4ead6',
    ),
    lockedText(
      `Pôr do sol  ${boxLabel(`${prefix}_por_sol`, values, '—')}`,
      width / 2 - 80 * metrics.scale,
      astroTop,
      metrics.astro,
      '#f4ead6',
    ),
    lockedText(
      `Fase lunar  ${boxLabel(`${prefix}_fase_lunar`, values, '—')}`,
      width - metrics.pad,
      astroTop,
      metrics.astro,
      '#e6d7b8',
      { originX: 'right' },
    ),
  );

  return children;
}

function compactBoxChildren(
  prefix: string,
  values: BindingValues | undefined,
  width: number,
  height: number,
  eventCount: number,
  metrics: BoxTextMetrics,
): FabricObject[] {
  const children: FabricObject[] = [
    lockedRect(0, 0, width, height, '#21463c', Math.max(8, 12 * metrics.scale)),
    lockedText(boxLabel(`${prefix}_data`, values, 'Data'), metrics.pad, metrics.pad, metrics.date, '#f4ead6', {
      fontWeight: 700,
    }),
    lockedText(
      boxLabel(`${prefix}_semana`, values, 'Dia'),
      metrics.pad,
      metrics.pad + metrics.date + 2 * metrics.scale,
      metrics.week,
      '#e6d7b8',
    ),
  ];

  const rowsTop = metrics.pad + metrics.date + metrics.week + 6 * metrics.scale;
  const visible = Math.min(eventCount, 4);
  const rowHeight = (height - rowsTop - metrics.pad) / visible;
  for (let event = 1; event <= visible; event += 1) {
    const top = rowsTop + (event - 1) * rowHeight;
    children.push(
      lockedText(boxLabel(`${prefix}_mare_${event}_hora`, values, ''), metrics.pad, top, metrics.tide, '#f4ead6'),
      lockedText(
        boxLabel(`${prefix}_mare_${event}_tipo`, values, ''),
        width - metrics.pad,
        top,
        metrics.tide,
        '#e6d7b8',
        { originX: 'right' },
      ),
    );
  }

  return children;
}

function tideRow(
  prefix: string,
  values: BindingValues | undefined,
  event: number,
  pad: number,
  top: number,
  width: number,
  fontSize: number,
): FabricObject[] {
  return [
    lockedText(boxLabel(`${prefix}_mare_${event}_hora`, values, 'Hora'), pad, top, fontSize, '#f4ead6'),
    lockedText(boxLabel(`${prefix}_mare_${event}_altura`, values, 'Altura'), width / 2, top, fontSize * 0.9, '#d9e2dc', {
      originX: 'center',
    }),
    lockedText(boxLabel(`${prefix}_mare_${event}_tipo`, values, 'Tipo'), width - pad, top, fontSize * 0.9, '#e6d7b8', {
      originX: 'right',
    }),
  ];
}

interface BoxTextMetrics {
  scale: number;
  pad: number;
  date: number;
  week: number;
  tide: number;
  astro: number;
}

function boxTextMetrics(variant: DayBoxVariant, width: number, height: number): BoxTextMetrics {
  const base =
    variant === 'featured'
      ? { width: 1440, height: 656, date: 72, week: 28, tide: 34, astro: 22, pad: 48 }
      : variant === 'compact'
        ? { width: 196, height: 118, date: 16, week: 11, tide: 11, astro: 10, pad: 10 }
        : { width: DAY_BOX_WIDTH, height: DAY_BOX_HEIGHT, date: 36, week: 18, tide: 22, astro: 16, pad: 28 };
  const scale = Math.min(width / base.width, height / base.height);

  return {
    scale,
    pad: base.pad * scale,
    date: base.date * scale,
    week: base.week * scale,
    tide: base.tide * scale,
    astro: base.astro * scale,
  };
}

function dayBoxFromGroup(object: Group): TemplateDayBoxObject {
  const variant = asDayBoxVariant(object.boxVariant);
  return {
    id: object.id ?? crypto.randomUUID(),
    type: 'day-box',
    left: object.left,
    top: object.top,
    scaleX: 1,
    scaleY: 1,
    angle: object.angle,
    dayIndex: object.dayIndex ?? 1,
    date: object.boxDate,
    variant,
    width: Math.max(72, (object.boxWidth ?? DAY_BOX_WIDTH) * (object.scaleX || 1)),
    height: Math.max(72, (object.boxHeight ?? DAY_BOX_HEIGHT) * (object.scaleY || 1)),
    fill: object.boxFill ?? '#21463c',
    eventCount: object.eventCount ?? 4,
    rx: variant === 'compact' ? 12 : 22,
  };
}

function asDayBoxVariant(value: string | undefined): DayBoxVariant {
  if (value === 'featured' || value === 'compact' || value === 'standard') {
    return value;
  }

  return 'standard';
}

function lockedText(
  text: string,
  left: number,
  top: number,
  fontSize: number,
  fill: string,
  extra?: { originX?: 'left' | 'center' | 'right'; fontWeight?: string | number },
): FabricText {
  return new FabricText(text, {
    left,
    top,
    fontSize,
    fill,
    fontFamily: 'Georgia',
    fontWeight: extra?.fontWeight ?? 'normal',
    originX: extra?.originX ?? 'left',
    originY: 'top',
    selectable: false,
    evented: false,
    objectCaching: false,
  });
}

function lockedRect(
  left: number,
  top: number,
  width: number,
  height: number,
  fill: string,
  rx = 0,
): Rect {
  return new Rect({
    left,
    top,
    width,
    height,
    fill,
    rx,
    ry: rx,
    originX: 'left',
    originY: 'top',
    strokeWidth: 0,
    selectable: false,
    evented: false,
    objectCaching: false,
  });
}

function boxLabel(binding: string, values: BindingValues | undefined, fallback: string): string {
  if (!values) {
    return fallback;
  }

  return applyBindings(`{{${binding}}}`, values, '—');
}

function staggeredDayBoxPosition(canvas: Canvas, existingCount: number): { left: number; top: number } {
  const { width, height } = getCanvasMeta(canvas);
  const scale = width / TEMPLATE_CANVAS_WIDTH;
  const boxWidth = DAY_BOX_WIDTH * scale;
  const column = existingCount % 4;
  const row = Math.floor(existingCount / 4);
  return {
    left: Math.min(
      56 * scale + column * (boxWidth + 20 * scale) + row * 12 * scale,
      width - boxWidth - 24 * scale,
    ),
    top: Math.min(196 * scale + row * 24 * scale, height - 140 * scale),
  };
}

function nextAvailableDayIndex(used: number[]): number {
  for (let index = 1; index <= MAX_DAY_BOXES; index += 1) {
    if (!used.includes(index)) {
      return index;
    }
  }

  return MAX_DAY_BOXES;
}

function createTextObject(object: TemplateTextObject, values?: BindingValues): IText {
  return new IText(values ? resolveTemplateText(object, values) : object.text, {
    id: object.id,
    binding: object.binding,
    sourceText: values ? object.text : undefined,
    left: object.left,
    top: object.top,
    scaleX: object.scaleX,
    scaleY: object.scaleY,
    angle: object.angle,
    fontSize: object.fontSize,
    fontFamily: object.fontFamily,
    fill: object.fill,
    objectCaching: false,
  });
}

function createRectObject(object: TemplateRectObject): Rect {
  return new Rect({
    id: object.id,
    left: object.left,
    top: object.top,
    scaleX: object.scaleX,
    scaleY: object.scaleY,
    angle: object.angle,
    width: object.width,
    height: object.height,
    fill: object.fill,
    rx: object.rx ?? 0,
    ry: object.rx ?? 0,
    strokeWidth: 0,
    objectCaching: false,
  });
}

async function createImageObject(object: TemplateImageObject): Promise<FabricImage> {
  const image = await FabricImage.fromURL(object.src, {}, { id: object.id });
  image.set({
    left: object.left,
    top: object.top,
    scaleX: object.scaleX,
    scaleY: object.scaleY,
    angle: object.angle,
  });

  if (object.width !== undefined) {
    image.set({ width: object.width });
  }

  if (object.height !== undefined) {
    image.set({ height: object.height });
  }

  image.setCoords();
  return image;
}

function backgroundToColor(background: string | TFiller | null): string {
  return typeof background === 'string' && background.trim() !== '' ? background : '#0f241f';
}

function toSerializableObject(object: FabricObject): SerializableCanvasObject {
  return {
    id: object.id,
    type: object.type,
    left: object.left,
    top: object.top,
    scaleX: object.scaleX,
    scaleY: object.scaleY,
    angle: object.angle,
    text: 'text' in object && typeof object.text === 'string' ? object.text : undefined,
    sourceText: object.sourceText,
    fontSize:
      'fontSize' in object && typeof object.fontSize === 'number' ? object.fontSize : undefined,
    fontFamily:
      'fontFamily' in object && typeof object.fontFamily === 'string'
        ? object.fontFamily
        : undefined,
    fill: 'fill' in object ? object.fill : undefined,
    width: object.width,
    height: object.height,
    rx: 'rx' in object && typeof object.rx === 'number' ? object.rx : undefined,
    binding: object.binding,
    boxKind: object.boxKind,
    dayIndex: object.dayIndex,
    eventCount: object.eventCount,
    boxFill: object.boxFill,
    boxDate: object.boxDate,
    boxVariant: object.boxVariant,
    date: object.boxDate,
    getSrc: object instanceof FabricImage ? (filtered) => object.getSrc(filtered) : undefined,
  };
}
