import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { IPC_CHANNELS, type AppInfo } from '../../shared/app';
import type { ExportImageFile, ExportIpcError, ExportIpcResult } from '../../shared/types/template';
import { ExportService, isExportError } from '../services/exportService';

export function registerSystemIpc(exportService: ExportService): void {
  ipcMain.handle(IPC_CHANNELS.getAppInfo, (): AppInfo => {
    return {
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform,
    };
  });

  ipcMain.handle(IPC_CHANNELS.selectFolder, async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const options = {
      title: 'Selecionar pasta para as imagens',
      properties: ['openDirectory', 'createDirectory'] as Array<
        'openDirectory' | 'createDirectory'
      >,
    };
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options);

    if (result.canceled || !result.filePaths[0]) {
      return { ok: true, data: { directory: null } };
    }

    return { ok: true, data: { directory: result.filePaths[0] } };
  });

  ipcMain.handle(
    IPC_CHANNELS.saveExport,
    async (_event, directory: string, files: ExportImageFile[]) => {
      return invoke(() => exportService.savePngs(directory, files));
    },
  );
}

async function invoke<T>(operation: () => Promise<T>): Promise<ExportIpcResult<T>> {
  try {
    return { ok: true, data: await operation() };
  } catch (error) {
    return { ok: false, error: toIpcError(error) };
  }
}

function toIpcError(error: unknown): ExportIpcError {
  if (isExportError(error)) {
    return {
      code: error.code,
      message: error.userMessage,
    };
  }

  return {
    code: 'FILESYSTEM_ERROR',
    message: 'Não foi possível exportar as imagens.',
  };
}
