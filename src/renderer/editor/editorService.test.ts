import { describe, expect, it } from 'vitest';
import {
  addIsoDays,
  applyBindings,
  buildTideBindings,
  chunkTideDays,
  collectBindingKeys,
  collectTemplateColors,
  createLayoutTemplate,
  createTideTableTemplate,
  daysPerExportCanvas,
  getDisplayScale,
  isPngDataUrl,
  listBindingFieldPresets,
  monthIsoDates,
  parseTemplate,
  splitDaysForTemplate,
  tideImageFilename,
  toTemplateObject,
  validateGeneration,
  withResolvedBindings,
} from '../../shared/types/template';
import { findAlignmentSnaps } from './editorService';
import { computeSunAndMoon } from '../../shared/types/tide';
import type { TidePeriod } from '../../shared/types/tide';

const period: TidePeriod = {
  location: 'PORTO DE CABEDELO (ESTADO DA PARAÍBA)',
  harborId: 'pb01',
  startDate: '2026-08-15',
  endDate: '2026-08-18',
  days: [
    {
      date: '2026-08-15',
      weekday: 'sábado',
      events: [
        { time: '06:02', height: 2.65, type: 'high' },
        { time: '12:10', height: 0.14, type: 'low' },
      ],
    },
    {
      date: '2026-08-16',
      weekday: 'domingo',
      events: [{ time: '07:11', height: 2.4, type: 'high' }],
    },
  ],
};

describe('toTemplateObject', () => {
  it('converte texto do Fabric para o modelo interno com binding', () => {
    expect(
      toTemplateObject({
        id: 'title',
        type: 'i-text',
        left: 80,
        top: 64,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
        text: '{{periodo}}',
        fontSize: 56,
        fontFamily: 'Georgia',
        fill: '#f4ead6',
        binding: 'periodo',
      }),
    ).toMatchObject({
      type: 'text',
      text: '{{periodo}}',
      binding: 'periodo',
    });
  });

  it('converte retângulos do canvas', () => {
    expect(
      toTemplateObject({
        type: 'rect',
        left: 10,
        top: 20,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
        width: 200,
        height: 100,
        fill: '#21463c',
        rx: 18,
      }),
    ).toMatchObject({
      type: 'rect',
      width: 200,
      height: 100,
      fill: '#21463c',
    });
  });

  it('converte a box de dia como um único objeto agrupado', () => {
    expect(
      toTemplateObject({
        id: 'day-box-1',
        type: 'group',
        boxKind: 'day-box',
        left: 56,
        top: 196,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
        width: 342,
        height: 612,
        dayIndex: 2,
        eventCount: 4,
        boxFill: '#21463c',
        boxDate: '2026-08-16',
      }),
    ).toMatchObject({
      type: 'day-box',
      dayIndex: 2,
      eventCount: 4,
      date: '2026-08-16',
      width: 342,
      height: 612,
    });
  });

  it('converte imagem usando getSrc', () => {
    expect(
      toTemplateObject({
        type: 'image',
        left: 10,
        top: 20,
        scaleX: 0.5,
        scaleY: 0.5,
        angle: 0,
        width: 200,
        height: 100,
        getSrc: () => 'data:image/png;base64,abc',
      }),
    ).toMatchObject({
      type: 'image',
      src: 'data:image/png;base64,abc',
      left: 10,
      top: 20,
    });
  });
});

describe('bindings', () => {
  it('substitui placeholders sem ifs específicos por campo', () => {
    expect(applyBindings('Maré {{dia_1_mare_1_hora}}', { dia_1_mare_1_hora: '06:02' })).toBe(
      'Maré 06:02',
    );
  });

  it('aceita espaços, maiúsculas e vários tokens no mesmo texto', () => {
    expect(
      applyBindings('{{ periodo }} · {{LOCAL}} · {{dia_1_mare_1_hora}}', {
        periodo: '15/08/2026 a 16/08/2026',
        local: 'Cabedelo',
        dia_1_mare_1_hora: '06:02',
      }),
    ).toBe('15/08/2026 a 16/08/2026 · Cabedelo · 06:02');
  });

  it('usa traço para chave ausente ou vazia', () => {
    expect(applyBindings('{{ausente}} / {{vazio}}', { vazio: '' })).toBe('— / —');
  });

  it('gera o mapa a partir do período da API', () => {
    const values = buildTideBindings(period);

    expect(values.local).toContain('CABEDELO');
    expect(values.periodo).toBe('15/08/2026 a 16/08/2026');
    expect(values.dia_1_data).toBe('15/08/2026');
    expect(values.dia_1_semana).toBe('Sábado');
    expect(values.dia_1_mare_1_hora).toBe('06:02');
    expect(values.dia_1_mare_1_altura).toBe('2,7');
    expect(values.dia_1_cabecalho).toBe('15 DE AGOSTO | SÁBADO');
    expect(values.periodo_extenso).toBe('MARÉS DE 15 A 16 DE AGOSTO');
    expect(values.dia_2_mare_1_hora).toBe('07:11');
    expect(values.date_20260815_data).toBe('15/08/2026');
    expect(values.date_20260816_mare_1_hora).toBe('07:11');
  });

  it('calcula nascer, pôr do sol e fase lunar para Cabedelo', () => {
    const astro = computeSunAndMoon('2026-08-15', -6.981, -34.834, -3);
    expect(astro.sunrise >= '05:15' && astro.sunrise <= '05:40').toBe(true);
    expect(astro.sunset >= '17:05' && astro.sunset <= '17:35').toBe(true);
    expect(astro.moonPhase.length).toBeGreaterThan(3);
  });

  it('coleta as chaves do template padrão', () => {
    const keys = collectBindingKeys(createTideTableTemplate());
    expect(keys).toEqual(
      expect.arrayContaining([
        'periodo_extenso',
        'local',
        'dia_1_data',
        'dia_1_cabecalho',
        'dia_4_mare_4_hora',
      ]),
    );
    expect(keys).not.toContain('dia_7_mare_4_hora');
  });

  it('preenche logo, período, quatro dias e localização com o TidePeriod', () => {
    const template = createTideTableTemplate();
    const values = buildTideBindings(period);
    const resolved = withResolvedBindings(template, values);
    const periodText = resolved.objects.find((object) => object.id === 'period');
    const porto = resolved.objects.find((object) => object.id === 'porto-1');

    expect(template.width).toBe(1536);
    expect(template.height).toBe(864);
    expect(template.objects.some((object) => object.id === 'logo')).toBe(true);
    expect(template.objects.some((object) => object.id === 'title')).toBe(true);
    expect(template.objects.filter((object) => object.type === 'day-box')).toHaveLength(4);
    expect(periodText?.type === 'text' ? periodText.text : '').toBe('MARÉS DE 15 A 16 DE AGOSTO');
    expect(porto?.type === 'text' ? porto.text : '').toBe('PORTO DE CABEDELO - PB');
    expect(values.dia_1_mare_1_hora).toBe('06:02');
    expect(values.dia_1_mare_1_altura).toBe('2,7');
  });

  it('libera a geração quando API, dados, template, datas e canvas estão ok', () => {
    const template = createTideTableTemplate();
    const validation = validateGeneration({
      location: {
        harborId: 'pb01',
        harborName: 'PORTO DE CABEDELO (ESTADO DA PARAÍBA)',
        state: 'PB',
      },
      result: {
        period,
        source: 'api',
        fetchedAt: '2026-08-15T12:00:00.000Z',
      },
      template,
      startDate: period.startDate,
      endDate: period.endDate,
    });

    expect(validation.ok).toBe(true);
    expect(validation.checks.map((check) => check.id)).toEqual([
      'api',
      'data',
      'template',
      'dates',
      'complete',
      'canvas',
    ]);
    expect(validation.checks.every((check) => check.ok)).toBe(true);
  });

  it('impede a geração quando um dia da box não tem horários válidos', () => {
    const template = createTideTableTemplate();
    const validation = validateGeneration({
      location: {
        harborId: 'pb01',
        harborName: 'PORTO DE CABEDELO (ESTADO DA PARAÍBA)',
        state: 'PB',
      },
      result: {
        period: {
          ...period,
          days: [
            period.days[0],
            { date: '2026-08-16', weekday: 'domingo', events: [] },
            { date: '2026-08-17', weekday: 'segunda-feira', events: [{ time: '07:00', height: 2.1, type: 'high' }] },
            { date: '2026-08-18', weekday: 'terça-feira', events: [{ time: '08:00', height: 2.0, type: 'high' }] },
          ],
        },
        source: 'api',
        fetchedAt: '2026-08-15T12:00:00.000Z',
      },
      template,
      startDate: period.startDate,
      endDate: period.endDate,
    });

    expect(validation.ok).toBe(false);
    expect(validation.errors.join('\n')).toContain('16/08/2026');
    expect(validation.errors.join('\n')).toContain('Esperados 4 eventos');
    expect(validation.errors.join('\n')).toContain('Recebidos 0 eventos');
  });

  it('reconhece um PNG data URL válido', () => {
    expect(isPngDataUrl('data:image/png;base64,aaaa')).toBe(false);
    expect(isPngDataUrl(`data:image/png;base64,${'a'.repeat(200)}`)).toBe(true);
  });

  it('resolve textos sem alterar o template original', () => {
    const template = parseTemplate({
      version: 1,
      name: 'Teste',
      width: 1536,
      height: 864,
      background: '#0f241f',
      objects: [
        {
          id: 'hora',
          type: 'text',
          left: 10,
          top: 10,
          scaleX: 1,
          scaleY: 1,
          angle: 0,
          text: '{{periodo}}',
          fontSize: 24,
          fontFamily: 'Georgia',
          fill: '#ffffff',
          binding: 'periodo',
        },
      ],
    });
    const original = template.objects[0];
    const resolved = withResolvedBindings(template, buildTideBindings(period));
    const resolvedText = resolved.objects[0];

    expect(original && original.type === 'text' ? original.text : '').toBe('{{periodo}}');
    expect(resolvedText && resolvedText.type === 'text' ? resolvedText.text : '').toBe(
      '15/08/2026 a 16/08/2026',
    );
  });

  it('preserva o placeholder ao serializar um texto já resolvido no canvas', () => {
    expect(
      toTemplateObject({
        id: 'period',
        type: 'i-text',
        left: 56,
        top: 114,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
        text: '15/08/2026 a 16/08/2026',
        sourceText: '{{periodo}}',
        fontSize: 22,
        fontFamily: 'Georgia',
        fill: '#d9e2dc',
        binding: 'periodo',
      }),
    ).toMatchObject({
      type: 'text',
      text: '{{periodo}}',
      binding: 'periodo',
    });
  });
});

describe('export helpers', () => {
  it('nomeia o PNG pelo dia', () => {
    expect(tideImageFilename('2026-08-15')).toBe('mare-15-08-2026.png');
  });

  it('agrupa os dias em telas de 4', () => {
    expect(chunkTideDays(period.days, 4)).toHaveLength(1);
    expect(chunkTideDays([...period.days, ...period.days, ...period.days], 4)[0]).toHaveLength(4);
  });

  it('avança datas sem usar fuso UTC', () => {
    expect(addIsoDays('2026-08-31', 1)).toBe('2026-09-01');
  });

  it('monta o layout de um dia, quatro dias, da semana e do mês nas medidas do canvas', () => {
    const day = createLayoutTemplate('day', ['2026-08-15']);
    const tv = createLayoutTemplate('tv');
    const week = createLayoutTemplate('week');
    const month = createLayoutTemplate('month', monthIsoDates('2026-08-15'));

    expect(day.objects.filter((object) => object.type === 'day-box')).toHaveLength(1);
    expect(day.objects.some((object) => object.type === 'day-box' && object.variant === 'featured')).toBe(
      true,
    );
    expect(tv.width).toBe(1536);
    expect(tv.height).toBe(864);
    expect(tv.objects.filter((object) => object.type === 'day-box')).toHaveLength(4);
    expect(tv.objects.some((object) => object.id === 'logo')).toBe(true);
    expect(tv.objects.some((object) => object.id === 'title')).toBe(true);
    expect(tv.objects.some((object) => object.id === 'hotel-sub')).toBe(true);
    expect(tv.objects.some((object) => object.id === 'corner-tl')).toBe(true);
    expect(tv.objects.some((object) => object.id === 'footer-note')).toBe(true);
    expect(
      tv.objects.some((object) => object.type === 'text' && 'binding' in object && object.binding === 'periodo_extenso'),
    ).toBe(true);
    expect(tv.background).toBe('#FAF6F0');
    expect(week.objects.filter((object) => object.type === 'day-box')).toHaveLength(7);
    expect(month.objects.filter((object) => object.type === 'day-box')).toHaveLength(31);
    expect(
      month.objects.some((object) => object.type === 'day-box' && object.date === '2026-08-18'),
    ).toBe(true);
  });

  it('exporta uma única tela quando as boxes têm data fixa', () => {
    const template = parseTemplate({
      version: 1,
      width: 1536,
      height: 864,
      background: '#0f241f',
      objects: [
        {
          id: 'day-box-1',
          type: 'day-box',
          left: 56,
          top: 196,
          scaleX: 1,
          scaleY: 1,
          angle: 0,
          dayIndex: 1,
          date: '2026-08-16',
          width: 342,
          height: 612,
          fill: '#21463c',
          eventCount: 4,
          rx: 22,
        },
      ],
    });

    expect(daysPerExportCanvas(template)).toBe(1);
    expect(splitDaysForTemplate(template, period.days)).toHaveLength(1);
    expect(splitDaysForTemplate(template, period.days)[0]).toHaveLength(2);
  });
});

describe('getDisplayScale', () => {
  it('reduz o canvas visualmente sem alterar a resolução lógica mínima', () => {
    expect(getDisplayScale(768)).toBe(0.5);
    expect(getDisplayScale(1536)).toBe(1);
    expect(getDisplayScale(200)).toBe(0.35);
    expect(getDisplayScale(960, 1920)).toBe(0.5);
  });
});

describe('findAlignmentSnaps', () => {
  it('encaixa o centro do objeto no centro do canvas', () => {
    const snap = findAlignmentSnaps(
      { left: 750, right: 770, top: 400, bottom: 500 },
      [],
      { width: 1536, height: 864 },
      10,
    );

    expect(snap.dx).toBe(-2);
    expect(snap.guides).toContainEqual({ axis: 'x', position: 768 });
  });

  it('alinha a borda com outro objeto próximo', () => {
    const snap = findAlignmentSnaps(
      { left: 204, right: 304, top: 46, bottom: 146 },
      [{ left: 400, right: 500, top: 40, bottom: 140 }],
      { width: 1536, height: 864 },
      8,
    );

    expect(snap.dx).toBe(0);
    expect(snap.dy).toBe(-6);
    expect(snap.guides).toContainEqual({ axis: 'y', position: 40 });
  });
  it('lista campos individuais de binding para o editor', () => {
    const fields = listBindingFieldPresets(4, 1);
    expect(fields.map((field) => field.key)).toEqual(
      expect.arrayContaining([
        'periodo',
        'local',
        'dia_1_data',
        'dia_1_mare_1_hora',
        'dia_4_mare_1_altura',
      ]),
    );
  });

  it('coleta as cores usadas no template', () => {
    const colors = collectTemplateColors(createTideTableTemplate());
    expect(colors).toEqual(expect.arrayContaining(['#FAF6F0', '#D0672D', '#5FA2A9', '#1B2321']));
  });

  it('serializa e recarrega um traço de pincel', () => {
    const template = parseTemplate({
      version: 1,
      name: 'Traço',
      width: 1536,
      height: 864,
      background: '#FAF6F0',
      objects: [
        {
          id: 'stroke-1',
          type: 'path',
          left: 100,
          top: 120,
          scaleX: 1,
          scaleY: 1,
          angle: 0,
          path: 'M 0 0 L 40 20',
          fill: 'transparent',
          stroke: '#1B2321',
          strokeWidth: 4,
        },
      ],
    });

    expect(template.objects[0]).toMatchObject({
      type: 'path',
      stroke: '#1B2321',
      strokeWidth: 4,
    });
  });
});

describe('parseTemplate', () => {
  it('aceita o layout padrão da tábua', () => {
    const template = parseTemplate(createTideTableTemplate());
    expect(template.width).toBe(1536);
    expect(template.background).toBe('#FAF6F0');
    expect(template.objects.filter((object) => object.type === 'day-box')).toHaveLength(4);
    expect(template.objects.filter((object) => object.id.startsWith('wave-'))).toHaveLength(4);
    expect(template.objects.filter((object) => object.id.startsWith('porto-'))).toHaveLength(4);
    expect(template.objects.some((object) => object.id === 'corner-bl')).toBe(false);
    expect(template.objects.some((object) => object.type === 'day-box' && object.height <= 320)).toBe(true);
    expect(
      template.objects.some(
        (object) => object.type === 'text' && 'binding' in object && object.binding === 'periodo_extenso',
      ),
    ).toBe(true);
  });

  it('migra o layout antigo de textos soltos para boxes de dia', () => {
    const template = parseTemplate({
      version: 1,
      width: 1536,
      height: 864,
      background: '#0f241f',
      objects: [
        {
          id: 'period',
          type: 'text',
          left: 56,
          top: 124,
          scaleX: 1,
          scaleY: 1,
          angle: 0,
          text: '{{periodo}}',
          fontSize: 24,
          fontFamily: 'Georgia',
          fill: '#d9e2dc',
          binding: 'periodo',
        },
        {
          id: 'day-card-1',
          type: 'rect',
          left: 56,
          top: 196,
          scaleX: 1,
          scaleY: 1,
          angle: 0,
          width: 342,
          height: 612,
          fill: '#21463c',
          rx: 22,
        },
        {
          id: 'dia-1-data',
          type: 'text',
          left: 80,
          top: 220,
          scaleX: 1,
          scaleY: 1,
          angle: 0,
          text: '{{dia_1_data}}',
          fontSize: 32,
          fontFamily: 'Georgia',
          fill: '#f4ead6',
          binding: 'dia_1_data',
        },
      ],
    });

    expect(template.objects.some((object) => object.id === 'day-card-1')).toBe(false);
    expect(template.objects.filter((object) => object.type === 'day-box')).toHaveLength(4);
    expect(
      template.objects.some(
        (object) => object.type === 'text' && 'binding' in object && object.binding === 'periodo',
      ),
    ).toBe(true);
  });
});
