import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import harborFixture from '../../../tests/fixtures/harbor-names-pb.json';
import tideFixture from '../../../tests/fixtures/tide-api-response.json';
import { TideError } from '../../shared/types/tide';
import { normalizeTabuaMareResponse, TabuaMareApiProvider, TideService } from './tideService';

const CABEDELO_DATES = [
  new Date(2026, 7, 15),
  new Date(2026, 7, 16),
  new Date(2026, 7, 17),
  new Date(2026, 7, 18),
];

function jsonResponse(status: number, body: unknown, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

function tideEnvelope(
  year: number,
  month: number,
  days: Array<{ day: number; hours: Array<{ hour: string; level: number }> }>,
) {
  return {
    data: [
      {
        id: 'pb01',
        year,
        harbor_name: 'PORTO DE CABEDELO (ESTADO DA PARAÍBA)',
        mean_level: 1.34,
        months: [{ month, days }],
      },
    ],
    total: 1,
  };
}

function createProvider(fetchFn: typeof fetch, timeoutMs = 10_000) {
  return new TabuaMareApiProvider({
    baseUrl: 'https://tabuamare.api.br/api/v2',
    timeoutMs,
    fetchFn,
    sleep: async () => undefined,
  });
}

describe('normalizeTabuaMareResponse', () => {
  it('converte uma resposta real, remove o dia duplicado e classifica as marés', () => {
    const days = normalizeTabuaMareResponse(tideFixture);

    expect(days.map((day) => day.date)).toEqual([
      '2026-08-15',
      '2026-08-16',
      '2026-08-17',
      '2026-08-18',
    ]);
    expect(days[0]?.events[0]).toEqual({ time: '06:02', height: 2.65, type: 'high' });
    expect(days[0]?.events[1]).toEqual({ time: '12:10', height: 0.14, type: 'low' });
    expect(days[1]?.events).toHaveLength(4);
    expect(days[0]?.weekday).toBe('sábado');
  });

  it('rejeita payload sem dados de maré', () => {
    expect(() => normalizeTabuaMareResponse({ data: [], total: 0 })).toThrow(TideError);
  });
});

describe('TabuaMareApiProvider', () => {
  it('consulta o período e devolve o modelo interno', async () => {
    const fetchFn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/tabua-mare/pb01/8/')) {
        return jsonResponse(200, tideFixture);
      }

      throw new Error(`URL inesperada: ${url}`);
    });

    const days = await createProvider(fetchFn).getTides('pb01', CABEDELO_DATES);

    expect(days).toHaveLength(4);
    expect(fetchFn).toHaveBeenCalledOnce();
    expect(String(fetchFn.mock.calls[0]?.[0])).toContain(
      `/tabua-mare/pb01/8/${encodeURIComponent('[15,16,17,18]')}`,
    );
  });

  it('descobre o Porto de Cabedelo pelo nome retornado pela API', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse(200, harborFixture));
    const location = await createProvider(fetchFn).resolveHarbor('pb', 'Cabedelo');

    expect(location).toEqual({
      harborId: 'pb01',
      harborName: 'PORTO DE CABEDELO (ESTADO DA PARAÍBA)',
      state: 'pb',
      year: 2026,
    });
  });

  it('mapeia erro HTTP 400', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      jsonResponse(400, {
        data: [],
        total: 0,
        error: {
          code: 400,
          message: 'error: Nenhum dado de porto encontrado para o ID especificado',
        },
      }),
    );

    await expect(createProvider(fetchFn).getTides('invalid', CABEDELO_DATES)).rejects.toMatchObject(
      {
        code: 'BAD_REQUEST',
      },
    );
  });

  it('faz uma nova tentativa após 429 e depois sucede', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          429,
          { data: [], error: { code: 429, message: 'rate limit' } },
          { 'Retry-After': '1' },
        ),
      )
      .mockResolvedValueOnce(jsonResponse(200, tideFixture));

    const days = await createProvider(fetchFn).getTides('pb01', CABEDELO_DATES);
    expect(days).toHaveLength(4);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('falha após retry de erro 500', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      jsonResponse(500, { data: [], error: { code: 500, message: 'falha interna' } }),
    );

    await expect(createProvider(fetchFn).getTides('pb01', CABEDELO_DATES)).rejects.toMatchObject({
      code: 'SERVER_ERROR',
    });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('trata timeout', async () => {
    const fetchFn: typeof fetch = (_input, init) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('Aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });

    await expect(
      createProvider(fetchFn, 20).getTides('pb01', CABEDELO_DATES),
    ).rejects.toMatchObject({
      code: 'TIMEOUT',
    });
  });

  it('trata erro de rede', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new TypeError('fetch failed');
    });

    await expect(createProvider(fetchFn).getTides('pb01', CABEDELO_DATES)).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
  });

  it('rejeita resposta 200 sem array data', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse(200, { total: 1 }));

    await expect(createProvider(fetchFn).getTides('pb01', CABEDELO_DATES)).rejects.toMatchObject({
      code: 'INVALID_DATA',
    });
  });
});

describe('TideService', () => {
  let cacheDir = '';

  afterEach(() => {
    if (cacheDir && fs.existsSync(cacheDir)) {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  });

  function createService(fetchFn: typeof fetch) {
    cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ninive-tide-cache-'));
    return new TideService(createProvider(fetchFn), {
      cacheDir,
      state: 'pb',
      harborQuery: 'CABEDELO',
    });
  }

  function apiFetch(tideBody: unknown = tideFixture) {
    return vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/harbor_names/')) {
        return jsonResponse(200, harborFixture);
      }

      if (url.includes('/harbors/')) {
        return jsonResponse(200, {
          data: [
            {
              timezone: 'UTC -03.0',
              geo_location: [{ lat: '-6.981', lng: '-34.834' }],
            },
          ],
          total: 1,
        });
      }

      if (url.includes('/tabua-mare/')) {
        return jsonResponse(200, tideBody);
      }

      return jsonResponse(404, { data: [], error: { code: 404, message: 'not found' } });
    });
  }

  it('monta o período de um único mês e grava cache', async () => {
    const fetchFn = apiFetch();
    const service = createService(fetchFn);
    const result = await service.refreshPeriod('2026-08-15', '2026-08-18');

    expect(result.source).toBe('api');
    expect(result.period.harborId).toBe('pb01');
    expect(result.period.days).toHaveLength(4);
    expect(fetchFn.mock.calls.some((call) => String(call[0]).includes('/harbor_names/pb'))).toBe(
      true,
    );
  });

  it('divide o período quando atravessa o mês', async () => {
    const fetchFn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/harbor_names/')) {
        return jsonResponse(200, harborFixture);
      }

      if (url.includes('/tabua-mare/pb01/8/')) {
        return jsonResponse(
          200,
          tideEnvelope(2026, 8, [{ day: 31, hours: [{ hour: '06:04:00', level: 2.47 }] }]),
        );
      }

      if (url.includes('/tabua-mare/pb01/9/')) {
        return jsonResponse(
          200,
          tideEnvelope(2026, 9, [{ day: 1, hours: [{ hour: '00:40:00', level: 0.4 }] }]),
        );
      }

      throw new Error(`URL inesperada: ${url}`);
    });

    const result = await createService(fetchFn).refreshPeriod('2026-08-31', '2026-09-01');
    expect(result.period.days.map((day) => day.date)).toEqual(['2026-08-31', '2026-09-01']);
    expect(
      fetchFn.mock.calls.filter((call) => String(call[0]).includes('/tabua-mare/')),
    ).toHaveLength(2);
  });

  it('reutiliza o cache em getPeriod', async () => {
    const fetchFn = apiFetch();
    const service = createService(fetchFn);

    await service.refreshPeriod('2026-08-15', '2026-08-18');
    const cached = await service.getPeriod('2026-08-15', '2026-08-18');

    expect(cached.source).toBe('cache');
    expect(
      fetchFn.mock.calls.filter((call) => String(call[0]).includes('/tabua-mare/')),
    ).toHaveLength(1);
  });

  it('usa o cache como fallback quando a atualização falha', async () => {
    let tideCalls = 0;
    const fetchFn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/harbor_names/')) {
        return jsonResponse(200, harborFixture);
      }

      if (url.includes('/harbors/')) {
        return jsonResponse(200, {
          data: [{ timezone: 'UTC -03.0', geo_location: [{ lat: '-6.981', lng: '-34.834' }] }],
          total: 1,
        });
      }

      tideCalls += 1;
      if (tideCalls === 1) {
        return jsonResponse(200, tideFixture);
      }

      return jsonResponse(500, { data: [], error: { code: 500, message: 'down' } });
    });

    const service = createService(fetchFn);
    await service.refreshPeriod('2026-08-15', '2026-08-18');
    const fallback = await service.refreshPeriod('2026-08-15', '2026-08-18');

    expect(fallback.source).toBe('cache');
    expect(fallback.warning).toContain('Não foi possível atualizar os dados');
  });

  it('bloqueia período com dia ausente', async () => {
    const fetchFn = apiFetch(
      tideEnvelope(2026, 8, [{ day: 15, hours: [{ hour: '06:02:00', level: 2.65 }] }]),
    );
    const service = createService(fetchFn);

    await expect(service.refreshPeriod('2026-08-15', '2026-08-16')).rejects.toMatchObject({
      code: 'INCOMPLETE_TIDE_DATA',
    });
  });
});
