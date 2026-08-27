import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { getAppConfig, loadLocalEnv } from './config/appConfig';
import { registerSystemIpc } from './ipc/systemIpc';
import { registerTemplateIpc } from './ipc/templateIpc';
import { registerTideIpc } from './ipc/tideIpc';
import { TemplateService } from './services/templateService';
import { ExportService } from './services/exportService';
import { TabuaMareApiProvider, TideService } from './services/tideService';

function createMainWindow(): BrowserWindow {
  const mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1020,
    minHeight: 700,
    show: false,
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  return mainWindow;
}

app.whenReady().then(() => {
  loadLocalEnv();
  const config = getAppConfig();
  const provider = new TabuaMareApiProvider({
    baseUrl: config.tideApiBaseUrl,
    apiKey: config.tideApiKey,
    timeoutMs: config.requestTimeoutMs,
  });
  const tideService = new TideService(provider, {
    cacheDir: path.join(app.getPath('userData'), 'data', 'cache', 'tides'),
    state: config.defaultHarborState,
    harborQuery: config.defaultHarborQuery,
  });

  const templateService = new TemplateService(
    path.join(app.getPath('userData'), 'data', 'templates'),
  );

  registerSystemIpc(new ExportService());
  registerTideIpc(tideService);
  registerTemplateIpc(templateService);
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
