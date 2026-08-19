import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/app';
import {
  isTemplateError,
  type Template,
  type TemplateIpcError,
  type TemplateIpcResult,
} from '../../shared/types/template';
import { TemplateService } from '../services/templateService';

export function registerTemplateIpc(service: TemplateService): void {
  ipcMain.handle(IPC_CHANNELS.listTemplates, async () => {
    return invoke(() => service.list());
  });

  ipcMain.handle(IPC_CHANNELS.loadTemplate, async (_event, id: string) => {
    return invoke(() => service.load(id));
  });

  ipcMain.handle(IPC_CHANNELS.saveTemplate, async (_event, id: string, template: Template) => {
    return invoke(() => service.save(id, template));
  });

  ipcMain.handle(IPC_CHANNELS.createTemplate, async (_event, name: string, template: Template) => {
    return invoke(() => service.create(name, template));
  });

  ipcMain.handle(IPC_CHANNELS.deleteTemplate, async (_event, id: string) => {
    return invoke(() => service.remove(id));
  });
}

async function invoke<T>(operation: () => Promise<T>): Promise<TemplateIpcResult<T>> {
  try {
    return { ok: true, data: await operation() };
  } catch (error) {
    return { ok: false, error: toIpcError(error) };
  }
}

function toIpcError(error: unknown): TemplateIpcError {
  if (isTemplateError(error)) {
    return {
      code: error.code,
      message: error.userMessage,
    };
  }

  return {
    code: 'FILESYSTEM_ERROR',
    message: 'Não foi possível acessar o template.',
  };
}
