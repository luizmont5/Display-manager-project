import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FabricImage, IText, type Canvas } from 'fabric';
import { useTemplates } from '../hooks/useTemplates';
import { useTides } from '../hooks/useTides';
import {
  addIsoDays,
  buildTideBindings,
  CANVAS_SIZE_PRESETS,
  createLayoutTemplate,
  createTideTableTemplate,
  formatCanvasSize,
  formatIsoDate,
  getDisplayScale,
  isTemplateError,
  MAX_DAY_BOXES,
  monthIsoDates,
  scaleTemplate,
  sizePresetMatching,
  TEMPLATE_CANVAS_HEIGHT,
  TEMPLATE_CANVAS_WIDTH,
  weekIsoDates,
  type Template,
  type TemplateLayoutId,
} from '../../shared/types/template';
import {
  addDayBoxes,
  addImageFromUrl,
  addText,
  applyDisplayScale,
  createEditorCanvas,
  enableAlignmentGuides,
  getSelectedDayBox,
  hydrateCanvas,
  isDayBoxGroup,
  moveSelectedLayer,
  readFileAsDataUrl,
  refitDayBoxGroup,
  rememberCanvasMeta,
  removeSelected,
  serializeCanvas,
  setBackgroundColor,
  updateActiveText,
  updateSelectedDayBox,
  usedDayIndexes,
  type LayerDirection,
} from './editorService';

type Selection =
  | { kind: 'text'; text: string; fontSize: number; fill: string }
  | { kind: 'day-box'; dayIndex: number; eventCount: number; date?: string }
  | { kind: 'image' }
  | { kind: 'object' };

export function TideTemplateEditor() {
  const canvasElementRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = useRef<Canvas | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draftRef = useRef<Template>(createTideTableTemplate());
  const previewRef = useRef(true);
  const hydratedIdRef = useRef<string | null>(null);
  const { startDate, result, ensureDates } = useTides();
  const {
    summaries,
    selectedId,
    template,
    error: templateError,
    selectTemplate,
    saveCurrent,
    saveAsNew,
    deleteCurrent,
  } = useTemplates();
  const selectedIdRef = useRef(selectedId);
  const contextTemplateRef = useRef(template);
  const [templateName, setTemplateName] = useState('Tábua semanal');
  const [canvasSize, setCanvasSize] = useState({
    width: TEMPLATE_CANVAS_WIDTH,
    height: TEMPLATE_CANVAS_HEIGHT,
  });
  const [background, setBackground] = useState('#0f241f');
  const [previewWithData, setPreviewWithData] = useState(true);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [hasActiveObject, setHasActiveObject] = useState(false);
  const [dayBoxCount, setDayBoxCount] = useState(0);
  const [boxesToAdd, setBoxesToAdd] = useState(1);
  const [boxStartDate, setBoxStartDate] = useState(startDate);
  const [status, setStatus] = useState('Clique em uma box de dia para mover ou alterar o conteúdo.');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [showGuides, setShowGuides] = useState(true);
  const showGuidesRef = useRef(true);

  const applyDraft = (next: Template) => {
    draftRef.current = next;
    setTemplateName(next.name);
    setCanvasSize({ width: next.width, height: next.height });
    setBackground(next.background);
  };

  const persistDraftState = (next: Template) => {
    applyDraft(next);
    setSaved(false);
  };
  const bindingValues = useMemo(() => (result ? buildTideBindings(result.period) : {}), [result]);
  const bindingValuesRef = useRef(bindingValues);
  const loadedDays = result?.period.days ?? [];

  useEffect(() => {
    bindingValuesRef.current = bindingValues;
  }, [bindingValues]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
    contextTemplateRef.current = template;
  }, [selectedId, template]);

  useEffect(() => {
    showGuidesRef.current = showGuides;
    canvasRef.current?.requestRenderAll();
  }, [showGuides]);

  const renderDraft = useCallback(
    async (canvas: Canvas, withData: boolean) => {
      await hydrateCanvas(canvas, draftRef.current, {
        values: withData && result ? bindingValues : undefined,
        interactive: !withData,
      });
      const viewport = viewportRef.current;
      if (viewport) {
        applyDisplayScale(
          canvas,
          Math.min(
            getDisplayScale(Math.max(1, viewport.clientWidth - 32), draftRef.current.width),
            getDisplayScale(Math.max(1, viewport.clientHeight - 32), draftRef.current.height),
          ),
        );
      }
      setBackground(
        typeof canvas.backgroundColor === 'string' ? canvas.backgroundColor : '#0f241f',
      );
      setDayBoxCount(usedDayIndexes(canvas).length);
    },
    [bindingValues, result],
  );

  useEffect(() => {
    const element = canvasElementRef.current;
    const viewport = viewportRef.current;
    if (!element) {
      return;
    }

    const canvas = createEditorCanvas(
      element,
      viewport
        ? Math.min(
            getDisplayScale(viewport.clientWidth, draftRef.current.width),
            getDisplayScale(viewport.clientHeight, draftRef.current.height),
          )
        : undefined,
      {
        interactive: true,
        width: draftRef.current.width,
        height: draftRef.current.height,
        name: draftRef.current.name,
      },
    );
    canvasRef.current = canvas;
    const disableGuides = enableAlignmentGuides(canvas, () => showGuidesRef.current);
    let cancelled = false;

    const syncSelection = () => {
      const active = canvas.getActiveObject();
      setHasActiveObject(Boolean(active));

      if (isDayBoxGroup(active)) {
        setSelected({
          kind: 'day-box',
          dayIndex: active.dayIndex ?? 1,
          eventCount: active.eventCount ?? 4,
          date: active.boxDate,
        });
        return;
      }

      if (active instanceof IText) {
        setSelected({
          kind: 'text',
          text: active.text ?? '',
          fontSize: active.fontSize ?? 32,
          fill: typeof active.fill === 'string' ? active.fill : '#f4ead6',
        });
        return;
      }

      if (active instanceof FabricImage) {
        setSelected({ kind: 'image' });
        return;
      }

      setSelected(active ? { kind: 'object' } : null);
    };

    const handleChange = () => {
      const active = canvas.getActiveObject();
      if (!previewRef.current && isDayBoxGroup(active)) {
        refitDayBoxGroup(canvas, active, bindingValuesRef.current);
      }

      if (!previewRef.current) {
        draftRef.current = serializeCanvas(canvas);
        setSaved(false);
      }
      setDayBoxCount(usedDayIndexes(canvas).length);
      syncSelection();
    };

    canvas.on('object:modified', handleChange);
    canvas.on('object:added', handleChange);
    canvas.on('object:removed', handleChange);
    canvas.on('selection:created', syncSelection);
    canvas.on('selection:updated', syncSelection);
    canvas.on('selection:cleared', () => {
      setHasActiveObject(false);
      setSelected(null);
    });

    void (async () => {
      const currentTemplate = contextTemplateRef.current;
      if (currentTemplate) {
        applyDraft(currentTemplate);
        hydratedIdRef.current = selectedIdRef.current;
      }

      await renderDraft(canvas, previewRef.current);
      if (cancelled) {
        return;
      }
    })();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') {
        return;
      }

      const target = event.target;
      if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
        return;
      }

      const active = canvas.getActiveObject();
      if (active && 'isEditing' in active && active.isEditing) {
        return;
      }

      if (previewRef.current) {
        return;
      }

      const removed = removeSelected(canvas);
      if (removed > 0) {
        draftRef.current = serializeCanvas(canvas);
        setDayBoxCount(usedDayIndexes(canvas).length);
        setSaved(false);
        setStatus(`${removed} objeto(s) removido(s).`);
        setError(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    const observer =
      viewport && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const box = entries[0]?.contentRect;
            if (!box?.width || !box.height) {
              return;
            }

            applyDisplayScale(
              canvas,
              Math.min(
                getDisplayScale(Math.max(1, box.width - 32), draftRef.current.width),
                getDisplayScale(Math.max(1, box.height - 32), draftRef.current.height),
              ),
            );
          })
        : null;

    if (observer && viewport) {
      observer.observe(viewport);
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      disableGuides();
      window.removeEventListener('keydown', handleKeyDown);
      canvas.off('object:modified', handleChange);
      canvas.off('object:added', handleChange);
      canvas.off('object:removed', handleChange);
      canvas.off('selection:created', syncSelection);
      canvas.off('selection:updated', syncSelection);
      canvasRef.current = null;
      void canvas.dispose();
    };
  }, [renderDraft]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !template) {
      return;
    }

    if (hydratedIdRef.current === selectedId) {
      return;
    }

    applyDraft(template);
    hydratedIdRef.current = selectedId;
    setSaved(true);
    setStatus(`Template "${template.name}" carregado.`);
    void renderDraft(canvas, previewRef.current);
  }, [renderDraft, selectedId, template]);

  const withCanvas = (action: (canvas: Canvas) => void | Promise<void>) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    void Promise.resolve(action(canvas)).catch((actionError: unknown) => {
      setError(describeTemplateError(actionError));
    });
  };

  const ensureEditable = (): boolean => {
    if (previewWithData) {
      setError('Desative "Ver com dados" para editar o template.');
      return false;
    }

    return true;
  };

  const persistCanvas = (canvas: Canvas, message: string) => {
    persistDraftState(serializeCanvas(canvas));
    setDayBoxCount(usedDayIndexes(canvas).length);
    setStatus(message);
    setError(null);
  };

  const handleTogglePreview = (enabled: boolean) => {
    withCanvas(async (canvas) => {
      if (!previewRef.current) {
        draftRef.current = serializeCanvas(canvas);
      }

      previewRef.current = enabled;
      setPreviewWithData(enabled);
      await renderDraft(canvas, enabled);
      setSelected(null);
      setHasActiveObject(false);
      setStatus(
        enabled
          ? 'Preview com dados de maré. Desative para mover, incluir boxes ou alterar camadas.'
          : 'Edição liberada. Use as camadas para imagens e escolha a data de cada box.',
      );
      setError(null);
    });
  };

  const handleAddBoxes = () => {
    withCanvas(async (canvas) => {
      if (!ensureEditable()) {
        return;
      }

      const dates = Array.from({ length: boxesToAdd }, (_, index) => addIsoDays(boxStartDate, index));
      const loaded = await ensureDates(dates);
      const values = loaded ? buildTideBindings(loaded.period) : bindingValues;
      const added = addDayBoxes(canvas, boxesToAdd, {
        startDate: boxStartDate,
        values,
      });
      persistCanvas(
        canvas,
        added === 1
          ? 'Box adicionada. Selecione para trocar a data ou a camada.'
          : `${added} boxes adicionadas, a partir de ${formatIsoDate(boxStartDate)}.`,
      );
    });
  };

  const handleApplyLayout = (layout: TemplateLayoutId) => {
    withCanvas(async (canvas) => {
      const origin = boxStartDate || startDate;
      const dates =
        layout === 'month' ? monthIsoDates(origin) : layout === 'week' ? weekIsoDates(origin) : [origin];
      const loaded = await ensureDates(dates);
      const values = loaded ? buildTideBindings(loaded.period) : bindingValues;
      const template = createLayoutTemplate(layout, dates, {
        width: draftRef.current.width,
        height: draftRef.current.height,
        name: draftRef.current.name,
      });
      applyDraft(template);
      await hydrateCanvas(canvas, template, {
        values: previewRef.current ? values : undefined,
        interactive: !previewRef.current,
      });
      persistCanvas(
        canvas,
        layout === 'day'
          ? 'Layout de um dia aplicado. A box ocupa a tela e mostra sol e fase lunar.'
          : layout === 'week'
            ? 'Layout de 7 dias aplicado.'
            : 'Layout do mês aplicado. As boxes cabem no canvas automaticamente.',
      );
    });
  };

  const handleMoveLayer = (direction: LayerDirection) => {
    withCanvas((canvas) => {
      if (!ensureEditable()) {
        return;
      }

      if (!moveSelectedLayer(canvas, direction)) {
        setError('Selecione um objeto no canvas para alterar a camada.');
        return;
      }

      persistCanvas(canvas, 'Camada atualizada. A ordem é salva junto com o template.');
    });
  };

  const handleSave = () => {
    withCanvas(async (canvas) => {
      if (!previewRef.current) {
        persistDraftState(serializeCanvas(canvas));
      }

      const next = { ...draftRef.current, name: templateName.trim() || draftRef.current.name };
      rememberCanvasMeta(canvas, { name: next.name });
      const savedOk = await saveCurrent(next);
      if (!savedOk) {
        setError(templateError ?? 'Não foi possível salvar o template.');
        return;
      }

      applyDraft(next);
      setSaved(true);
      setStatus('Template salvo. A tela Dados usa este layout e esta resolução no preview e no PNG.');
      setError(null);
    });
  };

  const handleSaveAs = () => {
    withCanvas(async (canvas) => {
      if (!previewRef.current) {
        persistDraftState(serializeCanvas(canvas));
      }

      const name = templateName.trim();
      if (name === '') {
        setError('Informe um nome para salvar um novo template.');
        return;
      }

      const next = { ...draftRef.current, name };
      const createdId = await saveAsNew(name, next);
      if (!createdId) {
        setError(templateError ?? 'Não foi possível criar o template.');
        return;
      }

      applyDraft(next);
      hydratedIdRef.current = createdId;
      setSaved(true);
      setStatus(`Novo template "${name}" salvo e disponível na tela Dados.`);
      setError(null);
    });
  };

  const handleDelete = () => {
    if (summaries.length <= 1) {
      setError('Mantenha pelo menos um template salvo.');
      return;
    }

    if (!window.confirm(`Excluir o template "${templateName}"? Essa ação não pode ser desfeita.`)) {
      return;
    }

    void (async () => {
      const removed = await deleteCurrent();
      if (!removed) {
        setError(templateError ?? 'Não foi possível excluir o template.');
        return;
      }

      hydratedIdRef.current = null;
      setSaved(true);
      setStatus('Template excluído. O próximo da lista foi carregado.');
      setError(null);
    })();
  };

  const handleSelectSavedTemplate = (id: string) => {
    if (id === selectedId) {
      return;
    }

    if (!saved && !window.confirm('Há alterações não salvas. Trocar de template mesmo assim?')) {
      return;
    }

    hydratedIdRef.current = null;
    void selectTemplate(id);
  };

  const handleNameChange = (name: string) => {
    setTemplateName(name);
    draftRef.current = { ...draftRef.current, name };
    setSaved(false);
    withCanvas((canvas) => {
      rememberCanvasMeta(canvas, { name });
    });
  };

  const handleResolutionChange = (value: string) => {
    const preset = CANVAS_SIZE_PRESETS.find((item) => `${item.width}x${item.height}` === value);
    if (!preset) {
      return;
    }

    withCanvas(async (canvas) => {
      if (!previewRef.current) {
        persistDraftState(serializeCanvas(canvas));
      }

      const scaled = scaleTemplate(
        { ...draftRef.current, name: templateName.trim() || draftRef.current.name },
        preset.width,
        preset.height,
      );
      applyDraft(scaled);
      await renderDraft(canvas, previewRef.current);
      setSaved(false);
      setStatus(
        `Canvas e PNG passam a usar ${formatCanvasSize(preset.width, preset.height)}. Salve para aplicar na tela Dados.`,
      );
      setError(null);
    });
  };

  const handleRestore = () => {
    withCanvas(async (canvas) => {
      const restored = createLayoutTemplate('week', [], {
        width: draftRef.current.width,
        height: draftRef.current.height,
        name: templateName.trim() || draftRef.current.name,
      });
      applyDraft(restored);
      previewRef.current = true;
      setPreviewWithData(true);
      await renderDraft(canvas, true);
      setSaved(false);
      setStatus('Layout padrão de 7 dias restaurado nesta resolução. Salve para gravar.');
      setError(null);
    });
  };

  return (
    <main className="editor">
      <header className="editor-header">
        <div>
          <p className="eyebrow">Editor de template</p>
          <h1>Tábua de Marés</h1>
        </div>
        <div className="status-card editor-status" aria-live="polite">
          <span
            className={`status-dot ${error || templateError ? 'status-dot--error' : saved ? '' : 'status-dot--warn'}`}
          />
          <div>
            <strong>
              {error || templateError
                ? 'Não foi possível atualizar o template'
                : saved
                  ? 'Template salvo'
                  : 'Alterações não salvas'}
            </strong>
            <p>{error ?? templateError ?? status}</p>
          </div>
        </div>
      </header>

      <section className="panel editor-toolbar" aria-label="Ferramentas do canvas">
        <label className="stack-field toolbar-field">
          Template
          <select
            value={selectedId}
            onChange={(event) => handleSelectSavedTemplate(event.target.value)}
          >
            {summaries.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="stack-field toolbar-field">
          Nome
          <input
            type="text"
            value={templateName}
            onChange={(event) => handleNameChange(event.target.value)}
          />
        </label>
        <label className="stack-field toolbar-field">
          Resolução
          <select
            value={`${canvasSize.width}x${canvasSize.height}`}
            onChange={(event) => handleResolutionChange(event.target.value)}
          >
            {resolutionOptions(canvasSize.width, canvasSize.height).map((item) => (
              <option key={item.id} value={`${item.width}x${item.height}`}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="color-field preview-toggle">
          <input
            type="checkbox"
            checked={previewWithData}
            onChange={(event) => handleTogglePreview(event.target.checked)}
          />
          Ver com dados da API
        </label>
        <label className="color-field preview-toggle">
          <input
            type="checkbox"
            checked={showGuides}
            onChange={(event) => setShowGuides(event.target.checked)}
          />
          Guias de alinhamento
        </label>
        <button type="button" onClick={() => void handleSave()}>
          Salvar
        </button>
        <button type="button" onClick={() => void handleSaveAs()}>
          Salvar como novo
        </button>
        <button type="button" onClick={() => void handleDelete()} disabled={summaries.length <= 1}>
          Excluir
        </button>
        <button type="button" onClick={() => void handleRestore()}>
          Restaurar layout
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) {
              return;
            }

            withCanvas(async (canvas) => {
              if (!ensureEditable()) {
                return;
              }
              await addImageFromUrl(canvas, await readFileAsDataUrl(file));
              persistCanvas(
                canvas,
                'Imagem adicionada. Use as camadas para colocá-la atrás ou na frente das boxes.',
              );
            });
          }}
        />
      </section>

      <div className="editor-workspace">
        <div className="editor-canvas-pane">
          <p className="canvas-meta">
            Prévia 16:9 · canvas e PNG {formatCanvasSize(canvasSize.width, canvasSize.height)}
          </p>
          <div className="canvas-viewport" ref={viewportRef}>
            <canvas ref={canvasElementRef} />
          </div>
        </div>
        <aside className="editor-side" aria-label="Configuração do canvas">
          <div className="editor-side-scroll">
            <section className="editor-side-section">
              <h2>Layouts e boxes</h2>
              <p className="field-hint">
                Aplique um layout pronto ou ajuste a box selecionada. Os dados seguem o período da
                tela Dados.
              </p>
              <div className="layout-preset-grid">
                <button type="button" onClick={() => void handleApplyLayout('day')}>
                  1 dia
                </button>
                <button type="button" onClick={() => void handleApplyLayout('week')}>
                  7 dias
                </button>
                <button type="button" onClick={() => void handleApplyLayout('month')}>
                  Mês
                </button>
              </div>
              <p className="field-hint">
                {dayBoxCount}/{MAX_DAY_BOXES} boxes no template. O layout de 1 dia inclui nascer/pôr
                do sol e fase lunar.
              </p>
              <label className="stack-field">
                Quantidade
                <input
                  type="number"
                  min={1}
                  max={MAX_DAY_BOXES}
                  value={boxesToAdd}
                  disabled={previewWithData}
                  onChange={(event) =>
                    setBoxesToAdd(Math.min(MAX_DAY_BOXES, Math.max(1, Number(event.target.value) || 1)))
                  }
                />
              </label>
              <label className="stack-field">
                Data inicial
                <input
                  type="date"
                  value={boxStartDate}
                  disabled={previewWithData}
                  onChange={(event) => setBoxStartDate(event.target.value)}
                />
              </label>
              {loadedDays.length > 0 ? (
                <label className="stack-field">
                  Ou use um dia carregado
                  <select
                    value={loadedDays.some((day) => day.date === boxStartDate) ? boxStartDate : ''}
                    disabled={previewWithData}
                    onChange={(event) => {
                      if (event.target.value) {
                        setBoxStartDate(event.target.value);
                      }
                    }}
                  >
                    <option value="">Selecionar data carregada</option>
                    {loadedDays.map((day) => (
                      <option key={day.date} value={day.date}>
                        {formatIsoDate(day.date)} · {day.weekday}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <button
                type="button"
                className="primary-aside-button"
                disabled={previewWithData || dayBoxCount >= MAX_DAY_BOXES}
                onClick={handleAddBoxes}
              >
                Adicionar {boxesToAdd === 1 ? 'box' : `${boxesToAdd} boxes`}
              </button>
              <div className="day-slot-grid day-slot-grid--meta">
                <button
                  type="button"
                  disabled={previewWithData}
                  onClick={() =>
                    withCanvas((canvas) => {
                      if (!ensureEditable()) {
                        return;
                      }
                      addText(canvas, '{{periodo}}', { binding: 'periodo', left: 56, top: 124 });
                      persistCanvas(canvas, 'Campo de período adicionado.');
                    })
                  }
                >
                  Período
                </button>
                <button
                  type="button"
                  disabled={previewWithData}
                  onClick={() =>
                    withCanvas((canvas) => {
                      if (!ensureEditable()) {
                        return;
                      }
                      addText(canvas, '{{local}}', { binding: 'local', left: 820, top: 124 });
                      persistCanvas(canvas, 'Campo de local adicionado.');
                    })
                  }
                >
                  Local
                </button>
              </div>
              {selected?.kind === 'day-box' ? (
                <DayBoxForm
                  selected={selected}
                  days={loadedDays}
                  disabled={previewWithData}
                  onChange={(patch) =>
                    withCanvas(async (canvas) => {
                      if (!ensureEditable()) {
                        return;
                      }
                      const loaded = patch.date ? await ensureDates([patch.date]) : result;
                      const values = loaded ? buildTideBindings(loaded.period) : bindingValues;
                      updateSelectedDayBox(canvas, patch, values);
                      persistCanvas(canvas, 'Box atualizada com os dados do dia escolhido.');
                      const next = getSelectedDayBox(canvas);
                      if (next) {
                        setSelected({
                          kind: 'day-box',
                          dayIndex: next.dayIndex,
                          eventCount: next.eventCount,
                          date: next.date,
                        });
                      }
                    })
                  }
                />
              ) : selected?.kind === 'text' ? (
                <SelectedTextForm
                  selected={selected}
                  disabled={previewWithData}
                  onChange={(patch) =>
                    withCanvas((canvas) => {
                      updateActiveText(canvas, patch);
                      persistCanvas(canvas, 'Texto atualizado.');
                      setSelected({ ...selected, ...patch });
                    })
                  }
                />
              ) : selected?.kind === 'image' ? (
                <p className="field-hint">
                  Imagem selecionada. Use as camadas para posicioná-la atrás ou na frente das boxes.
                </p>
              ) : (
                <p className="field-hint">Selecione uma box no canvas para editar a data e as marés.</p>
              )}
            </section>
            <section className="editor-side-section">
              <h2>Objetos e camadas</h2>
              <div className="editor-side-actions">
                <button
                  type="button"
                  disabled={previewWithData}
                  onClick={() =>
                    withCanvas((canvas) => {
                      if (!ensureEditable()) {
                        return;
                      }
                      addText(canvas);
                      persistCanvas(canvas, 'Texto adicionado.');
                    })
                  }
                >
                  Adicionar texto
                </button>
                <button
                  type="button"
                  disabled={previewWithData}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Adicionar imagem
                </button>
                <button
                  type="button"
                  disabled={previewWithData}
                  onClick={() =>
                    withCanvas((canvas) => {
                      if (!ensureEditable()) {
                        return;
                      }
                      removeSelected(canvas);
                      persistCanvas(canvas, 'Objeto removido.');
                    })
                  }
                >
                  Remover
                </button>
              </div>
              <label className="color-field">
                Fundo
                <input
                  type="color"
                  value={toColorInputValue(background)}
                  disabled={previewWithData}
                  onChange={(event) =>
                    withCanvas((canvas) => {
                      setBackgroundColor(canvas, event.target.value);
                      setBackground(event.target.value);
                      persistCanvas(canvas, 'Fundo atualizado.');
                    })
                  }
                />
              </label>
              <div className="layer-actions" aria-label="Camadas">
                <button
                  type="button"
                  disabled={previewWithData || !hasActiveObject}
                  onClick={() => handleMoveLayer('front')}
                >
                  Trazer à frente
                </button>
                <button
                  type="button"
                  disabled={previewWithData || !hasActiveObject}
                  onClick={() => handleMoveLayer('forward')}
                >
                  Um nível acima
                </button>
                <button
                  type="button"
                  disabled={previewWithData || !hasActiveObject}
                  onClick={() => handleMoveLayer('backward')}
                >
                  Um nível abaixo
                </button>
                <button
                  type="button"
                  disabled={previewWithData || !hasActiveObject}
                  onClick={() => handleMoveLayer('back')}
                >
                  Enviar ao fundo
                </button>
              </div>
            </section>
          </div>
        </aside>
      </div>
    </main>
  );
}

function DayBoxForm({
  selected,
  days,
  disabled,
  onChange,
}: {
  selected: Extract<Selection, { kind: 'day-box' }>;
  days: Array<{ date: string; weekday: string }>;
  disabled: boolean;
  onChange: (patch: { dayIndex?: number; eventCount?: number; date?: string | null }) => void;
}) {
  const selectedDate = selected.date ?? '';

  return (
    <div className="selected-form">
      <p className="field-hint">
        Box selecionada
        {selected.date ? `: ${formatIsoDate(selected.date)}` : ` · dia ${selected.dayIndex} do período`}
        . {selected.eventCount} horários de maré.
      </p>
      <label className="stack-field">
        Data desta box
        <input
          type="date"
          value={selectedDate}
          disabled={disabled}
          onChange={(event) => onChange({ date: event.target.value || null })}
        />
      </label>
      {days.length > 0 ? (
        <label className="stack-field">
          Dia carregado na API
          <select
            value={days.some((day) => day.date === selectedDate) ? selectedDate : ''}
            disabled={disabled}
            onChange={(event) => onChange({ date: event.target.value || null })}
          >
            <option value="">Usar a data acima</option>
            {days.map((day) => (
              <option key={day.date} value={day.date}>
                {formatIsoDate(day.date)} · {day.weekday}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <button
        type="button"
        disabled={disabled || !selected.date}
        onClick={() => onChange({ date: null })}
      >
        Usar ordem do período
      </button>
      <label className="stack-field">
        Marés na box
        <input
          type="number"
          min={1}
          max={6}
          value={selected.eventCount}
          disabled={disabled}
          onChange={(event) => onChange({ eventCount: Number(event.target.value) })}
        />
      </label>
    </div>
  );
}

function SelectedTextForm({
  selected,
  disabled,
  onChange,
}: {
  selected: Extract<Selection, { kind: 'text' }>;
  disabled: boolean;
  onChange: (patch: Partial<Extract<Selection, { kind: 'text' }>>) => void;
}) {
  return (
    <div className="selected-form">
      <label className="stack-field">
        Texto
        <textarea
          value={selected.text}
          disabled={disabled}
          onChange={(event) => onChange({ text: event.target.value })}
        />
      </label>
      <label className="stack-field">
        Tamanho
        <input
          type="number"
          min={12}
          max={120}
          value={selected.fontSize}
          disabled={disabled}
          onChange={(event) => onChange({ fontSize: Number(event.target.value) })}
        />
      </label>
      <label className="color-field">
        Cor
        <input
          type="color"
          value={toColorInputValue(selected.fill)}
          disabled={disabled}
          onChange={(event) => onChange({ fill: event.target.value })}
        />
      </label>
    </div>
  );
}

function resolutionOptions(width: number, height: number) {
  if (sizePresetMatching(width, height)) {
    return CANVAS_SIZE_PRESETS;
  }

  return [
    {
      id: 'current',
      label: `Atual ${formatCanvasSize(width, height)}`,
      width,
      height,
    },
    ...CANVAS_SIZE_PRESETS,
  ];
}

function toColorInputValue(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#0f241f';
}

function describeTemplateError(error: unknown): string {
  if (isTemplateError(error)) {
    return error.userMessage;
  }

  if (error instanceof SyntaxError) {
    return 'O JSON informado é inválido.';
  }

  return error instanceof Error ? error.message : 'Falha ao processar o template.';
}
