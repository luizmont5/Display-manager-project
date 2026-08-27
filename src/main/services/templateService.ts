import fs from 'node:fs/promises';
import path from 'node:path';
import {
  applyBindings,
  buildTideBindings,
  collectBindingKeys,
  createTideTableTemplate,
  DEFAULT_TEMPLATE_ID,
  isOutdatedDefaultTemplate,
  parseTemplate,
  TEMPLATE_CANVAS_HEIGHT,
  TEMPLATE_CANVAS_WIDTH,
  TemplateError,
  templateIdFromName,
  unresolvedBindingKeys,
  validateGeneration,
  type BindingValues,
  type GenerationValidation,
  type GenerationValidationInput,
  type Template,
  type TemplateSummary,
} from '../../shared/types/template';
import type { TideDay, TidePeriod } from '../../shared/types/tide';

const TEMPLATE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export class TemplateService {
  constructor(private readonly templatesDir: string) {}

  async list(): Promise<TemplateSummary[]> {
    await this.ensureDir();
    const entries = await fs.readdir(this.templatesDir);
    const ids = entries
      .filter((entry) => entry.endsWith('.json'))
      .map((entry) => entry.slice(0, -'.json'.length))
      .sort();

    const summaries: TemplateSummary[] = [];
    for (const id of ids) {
      try {
        const template = await this.readTemplate(id);
        summaries.push({
          id,
          name: template.name,
          width: template.width,
          height: template.height,
        });
      } catch {
        summaries.push({
          id,
          name: id,
          width: TEMPLATE_CANVAS_WIDTH,
          height: TEMPLATE_CANVAS_HEIGHT,
        });
      }
    }

    return summaries;
  }

  async load(id: string): Promise<Template> {
    if (id === DEFAULT_TEMPLATE_ID) {
      return this.ensureDefault();
    }

    return this.readTemplate(id);
  }

  async ensureDefault(): Promise<Template> {
    try {
      const existing = await this.readTemplate(DEFAULT_TEMPLATE_ID);
      if (isOutdatedDefaultTemplate(existing)) {
        const template = createTideTableTemplate();
        await this.save(DEFAULT_TEMPLATE_ID, template);
        return template;
      }

      return existing;
    } catch (error) {
      if (isTemplateParseError(error) && error.code === 'NOT_FOUND') {
        const template = createTideTableTemplate();
        await this.save(DEFAULT_TEMPLATE_ID, template);
        return template;
      }

      throw error;
    }
  }

  async save(id: string, template: Template): Promise<{ id: string }> {
    const parsed = parseTemplate(template);
    await this.ensureDir();
    await fs.writeFile(this.resolvePath(id), `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
    return { id };
  }

  bindingsFor(period: TidePeriod, days?: TideDay[]): BindingValues {
    return buildTideBindings(period, days);
  }

  applyTextBindings(text: string, values: BindingValues): string {
    return applyBindings(text, values);
  }

  missingBindings(template: Template, values: BindingValues): string[] {
    return unresolvedBindingKeys(template, values);
  }

  validateGeneration(input: GenerationValidationInput): GenerationValidation {
    return validateGeneration(input);
  }

  bindingKeys(template: Template): string[] {
    return collectBindingKeys(template);
  }

  async create(name: string, template: Template): Promise<{ id: string }> {
    const trimmed = name.trim();
    if (trimmed === '') {
      throw new TemplateError({
        code: 'INVALID_TEMPLATE',
        message: 'Template name is empty',
        userMessage: 'Informe um nome para o template.',
      });
    }

    const id = await this.uniqueId(templateIdFromName(trimmed));
    await this.save(id, { ...template, name: trimmed });
    return { id };
  }

  async remove(id: string): Promise<{ id: string }> {
    const summaries = await this.list();
    if (summaries.length <= 1) {
      throw new TemplateError({
        code: 'INVALID_TEMPLATE',
        message: 'Cannot delete the last template',
        userMessage: 'Mantenha pelo menos um template salvo.',
      });
    }

    try {
      await fs.unlink(this.resolvePath(id));
      return { id };
    } catch (error) {
      if (isErrno(error, 'ENOENT')) {
        throw new TemplateError({
          code: 'NOT_FOUND',
          message: `Template ${id} not found`,
          userMessage: 'Esse template não existe mais.',
        });
      }

      throw new TemplateError({
        code: 'FILESYSTEM_ERROR',
        message: error instanceof Error ? error.message : 'filesystem error',
        userMessage: 'Não foi possível excluir o template.',
      });
    }
  }

  private async uniqueId(base: string): Promise<string> {
    const existing = new Set((await this.list()).map((item) => item.id));
    if (!existing.has(base)) {
      return base;
    }

    let index = 2;
    while (existing.has(`${base}-${index}`)) {
      index += 1;
    }

    return `${base}-${index}`;
  }

  private async readTemplate(id: string): Promise<Template> {
    const filePath = this.resolvePath(id);

    try {
      const raw = await fs.readFile(filePath, 'utf8');
      return parseTemplate(JSON.parse(raw));
    } catch (error) {
      if (isErrno(error, 'ENOENT')) {
        throw new TemplateError({
          code: 'NOT_FOUND',
          message: `Template ${id} not found`,
          userMessage: 'Nenhum template salvo foi encontrado.',
        });
      }

      if (error instanceof SyntaxError || isTemplateParseError(error)) {
        throw new TemplateError({
          code: 'INVALID_TEMPLATE',
          message: error.message,
          userMessage:
            error instanceof TemplateError
              ? error.userMessage
              : 'O arquivo de template está corrompido.',
        });
      }

      throw new TemplateError({
        code: 'FILESYSTEM_ERROR',
        message: error instanceof Error ? error.message : 'filesystem error',
        userMessage: 'Não foi possível ler o template.',
      });
    }
  }

  private async ensureDir(): Promise<void> {
    await fs.mkdir(this.templatesDir, { recursive: true });
  }

  private resolvePath(id: string): string {
    if (!TEMPLATE_ID_PATTERN.test(id)) {
      throw new TemplateError({
        code: 'INVALID_TEMPLATE',
        message: `Invalid template id: ${id}`,
        userMessage: 'Identificador de template inválido.',
      });
    }

    return path.join(this.templatesDir, `${id}.json`);
  }
}

function isErrno(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

function isTemplateParseError(error: unknown): error is TemplateError {
  return error instanceof TemplateError;
}
