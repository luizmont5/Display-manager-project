import type {
  ExportImageFile,
  ExportIpcResult,
  ExportResult,
  Template,
  TemplateIpcResult,
  TemplateSummary,
} from './types/template';
import type { TideIpcResult, TideLoadResult, TideLocation } from './types/tide';

export const IPC_CHANNELS = {
  getAppInfo: 'system:get-app-info',
  getLocation: 'tide:get-location',
  getPeriod: 'tide:get-period',
  refreshPeriod: 'tide:refresh',
  listTemplates: 'template:list',
  loadTemplate: 'template:load',
  saveTemplate: 'template:save',
  createTemplate: 'template:create',
  deleteTemplate: 'template:delete',
  selectFolder: 'system:select-folder',
  saveExport: 'export:save-pngs',
} as const;

export interface AppInfo {
  name: string;
  version: string;
  platform: NodeJS.Platform;
}

export interface TidePeriodRequest {
  startDate: string;
  endDate: string;
}

export interface DesktopApi {
  getAppInfo(): Promise<AppInfo>;
  tides: {
    getLocation(): Promise<TideIpcResult<TideLocation>>;
    getPeriod(input: TidePeriodRequest): Promise<TideIpcResult<TideLoadResult>>;
    refreshPeriod(input: TidePeriodRequest): Promise<TideIpcResult<TideLoadResult>>;
  };
  templates: {
    list(): Promise<TemplateIpcResult<TemplateSummary[]>>;
    load(id: string): Promise<TemplateIpcResult<Template>>;
    save(id: string, template: Template): Promise<TemplateIpcResult<{ id: string }>>;
    create(name: string, template: Template): Promise<TemplateIpcResult<{ id: string }>>;
    remove(id: string): Promise<TemplateIpcResult<{ id: string }>>;
  };
  export: {
    selectFolder(): Promise<ExportIpcResult<{ directory: string | null }>>;
    savePngs(directory: string, files: ExportImageFile[]): Promise<ExportIpcResult<ExportResult>>;
  };
}
