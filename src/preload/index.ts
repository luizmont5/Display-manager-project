import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, type DesktopApi, type TidePeriodRequest } from '../shared/app';
import type { ExportImageFile, Template } from '../shared/types/template';

const desktopApi: DesktopApi = {
  getAppInfo: () => ipcRenderer.invoke(IPC_CHANNELS.getAppInfo),
  tides: {
    getLocation: () => ipcRenderer.invoke(IPC_CHANNELS.getLocation),
    getPeriod: (input: TidePeriodRequest) => ipcRenderer.invoke(IPC_CHANNELS.getPeriod, input),
    refreshPeriod: (input: TidePeriodRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.refreshPeriod, input),
  },
  templates: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.listTemplates),
    load: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.loadTemplate, id),
    save: (id: string, template: Template) =>
      ipcRenderer.invoke(IPC_CHANNELS.saveTemplate, id, template),
    create: (name: string, template: Template) =>
      ipcRenderer.invoke(IPC_CHANNELS.createTemplate, name, template),
    remove: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.deleteTemplate, id),
  },
  export: {
    selectFolder: () => ipcRenderer.invoke(IPC_CHANNELS.selectFolder),
    savePngs: (directory: string, files: ExportImageFile[]) =>
      ipcRenderer.invoke(IPC_CHANNELS.saveExport, directory, files),
  },
};

contextBridge.exposeInMainWorld('desktopApi', desktopApi);
