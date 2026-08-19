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
  type Template,
} from '../../shared/types/template';
import type { TideDay, TideEvent } from '../../shared/types/tide';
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
    () => (result && chunks[0] ? buildTideBindings(result.period, result.period.days) : {}),
    [chunks, result],
  );
  const resolutionLabel = template ? formatCanvasSize(template.width, template.height) : '';

  const handleGenerate = async () => {
    if (!template || !result) {
      setExportError('Carregue os dados de maré antes de gerar as imagens.');
      return;
    }

    if (result.period.days.length === 0) {
      setExportError('Não há dias de maré no período selecionado.');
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
        files.push({
          filename: tideImageFilename(firstDay.date),
          dataUrl: await renderTemplatePng(template, buildTideBindings(result.period, chunk)),
        });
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
          Escolha o template, confira o preview na resolução do canvas e gere os PNGs no mesmo tamanho.
        </p>
      </header>

      <section className="panel" aria-labelledby="period-title">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Tábua de Marés</p>
            <h2 id="period-title">Porto de Cabedelo - PB</h2>
          </div>
          <p className="location-meta">
            {location
              ? `${location.harborName} · ${location.harborId}`
              : 'Localizando porto na API...'}
          </p>
        </div>

        <div className="period-form">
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
          <button type="button" onClick={() => void refresh()} disabled={loading}>
            {loading ? 'Atualizando...' : 'Atualizar dados'}
          </button>
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={loading || exporting || !result || !template}
          >
            {exporting ? 'Gerando...' : 'Gerar imagens'}
          </button>
        </div>

        <div className="status-card" aria-live="polite">
          <span className={`status-dot ${error || exportError || templateError ? 'status-dot--error' : ''}`} />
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
      </section>

      {error ? (
        <section className="error-panel" role="alert">
          <h2>Não foi possível carregar os dados</h2>
          <pre>{error}</pre>
        </section>
      ) : (
        <>
          <section className="preview-section" aria-label="Preview do template">
            <div className="panel-heading">
              <h2>Preview da imagem final</h2>
              <p className="location-meta">
                {template
                  ? `${template.name} · canvas e PNG ${resolutionLabel}`
                  : 'Carregando template...'}
              </p>
            </div>
            <TideCanvasPreview template={template} values={previewValues} />
          </section>
          <section className="days-grid" aria-live="polite">
            {(result?.period.days ?? []).map((day) => (
              <TideDayCard key={day.date} day={day} />
            ))}
          </section>
        </>
      )}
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
    return <p className="field-hint">Carregando template salvo...</p>;
  }

  return (
    <div className="canvas-viewport preview-viewport" ref={viewportRef}>
      <canvas ref={canvasElementRef} />
    </div>
  );
}

function TideDayCard({ day }: { day: TideDay }) {
  return (
    <article className="day-card">
      <header>
        <h3>{formatDisplayDate(day.date)}</h3>
        <p>{day.weekday}</p>
      </header>
      <ul>
        {day.events.map((event) => (
          <li key={`${day.date}-${event.time}-${event.height}`}>
            <span>{event.time}</span>
            <span>{formatHeight(event.height)} m</span>
            <span>{eventLabel(event)}</span>
          </li>
        ))}
      </ul>
    </article>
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

function formatDisplayDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

function formatHeight(height: number): string {
  return height.toFixed(2).replace('.', ',');
}

function eventLabel(event: TideEvent): string {
  if (event.type === 'high') {
    return 'Alta';
  }

  if (event.type === 'low') {
    return 'Baixa';
  }

  return 'Maré';
}
