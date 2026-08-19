import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ExportError, ExportService } from './exportService';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

describe('ExportService', () => {
  it('grava PNGs com o nome padronizado', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ninive-export-'));
    tempDirs.push(directory);
    const service = new ExportService();

    const result = await service.savePngs(directory, [
      {
        filename: 'mare-15-08-2026.png',
        dataUrl: 'data:image/png;base64,aGVsbG8=',
      },
    ]);

    expect(result.files).toEqual(['mare-15-08-2026.png']);
    const written = await fs.readFile(path.join(directory, 'mare-15-08-2026.png'));
    expect(written.toString()).toBe('hello');
  });

  it('rejeita nomes de arquivo inválidos', async () => {
    const service = new ExportService();

    await expect(
      service.savePngs(os.tmpdir(), [
        { filename: '../secret.png', dataUrl: 'data:image/png;base64,aGVsbG8=' },
      ]),
    ).rejects.toBeInstanceOf(ExportError);
  });
});
