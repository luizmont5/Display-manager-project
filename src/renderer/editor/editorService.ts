import {
  Canvas,
  FabricImage,
  FabricObject,
  FabricText,
  FixedLayout,
  Group,
  IText,
  LayoutManager,
  Path,
  PencilBrush,
  Rect,
  Shadow,
  type TFiller,
} from 'fabric';
import {
  applyBindings,
  BRAND_CREAM,
  BRAND_INK,
  BRAND_ORANGE,
  BRAND_TEAL,
  BRAND_WHITE,
  DAY_BOX_HEIGHT,
  DAY_BOX_WIDTH,
  FONT_DISPLAY,
  FONT_UI,
  NINIVE_LOGO_SRC,
  NINIVE_WAVE_SRC,
  dayBoxPrefix,
  getDisplayScale,
  addIsoDays,
  MAX_DAY_BOXES,
  normalizeHexColor,
  parseTemplate,
  resolveTemplateText,
  TEMPLATE_CANVAS_HEIGHT,
  TEMPLATE_CANVAS_WIDTH,
  TEMPLATE_COLOR_PALETTE,
  toTemplateObject,
  type DayBoxVariant,
  type SerializableCanvasObject,
  type BindingValues,
  type Template,
  type TemplateDayBoxObject,
  type TemplateImageObject,
  type TemplateObject,
  type TemplatePathObject,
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
    backgroundColor: BRAND_CREAM,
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
  await ensureBrandFonts();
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
  options?: {
    binding?: string;
    left?: number;
    top?: number;
    fontFamily?: string;
    fill?: string;
    fontSize?: number;
  },
): IText {
  const object = new IText(text, {
    id: crypto.randomUUID(),
    binding: options?.binding,
    left: options?.left ?? 120,
    top: options?.top ?? 180,
    fontSize: options?.fontSize ?? 32,
    fontFamily: options?.fontFamily ?? FONT_DISPLAY,
    fill: options?.fill ?? BRAND_INK,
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
    fill: BRAND_WHITE,
    eventCount: options.eventCount ?? 4,
    rx: 16,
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
  options?: { startDate?: string; dates?: string[]; values?: BindingValues },
): number {
  const available = MAX_DAY_BOXES - usedDayIndexes(canvas).length;
  const toAdd = Math.min(Math.max(0, Math.floor(count)), available);
  if (toAdd === 0) {
    throw new Error(`O template já possui ${MAX_DAY_BOXES} boxes de dia.`);
  }

  let last: Group | null = null;
  for (let index = 0; index < toAdd; index += 1) {
    const used = usedDayIndexes(canvas);
    const explicitDate = options?.dates?.[index];
    const date =
      explicitDate ||
      (options?.startDate ? addIsoDays(options.startDate, index) : undefined);
    last = addDayBox(
      canvas,
      {
        dayIndex: nextAvailableDayIndex(used),
        date,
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

export async function addImageFromUrl(
  canvas: Canvas,
  src: string,
  options?: { left?: number; top?: number; width?: number; height?: number },
): Promise<FabricImage> {
  const image = await FabricImage.fromURL(src, {}, { id: crypto.randomUUID() });
  const { width, height } = getCanvasMeta(canvas);

  if (options?.width !== undefined) {
    image.scaleToWidth(options.width);
    if (options.height !== undefined && image.getScaledHeight() > options.height) {
      image.scaleToHeight(options.height);
    }
  } else {
    const maxWidth = width * 0.45;
    const maxHeight = height * 0.45;
    if (image.width > maxWidth || image.height > maxHeight) {
      image.scaleToWidth(maxWidth);
      if (image.getScaledHeight() > maxHeight) {
        image.scaleToHeight(maxHeight);
      }
    }
  }

  image.set({
    left: options?.left ?? Math.round(width / 2 - image.getScaledWidth() / 2),
    top: options?.top ?? Math.round(height / 2 - image.getScaledHeight() / 2),
  });
  image.setCoords();
  canvas.add(image);
  canvas.setActiveObject(image);
  canvas.requestRenderAll();
  return image;
}

export async function addLogo(canvas: Canvas): Promise<FabricImage> {
  const { width } = getCanvasMeta(canvas);
  return addImageFromUrl(canvas, NINIVE_LOGO_SRC, {
    left: Math.round(width / 2 - 24),
    top: 40,
    width: 48,
    height: 32,
  });
}

export async function addWaveMark(canvas: Canvas): Promise<FabricImage> {
  const { width, height } = getCanvasMeta(canvas);
  return addImageFromUrl(canvas, NINIVE_WAVE_SRC, {
    left: Math.round(width / 2 - 20),
    top: Math.round(height * 0.72),
    width: 40,
    height: 16,
  });
}

export type EditorToolMode = 'select' | 'brush' | 'eyedropper';

export function setEditorToolMode(canvas: Canvas, mode: EditorToolMode): void {
  const drawing = mode === 'brush';
  canvas.isDrawingMode = drawing;
  canvas.selection = mode === 'select';
  canvas.defaultCursor = mode === 'brush' ? 'crosshair' : mode === 'eyedropper' ? 'copy' : 'default';
  canvas.forEachObject((object) => {
    object.selectable = mode === 'select';
    object.evented = mode === 'select';
  });
  if (drawing) {
    ensurePencilBrush(canvas);
  }
  canvas.discardActiveObject();
  canvas.requestRenderAll();
}

export function configureBrush(
  canvas: Canvas,
  options: { color?: string; width?: number },
): void {
  const brush = ensurePencilBrush(canvas);
  if (options.color !== undefined) {
    brush.color = options.color;
  }
  if (options.width !== undefined) {
    brush.width = Math.max(1, Math.min(64, options.width));
  }
}

export function sampleCanvasColor(canvas: Canvas, clientX: number, clientY: number): string | null {
  const element = canvas.lowerCanvasEl;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }

  const x = Math.floor(((clientX - rect.left) / rect.width) * element.width);
  const y = Math.floor(((clientY - rect.top) / rect.height) * element.height);
  if (x < 0 || y < 0 || x >= element.width || y >= element.height) {
    return null;
  }

  const ctx = element.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return null;
  }

  const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
  return rgbToHex(r, g, b);
}

export function cropSelectedImage(
  canvas: Canvas,
  insetPercent: number,
): boolean {
  const active = canvas.getActiveObject();
  if (!(active instanceof FabricImage)) {
    return false;
  }

  const inset = Math.max(0, Math.min(40, insetPercent)) / 100;
  const naturalWidth = active.width || 1;
  const naturalHeight = active.height || 1;
  const cropX = naturalWidth * inset;
  const cropY = naturalHeight * inset;
  const cropWidth = naturalWidth * (1 - inset * 2);
  const cropHeight = naturalHeight * (1 - inset * 2);

  active.set({
    cropX,
    cropY,
    width: cropWidth,
    height: cropHeight,
  });
  active.setCoords();
  canvas.requestRenderAll();
  return true;
}

export function collectCanvasPalette(canvas: Canvas, template?: Template): string[] {
  const colors = new Set<string>(TEMPLATE_COLOR_PALETTE.map((color) => color.toUpperCase()));
  colors.add(normalizeHexColor(backgroundToColor(canvas.backgroundColor)));
  if (template) {
    for (const color of collectTemplateColorsFromObjects(template.objects)) {
      colors.add(color);
    }
  }

  for (const object of canvas.getObjects()) {
    if (typeof object.fill === 'string' && object.fill !== 'transparent') {
      colors.add(normalizeHexColor(object.fill));
    }
    if ('stroke' in object && typeof object.stroke === 'string' && object.stroke !== '') {
      colors.add(normalizeHexColor(object.stroke));
    }
  }

  return [...colors].filter((color) => /^#[0-9A-F]{6}$/.test(color));
}

function ensurePencilBrush(canvas: Canvas): PencilBrush {
  if (!(canvas.freeDrawingBrush instanceof PencilBrush)) {
    canvas.freeDrawingBrush = new PencilBrush(canvas);
  }
  const brush = canvas.freeDrawingBrush as PencilBrush;
  brush.color = brush.color || BRAND_INK;
  brush.width = brush.width || 4;
  return brush;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (value: number) => value.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function collectTemplateColorsFromObjects(objects: TemplateObject[]): string[] {
  const colors: string[] = [];
  for (const object of objects) {
    if (object.type === 'text' || object.type === 'rect' || object.type === 'day-box') {
      colors.push(normalizeHexColor(object.fill));
    }
    if (object.type === 'path') {
      if (object.fill && object.fill !== 'transparent') {
        colors.push(normalizeHexColor(object.fill));
      }
      colors.push(normalizeHexColor(object.stroke));
    }
  }
  return colors;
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
  patch: { text?: string; fontSize?: number; fill?: string; binding?: string; fontFamily?: string },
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

  if (patch.fontFamily !== undefined) {
    active.set('fontFamily', patch.fontFamily);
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

  if (object instanceof Path) {
    return {
      id: object.id ?? crypto.randomUUID(),
      type: 'path',
      left: object.left,
      top: object.top,
      scaleX: object.scaleX,
      scaleY: object.scaleY,
      angle: object.angle,
      path: pathDataToString(object.path),
      fill: typeof object.fill === 'string' ? object.fill : 'transparent',
      stroke: typeof object.stroke === 'string' ? object.stroke : BRAND_INK,
      strokeWidth: object.strokeWidth ?? 2,
    };
  }

  return toTemplateObject(toSerializableObject(object));
}

async function createFabricObject(
  object: TemplateObject,
  values?: BindingValues,
): Promise<IText | FabricImage | Rect | Group | Path> {
  if (object.type === 'text') {
    return createTextObject(object, values);
  }

  if (object.type === 'rect') {
    return createRectObject(object);
  }

  if (object.type === 'day-box') {
    return createDayBoxGroup(object, values);
  }

  if (object.type === 'path') {
    return createPathObject(object);
  }

  return createImageObject(object);
}

function createPathObject(object: TemplatePathObject): Path {
  const path = new Path(object.path, {
    id: object.id,
    left: object.left,
    top: object.top,
    scaleX: object.scaleX,
    scaleY: object.scaleY,
    angle: object.angle,
    fill: object.fill,
    stroke: object.stroke,
    strokeWidth: object.strokeWidth,
    strokeLineCap: 'round',
    strokeLineJoin: 'round',
    objectCaching: false,
  });
  path.setCoords();
  return path;
}

function pathDataToString(path: Path['path'] | undefined): string {
  if (!path || path.length === 0) {
    return '';
  }

  return path
    .map((segment) => {
      const [command, ...values] = segment;
      return `${command}${values.join(' ')}`.trim();
    })
    .join(' ');
}

function createDayBoxGroup(box: TemplateDayBoxObject, values?: BindingValues): Group {
  const variant = asDayBoxVariant(box.variant);
  const width = box.width;
  const height = box.height;
  const eventCount = box.eventCount;
  const prefix = dayBoxPrefix(box.dayIndex, box.date);
  const metrics = boxTextMetrics(variant, width, height);
  const radius = box.rx ?? (variant === 'compact' ? 10 : 16);
  const children: FabricObject[] =
    variant === 'featured'
      ? featuredBoxChildren(prefix, values, width, height, eventCount, metrics, box.fill, radius)
      : variant === 'compact'
        ? compactBoxChildren(prefix, values, width, height, eventCount, metrics, box.fill, radius)
        : standardBoxChildren(prefix, values, width, height, eventCount, metrics, box.fill, radius);

  const clip = new Rect({
    width,
    height,
    rx: radius,
    ry: radius,
    originX: 'center',
    originY: 'center',
    absolutePositioned: false,
  });

  const group = new Group(children, {
    layoutManager: new LayoutManager(new FixedLayout()),
    left: box.left,
    top: box.top,
    width,
    height,
    scaleX: 1,
    scaleY: 1,
    angle: box.angle,
    originX: 'left',
    originY: 'top',
    clipPath: clip,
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
  group.set(
    'shadow',
    new Shadow({
      color: 'rgba(27, 35, 33, 0.06)',
      blur: 16,
      offsetY: 8,
      offsetX: 0,
    }),
  );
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
  fill: string,
  radius: number,
): FabricObject[] {
  const headerHeight = Math.max(36, height * (42 / 237));
  const labelHeight = Math.max(24, height * (32 / 237));
  const rowGap = Math.max(1, height * (1 / 237));
  const rowsTop = headerHeight + labelHeight;
  const rowHeight = (height - rowsTop - rowGap * Math.max(0, eventCount - 1)) / eventCount;
  const headerFont = Math.max(11, metrics.week);
  const labelFont = Math.max(10, metrics.tide * 0.67);
  const rowFont = Math.max(13, metrics.tide);
  const children: FabricObject[] = [
    lockedRect(0, 0, width, height, fill, radius),
    lockedRect(0, 0, width, headerHeight, BRAND_ORANGE),
    lockedText(boxLabel(`${prefix}_cabecalho`, values, 'DATA | DIA'), width / 2, headerHeight / 2, headerFont, '#ffffff', {
      originX: 'center',
      originY: 'center',
      fontFamily: FONT_UI,
      fontWeight: 700,
    }),
    lockedRect(0, headerHeight, width, labelHeight, fill),
    lockedText('HORA', width * 0.25, headerHeight + labelHeight / 2, labelFont, BRAND_INK, {
      originX: 'center',
      originY: 'center',
      fontFamily: FONT_UI,
      fontWeight: 700,
      opacity: 0.8,
    }),
    lockedText('ALTURA (m)', width * 0.75, headerHeight + labelHeight / 2, labelFont, BRAND_INK, {
      originX: 'center',
      originY: 'center',
      fontFamily: FONT_UI,
      fontWeight: 700,
      opacity: 0.8,
    }),
  ];

  for (let event = 1; event <= eventCount; event += 1) {
    const top = rowsTop + (event - 1) * (rowHeight + rowGap);
    children.push(...tideRow(prefix, values, event, top, width, rowFont, rowHeight));
    if (event < eventCount) {
      children.push(lockedRect(0, top + rowHeight, width, rowGap, fill));
    }
  }

  children.push(
    lockedRect(0, 0, width, height, 'transparent', radius, {
      stroke: BRAND_TEAL,
      strokeWidth: 1.5,
    }),
  );

  return children;
}

function featuredBoxChildren(
  prefix: string,
  values: BindingValues | undefined,
  width: number,
  height: number,
  eventCount: number,
  metrics: BoxTextMetrics,
  fill: string,
  radius: number,
): FabricObject[] {
  return standardBoxChildren(prefix, values, width, height, eventCount, metrics, fill, radius);
}

function compactBoxChildren(
  prefix: string,
  values: BindingValues | undefined,
  width: number,
  height: number,
  eventCount: number,
  metrics: BoxTextMetrics,
  fill: string,
  radius: number,
): FabricObject[] {
  return standardBoxChildren(prefix, values, width, height, Math.min(eventCount, 4), metrics, fill, radius);
}

function tideRow(
  prefix: string,
  values: BindingValues | undefined,
  event: number,
  top: number,
  width: number,
  fontSize: number,
  rowHeight: number,
): FabricObject[] {
  const hora = boxLabel(`${prefix}_mare_${event}_hora`, values, '—');
  const altura = boxLabel(`${prefix}_mare_${event}_altura`, values, '—');
  const tipo = boxLabel(`${prefix}_mare_${event}_tipo`, values, '');
  const empty = Boolean(values) && (hora === '—' || hora === '');
  const isHigh = tipo === 'Alta' || (tipo !== 'Baixa' && event % 2 === 1);
  const fill = empty ? BRAND_WHITE : isHigh ? BRAND_TEAL : BRAND_ORANGE;
  const textFill = empty ? 'transparent' : '#ffffff';

  return [
    lockedRect(0, top, width, rowHeight, fill),
    lockedText(hora, width * 0.25, top + rowHeight / 2, fontSize, textFill, {
      originX: 'center',
      originY: 'center',
      fontFamily: FONT_UI,
      fontWeight: 600,
    }),
    lockedText(altura, width * 0.75, top + rowHeight / 2, fontSize, textFill, {
      originX: 'center',
      originY: 'center',
      fontFamily: FONT_UI,
      fontWeight: 600,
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
      ? { width: 1272, height: DAY_BOX_HEIGHT, date: 22, week: 16, tide: 20, astro: 14, pad: 16 }
      : variant === 'compact'
        ? { width: 196, height: 118, date: 16, week: 11, tide: 11, astro: 10, pad: 10 }
        : { width: DAY_BOX_WIDTH, height: DAY_BOX_HEIGHT, date: 16, week: 14, tide: 18, astro: 12, pad: 16 };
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
    fill: object.boxFill ?? BRAND_WHITE,
    eventCount: object.eventCount ?? 4,
    rx: variant === 'compact' ? 10 : 16,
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
  extra?: {
    originX?: 'left' | 'center' | 'right';
    originY?: 'top' | 'center';
    fontWeight?: string | number;
    fontFamily?: string;
    opacity?: number;
  },
): FabricText {
  return new FabricText(text, {
    left,
    top,
    fontSize,
    fill,
    fontFamily: extra?.fontFamily ?? FONT_UI,
    fontWeight: extra?.fontWeight ?? 'normal',
    originX: extra?.originX ?? 'left',
    originY: extra?.originY ?? 'top',
    opacity: extra?.opacity ?? 1,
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
  extra?: { stroke?: string; strokeWidth?: number },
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
    stroke: extra?.stroke,
    strokeWidth: extra?.strokeWidth ?? 0,
    strokeUniform: true,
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
    originX: object.originX ?? 'left',
    fontWeight: object.fontWeight ?? 'normal',
    charSpacing: object.charSpacing,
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

async function ensureBrandFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) {
    return;
  }

  await Promise.all([
    document.fonts.load(`400 36px "${FONT_DISPLAY}"`),
    document.fonts.load(`700 52px "${FONT_DISPLAY}"`),
    document.fonts.load(`600 18px "${FONT_UI}"`),
    document.fonts.load(`700 14px "${FONT_UI}"`),
  ]).catch(() => undefined);
  await document.fonts.ready.catch(() => undefined);
}

function backgroundToColor(background: string | TFiller | null): string {
  return typeof background === 'string' && background.trim() !== '' ? background : BRAND_CREAM;
}

function textStyleValue(object: FabricObject, key: 'fontWeight' | 'charSpacing'): string | number | undefined {
  if (!(key in object)) {
    return undefined;
  }

  const value = (object as unknown as Record<string, unknown>)[key];
  if (typeof value === 'string' || typeof value === 'number') {
    return value;
  }

  return undefined;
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
    originX:
      object.originX === 'left' || object.originX === 'center' || object.originX === 'right'
        ? object.originX
        : undefined,
    fontWeight: textStyleValue(object, 'fontWeight'),
    charSpacing:
      'charSpacing' in object && typeof object.charSpacing === 'number' ? object.charSpacing : undefined,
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
    path: object instanceof Path ? pathDataToString(object.path) : undefined,
    stroke:
      'stroke' in object && typeof object.stroke === 'string' ? object.stroke : undefined,
    strokeWidth:
      'strokeWidth' in object && typeof object.strokeWidth === 'number'
        ? object.strokeWidth
        : undefined,
    getSrc: object instanceof FabricImage ? (filtered) => object.getSrc(filtered) : undefined,
  };
}
