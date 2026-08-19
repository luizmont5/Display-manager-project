import { ipcMain } from 'electron';
import { IPC_CHANNELS, type TidePeriodRequest } from '../../shared/app';
import { isTideError, type TideIpcError, type TideIpcResult } from '../../shared/types/tide';
import { TideService } from '../services/tideService';

export function registerTideIpc(service: TideService): void {
  ipcMain.handle(IPC_CHANNELS.getLocation, async () => {
    return invoke(() => service.getLocation());
  });

  ipcMain.handle(IPC_CHANNELS.getPeriod, async (_event, input: TidePeriodRequest) => {
    return invoke(() => service.getPeriod(input.startDate, input.endDate));
  });

  ipcMain.handle(IPC_CHANNELS.refreshPeriod, async (_event, input: TidePeriodRequest) => {
    return invoke(() => service.refreshPeriod(input.startDate, input.endDate));
  });
}

async function invoke<T>(operation: () => Promise<T>): Promise<TideIpcResult<T>> {
  try {
    return { ok: true, data: await operation() };
  } catch (error) {
    return { ok: false, error: toIpcError(error) };
  }
}

function toIpcError(error: unknown): TideIpcError {
  if (isTideError(error)) {
    return {
      code: error.code,
      message: error.userMessage,
      retryAfterSeconds: error.retryAfterSeconds,
      details: error.details,
    };
  }

  return {
    code: 'UNKNOWN',
    message: 'Não foi possível obter os dados de maré.',
  };
}
