import fs from 'node:fs/promises';
import path from 'node:path';
import type { ExportImageFile, ExportResult } from '../../shared/types/template';

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
const FILENAME_PATTERN = /^mare-\d{2}-\d{2}-\d{4}\.png$/;

export class ExportError extends Error {
  readonly code: 'FILESYSTEM_ERROR' | 'INVALID_DATA';
  readonly userMessage: string;

  constructor(options: {
    code: 'FILESYSTEM_ERROR' | 'INVALID_DATA';
    message: string;
    userMessage: string;
  }) {
    super(options.message);
    this.name = 'ExportError';
    this.code = options.code;
    this.userMessage = options.userMessage;
  }
}

export class ExportService {
  async savePngs(directory: string, files: ExportImageFile[]): Promise<ExportResult> {
    if (files.length === 0) {
      throw new ExportError({
        code: 'INVALID_DATA',
        message: 'No files to export',
        userMessage: 'Não há imagens para exportar.',
      });
    }

    await fs.mkdir(directory, { recursive: true });
    const written: string[] = [];

    for (const file of files) {
      const target = resolveExportPath(directory, file.filename);
      await fs.writeFile(target, decodePngDataUrl(file.dataUrl));
      written.push(file.filename);
    }

    return { directory, files: written };
  }
}

export function isExportError(error: unknown): error is ExportError {
  return error instanceof ExportError;
}

function resolveExportPath(directory: string, filename: string): string {
  if (!FILENAME_PATTERN.test(filename)) {
    throw new ExportError({
      code: 'INVALID_DATA',
      message: `Invalid filename: ${filename}`,
      userMessage: 'O nome do arquivo de exportação é inválido.',
    });
  }

  const resolvedDirectory = path.resolve(directory);
  const target = path.resolve(resolvedDirectory, filename);
  if (!target.startsWith(`${resolvedDirectory}${path.sep}`)) {
    throw new ExportError({
      code: 'INVALID_DATA',
      message: 'Path traversal blocked',
      userMessage: 'O destino da exportação é inválido.',
    });
  }

  return target;
}

function decodePngDataUrl(dataUrl: string): Buffer {
  if (!dataUrl.startsWith(PNG_DATA_URL_PREFIX)) {
    throw new ExportError({
      code: 'INVALID_DATA',
      message: 'Invalid PNG data URL',
      userMessage: 'A imagem gerada não está em PNG válido.',
    });
  }

  return Buffer.from(dataUrl.slice(PNG_DATA_URL_PREFIX.length), 'base64');
}
