import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createEmptyTemplate, parseTemplate, scaleTemplate, templateIdFromName, TemplateError } from '../../shared/types/template';
import { TemplateService } from './templateService';

const tempDirs: string[] = [];

async function createService() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ninive-templates-'));
  tempDirs.push(dir);
  return new TemplateService(dir);
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

describe('TemplateService', () => {
  it('grava e recarrega um template válido', async () => {
    const service = await createService();
    const template = createEmptyTemplate();

    await service.save('tide-table', template);

    expect(await service.list()).toEqual([
      {
        id: 'tide-table',
        name: template.name,
        width: template.width,
        height: template.height,
      },
    ]);
    expect(await service.load('tide-table')).toEqual(template);
  });

  it('resolve bindings do período sem gravar os valores no JSON', async () => {
    const service = await createService();
    const template = createEmptyTemplate();
    await service.save('tide-table', template);

    const values = service.bindingsFor({
      location: 'PORTO DE CABEDELO (ESTADO DA PARAÍBA)',
      harborId: 'pb01',
      startDate: '2026-08-15',
      endDate: '2026-08-16',
      days: [
        {
          date: '2026-08-15',
          weekday: 'sábado',
          events: [{ time: '06:02', height: 2.65, type: 'high' }],
        },
      ],
    });

    expect(service.applyTextBindings('{{dia_1_mare_1_hora}}', values)).toBe('06:02');
    expect(service.bindingKeys(template)).toEqual(
      expect.arrayContaining(['periodo_extenso', 'dia_1_data', 'dia_1_cabecalho']),
    );
    expect(service.missingBindings(template, values)).toEqual(
      expect.arrayContaining(['dia_4_mare_4_hora']),
    );
    expect(await service.load('tide-table')).toEqual(template);
  });

  it('rejeita identificadores inseguros', async () => {
    const service = await createService();

    await expect(service.save('../escape', createEmptyTemplate())).rejects.toMatchObject({
      code: 'INVALID_TEMPLATE',
    });
  });

  it('impede gerar quando a validação falha', async () => {
    const service = await createService();
    const template = await service.load('tide-table');
    const validation = service.validateGeneration({
      location: null,
      result: null,
      template,
      startDate: '2026-08-15',
      endDate: '2026-08-18',
    });

    expect(validation.ok).toBe(false);
    expect(validation.checks.find((check) => check.id === 'api')?.ok).toBe(false);
    expect(validation.checks.find((check) => check.id === 'data')?.ok).toBe(false);
  });

  it('cria o template padrão da tábua na primeira carga', async () => {
    const service = await createService();
    const template = await service.load('tide-table');

    expect(template.objects.filter((object) => object.type === 'day-box')).toHaveLength(4);
    expect(template.objects.some((object) => object.id === 'logo')).toBe(true);
    expect(template.width).toBe(1536);
    expect(template.height).toBe(864);
    expect(await service.list()).toEqual([
      {
        id: 'tide-table',
        name: template.name,
        width: 1536,
        height: 864,
      },
    ]);
  });

  it('informa quando o arquivo não existe', async () => {
    const service = await createService();

    await expect(service.load('ausente')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('rejeita JSON corrompido', async () => {
    const service = await createService();
    const dir = tempDirs[0];
    if (!dir) {
      throw new Error('diretório temporário não criado');
    }

    await fs.writeFile(path.join(dir, 'quebrado.json'), '{nao-json', 'utf8');

    await expect(service.load('quebrado')).rejects.toBeInstanceOf(TemplateError);
  });

  it('cria templates adicionais sem sobrescrever o atual', async () => {
    const service = await createService();
    await service.load('tide-table');

    const created = await service.create('TV Recepção', createEmptyTemplate());
    const listed = await service.list();

    expect(created.id).toBe('tv-recepcao');
    expect(listed.map((item) => item.id)).toEqual(['tide-table', 'tv-recepcao']);
    expect(listed.find((item) => item.id === 'tv-recepcao')?.name).toBe('TV Recepção');
  });

  it('impede excluir o último template', async () => {
    const service = await createService();
    await service.load('tide-table');

    await expect(service.remove('tide-table')).rejects.toMatchObject({
      code: 'INVALID_TEMPLATE',
    });
  });

  it('remove um template quando existe mais de um', async () => {
    const service = await createService();
    await service.load('tide-table');
    await service.create('Extra', createEmptyTemplate());

    await service.remove('extra');

    expect((await service.list()).map((item) => item.id)).toEqual(['tide-table']);
  });
});

describe('parseTemplate', () => {
  it('aceita um template vazio válido', () => {
    expect(parseTemplate(createEmptyTemplate()).width).toBe(1536);
    expect(parseTemplate(createEmptyTemplate()).height).toBe(864);
  });

  it('rejeita resolução fora da proporção 16:9', () => {
    expect(() =>
      parseTemplate({
        ...createEmptyTemplate(),
        width: 800,
        height: 600,
      }),
    ).toThrow(TemplateError);
  });

  it('aceita Full HD 1920 × 1080', () => {
    const template = parseTemplate({
      ...createEmptyTemplate(),
      width: 1920,
      height: 1080,
    });

    expect(template.width).toBe(1920);
    expect(template.height).toBe(1080);
  });

  it('escala objetos ao mudar a resolução', () => {
    const scaled = scaleTemplate(createEmptyTemplate(), 1920, 1080);
    const title = scaled.objects.find((object) => object.id === 'title');

    expect(scaled.width).toBe(1920);
    expect(scaled.height).toBe(1080);
    expect(title?.left).toBe(960);
  });

  it('gera identificadores a partir do nome', () => {
    expect(templateIdFromName('TV Recepção')).toBe('tv-recepcao');
    expect(templateIdFromName('   ')).toBe('template');
  });

  it('rejeita objetos sem tipo suportado', () => {
    expect(() =>
      parseTemplate({
        ...createEmptyTemplate(),
        objects: [{ id: 'x', type: 'circle', left: 0, top: 0 }],
      }),
    ).toThrow(/não é suportado/);
  });
});
