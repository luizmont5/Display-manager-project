import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { App } from './App';

describe('App', () => {
  it('exibe a consulta temporária de maré com dados do IPC', async () => {
    window.desktopApi = {
      getAppInfo: vi.fn().mockResolvedValue({
        name: 'Nínive Display Manager',
        version: '1.0.0',
        platform: 'win32',
      }),
      tides: {
        getLocation: vi.fn().mockResolvedValue({
          ok: true,
          data: {
            harborId: 'pb01',
            harborName: 'PORTO DE CABEDELO (ESTADO DA PARAÍBA)',
            state: 'pb',
            year: 2026,
          },
        }),
        getPeriod: vi.fn().mockResolvedValue({
          ok: true,
          data: {
            source: 'api',
            fetchedAt: '2026-08-17T16:00:00.000Z',
            period: {
              location: 'PORTO DE CABEDELO (ESTADO DA PARAÍBA)',
              harborId: 'pb01',
              startDate: '2026-08-15',
              endDate: '2026-08-18',
              days: [
                {
                  date: '2026-08-15',
                  weekday: 'sábado',
                  events: [{ time: '06:02', height: 2.65, type: 'high' }],
                },
              ],
            },
          },
        }),
        refreshPeriod: vi.fn(),
      },
      templates: {
        list: vi.fn().mockResolvedValue({
          ok: true,
          data: [{ id: 'tide-table', name: 'Tábua semanal', width: 1536, height: 864 }],
        }),
        load: vi.fn().mockResolvedValue({
          ok: true,
          data: {
            version: 1,
            name: 'Tábua semanal',
            width: 1536,
            height: 864,
            background: '#0f241f',
            objects: [],
          },
        }),
        save: vi.fn().mockResolvedValue({ ok: true, data: { id: 'tide-table' } }),
        create: vi.fn().mockResolvedValue({ ok: true, data: { id: 'tabua-semanal-2' } }),
        remove: vi.fn().mockResolvedValue({ ok: true, data: { id: 'tide-table' } }),
      },
      export: {
        selectFolder: vi.fn().mockResolvedValue({ ok: true, data: { directory: null } }),
        savePngs: vi.fn(),
      },
    };

    render(<App />);

    expect(screen.getByRole('heading', { name: 'Nínive Display Manager' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editor' })).toBeInTheDocument();
    expect(await screen.findByText(/PORTO DE CABEDELO/)).toBeInTheDocument();
    expect(await screen.findByText('06:02')).toBeInTheDocument();
    expect(window.desktopApi.tides.getPeriod).toHaveBeenCalledOnce();
  });
});
