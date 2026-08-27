import { useMemo, useRef, useEffect, useState } from 'react';
import type { Canvas } from 'fabric';
import { useTemplates } from '../hooks/useTemplates';
import { useTides } from '../hooks/useTides';
import {
  buildTideBindings,
  CANVAS_SIZE_PRESETS,
  daysPerExportCanvas,
  formatCanvasSize,
  getDisplayScale,
  scaleTemplate,
  sizePresetMatching,
  splitDaysForTemplate,
  tideImageFilename,
  templateUsesPinnedDates,
  validateGeneration,
  isPngDataUrl,
  type Template,
} from '../../shared/types/template';
import {
  applyDisplayScale,
  createEditorCanvas,
  hydrateCanvas,
  renderTemplatePng,
} from '../editor/editorService';

export function TideDashboard() {
  const {
    startDate,
    endDate,
    setStartDate,
    setEndDate,
    location,
    result,
    error,
    loading,
    refresh,
  } = useTides();
  const {
    summaries,
    selectedId,
    template,
    error: templateError,
    selectTemplate,
    saveCurrent,
  } = useTemplates();
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const chunks = useMemo(
    () => (result && template ? splitDaysForTemplate(template, result.period.days) : []),
    [result, template],
  );
  const previewValues = useMemo(
    () => (result && chunks[0] ? buildTideBindings(result.period, chunks[0]) : {}),
    [chunks, result],
  );
  const generation = useMemo(
    () =>
      validateGeneration({
        location,
        result,
        tideError: error,
        template,
        templateError,
        startDate,
        endDate,
      }),
    [endDate, error, location, result, startDate, template, templateError],
  );
  const resolutionLabel = template ? formatCanvasSize(template.width, template.height) : '';
  const hasBlockingError = Boolean(error || exportError || templateError);

  const handleGenerate = async () => {
    const current = validateGeneration({
      location,
      result,
      tideError: error,
      template,
      templateError,
      startDate,
      endDate,
    });
    if (!current.ok || !template || !result) {
      setExportError(
        ['Não foi possível gerar as imagens.', '', ...current.errors].filter(Boolean).join('\n'),
      );
      return;
    }

    setExporting(true);
    setExportError(null);
    setExportStatus('Selecione a pasta de destino...');

    const folder = await window.desktopApi.export.selectFolder();
    if (!folder.ok) {
      setExporting(false);
      setExportError(folder.error.message);
      return;
    }

    if (!folder.data.directory) {
      setExporting(false);
      setExportStatus('Exportação cancelada.');
      return;
    }

    try {
      const files = [];
      for (const [index, chunk] of chunks.entries()) {
        const firstDay = chunk[0];
        if (!firstDay) {
          continue;
        }

        setExportStatus(`Gerando imagem ${index + 1} de ${chunks.length}...`);
        const dataUrl = await renderTemplatePng(template, buildTideBindings(result.period, chunk));
        if (!isPngDataUrl(dataUrl)) {
          setExportError(
            `Não foi possível gerar as imagens.\n\nO canvas da tela ${index + 1} é inválido.`,
          );
          setExportStatus(null);
          return;
        }

        files.push({
          filename: tideImageFilename(firstDay.date),
          dataUrl,
        });
      }

      if (files.length === 0) {
        setExportError(
          'Não foi possível gerar as imagens.\n\nNenhuma tela válida foi montada com os dados atuais.',
        );
        setExportStatus(null);
        return;
      }

      const saved = await window.desktopApi.export.savePngs(folder.data.directory, files);
      if (!saved.ok) {
        setExportError(saved.error.message);
        setExportStatus(null);
        return;
      }

      setExportStatus(
        `${saved.data.files.length} PNG ${resolutionLabel} salvo(s) em ${saved.data.directory}.`,
      );
    } catch (generateError) {
      setExportError(
        generateError instanceof Error ? generateError.message : 'Falha ao gerar as imagens.',
      );
      setExportStatus(null);
    } finally {
      setExporting(false);
    }
  };

  const handleResolutionChange = async (value: string) => {
    if (!template) {
      return;
    }

    const preset = CANVAS_SIZE_PRESETS.find((item) => sizeKey(item.width, item.height) === value);
    if (!preset || (preset.width === template.width && preset.height === template.height)) {
      return;
    }

    const scaled = scaleTemplate(template, preset.width, preset.height);
    const saved = await saveCurrent(scaled);
    if (saved) {
      setExportStatus(`Resolução atualizada para ${formatCanvasSize(preset.width, preset.height)}.`);
      setExportError(null);
    }
  };

  return (
    <main className="dashboard">
      <header className="dashboard-header">
        <p className="eyebrow">Nínive Boutique Hotel</p>
        <h1>Nínive Display Manager</h1>
        <p className="subtitle">
          Atualize a tábua de marés, confira o preview na resolução do canvas e gere os PNGs para a
          TV da recepção.
        </p>
      </header>

      <div className="workspace">
        <aside className="control-rail" aria-labelledby="period-title">
          <div>
            <p className="eyebrow">Tábua de Marés</p>
            <h2 id="period-title">Porto de Cabedelo</h2>
            <p className="location-meta">
              {location
                ? `${location.harborName} · ${location.harborId}`
                : loading
                  ? 'Localizando porto na API...'
                  : 'Porto ainda não identificado.'}
            </p>
          </div>

          <form
            className="period-form"
            onSubmit={(event) => {
              event.preventDefault();
              void refresh();
            }}
          >
            <label>
              Template
              <select
                value={selectedId}
                onChange={(event) => void selectTemplate(event.target.value)}
                disabled={summaries.length === 0}
              >
                {summaries.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {formatCanvasSize(item.width, item.height)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Resolução
              <select
                value={template ? sizeKey(template.width, template.height) : ''}
                onChange={(event) => void handleResolutionChange(event.target.value)}
                disabled={!template}
              >
                {resolutionOptions(template).map((item) => (
                  <option key={item.id} value={sizeKey(item.width, item.height)}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Data inicial
              <input
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
            </label>
            <label>
              Data final
              <input
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
              />
            </label>
            <div className="button-row">
              <button type="submit" disabled={loading || exporting}>
                {loading ? 'Atualizando...' : 'Atualizar dados'}
              </button>
              <button
                type="button"
                onClick={() => void handleGenerate()}
                disabled={loading || exporting || !generation.ok}
              >
                {exporting ? 'Gerando...' : 'Gerar imagens'}
              </button>
            </div>
          </form>

          <div className="status-card" aria-live="polite">
            <span
              className={`status-dot ${hasBlockingError || !generation.ok ? 'status-dot--error' : result?.warning ? 'status-dot--warn' : ''}`}
            />
            <div>
              <strong>
                {exportError
                  ? 'Não foi possível gerar as imagens'
                  : templateError
                    ? 'Não foi possível usar o template'
                    : statusTitle(loading, error, result?.source)}
              </strong>
              <p>
                {exportError ??
                  templateError ??
                  exportStatus ??
                  statusDetail(
                    loading,
                    error,
                    result?.fetchedAt,
                    result?.warning,
                    chunks.length,
                    template ? daysPerExportCanvas(template) : 4,
                    Boolean(template && templateUsesPinnedDates(template)),
                  )}
              </p>
            </div>
          </div>

          <ul className="validation-list" aria-label="Validação antes de gerar">
            {generation.checks.map((check) => (
              <li key={check.id} className={check.ok ? 'is-ok' : 'is-fail'}>
                <strong>
                  {check.ok ? '✓' : '✗'} {check.label}
                </strong>
                {check.detail ? <span>{check.detail}</span> : null}
              </li>
            ))}
          </ul>
        </aside>

        <section className="preview-stage" aria-label="Preview do template">
          <div className="preview-stage-header">
            <div>
              <p className="eyebrow">Preview</p>
              <h2>Imagem final</h2>
            </div>
            <p className="location-meta">
              {template
                ? `${template.name} · canvas e PNG ${resolutionLabel}`
                : 'Carregando template...'}
            </p>
          </div>

          {error ? (
            <section className="error-panel" role="alert">
              <h2>Não foi possível carregar os dados</h2>
              <pre>{error}</pre>
            </section>
          ) : null}

          {exportError ? (
            <section className="error-panel" role="alert">
              <h2>Falha na geração</h2>
              <pre>{exportError}</pre>
            </section>
          ) : null}

          {loading && !template ? (
            <p className="empty-state">Carregando template e dados de maré...</p>
          ) : (
            <TideCanvasPreview template={template} values={previewValues} />
          )}
        </section>
      </div>
    </main>
  );
}

function TideCanvasPreview({
  template,
  values,
}: {
  template: Template | null;
  values: Record<string, string>;
}) {
  const canvasElementRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<Canvas | null>(null);

  useEffect(() => {
    const element = canvasElementRef.current;
    const viewport = viewportRef.current;
    if (!element || !template) {
      return;
    }

    let canvas: Canvas;
    try {
      canvas = createEditorCanvas(
        element,
        viewport ? getDisplayScale(viewport.clientWidth, template.width) : undefined,
        {
          interactive: false,
          width: template.width,
          height: template.height,
          name: template.name,
        },
      );
    } catch {
      return;
    }

    canvasRef.current = canvas;
    void hydrateCanvas(canvas, template, { values, interactive: false });

    const observer =
      viewport && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const width = entries[0]?.contentRect.width;
            if (!width) {
              return;
            }

            applyDisplayScale(canvas, getDisplayScale(width, template.width));
          })
        : null;

    if (observer && viewport) {
      observer.observe(viewport);
    }

    return () => {
      observer?.disconnect();
      canvasRef.current = null;
      void canvas.dispose();
    };
  }, [template, values]);

  if (!template) {
    return <p className="empty-state">Carregando template salvo...</p>;
  }

  return (
    <div className="canvas-viewport preview-viewport" ref={viewportRef}>
      <canvas ref={canvasElementRef} />
    </div>
  );
}

function resolutionOptions(template: Template | null) {
  if (!template) {
    return CANVAS_SIZE_PRESETS;
  }

  if (sizePresetMatching(template.width, template.height)) {
    return CANVAS_SIZE_PRESETS;
  }

  return [
    {
      id: 'current',
      label: `Atual ${formatCanvasSize(template.width, template.height)}`,
      width: template.width,
      height: template.height,
    },
    ...CANVAS_SIZE_PRESETS,
  ];
}

function sizeKey(width: number, height: number): string {
  return `${width}x${height}`;
}

function statusTitle(loading: boolean, error: string | null, source?: 'api' | 'cache'): string {
  if (loading) {
    return 'Carregando dados de maré';
  }

  if (error) {
    return 'Falha ao consultar a API';
  }

  if (source === 'cache') {
    return 'Exibindo dados armazenados';
  }

  return 'Dados carregados';
}

function statusDetail(
  loading: boolean,
  error: string | null,
  fetchedAt?: string,
  warning?: string,
  imageCount = 0,
  daysPerImage = 4,
  pinnedDates = false,
): string {
  if (loading) {
    return 'Consultando Porto de Cabedelo...';
  }

  if (error) {
    return 'Ajuste o período ou tente novamente.';
  }

  if (warning) {
    return warning;
  }

  const generated =
    imageCount > 0
      ? pinnedDates
        ? ` · ${imageCount} imagem(ns) PNG com as datas fixas das boxes.`
        : ` · ${imageCount} imagem(ns) PNG serão geradas (${daysPerImage} dia(s) por tela).`
      : '';

  if (fetchedAt) {
    return `Atualizado em ${new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(fetchedAt))}${generated}`;
  }

  return 'Aguardando a primeira consulta.';
}
