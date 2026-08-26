/// <reference types="vite/client" />

import type { DesktopApi } from '../shared/app';

declare global {
  interface Window {
    desktopApi: DesktopApi;
  }
}

export {};
