import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DEFAULT_TEMPLATE_ID, type Template, type TemplateSummary } from '../../shared/types/template';

const ACTIVE_TEMPLATE_STORAGE_KEY = 'ninive.activeTemplateId';

interface TemplateState {
  summaries: TemplateSummary[];
  selectedId: string;
  template: Template | null;
  loading: boolean;
  error: string | null;
  selectTemplate: (id: string) => Promise<Template | null>;
  saveCurrent: (template: Template) => Promise<boolean>;
  saveAsNew: (name: string, template: Template) => Promise<string | null>;
  deleteCurrent: () => Promise<boolean>;
}

const TemplateStateContext = createContext<TemplateState | null>(null);

export function TemplateStateProvider({ children }: { children: ReactNode }) {
  const [summaries, setSummaries] = useState<TemplateSummary[]>([]);
  const [selectedId, setSelectedId] = useState(DEFAULT_TEMPLATE_ID);
  const [template, setTemplate] = useState<Template | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const rememberActiveId = (id: string) => {
    setSelectedId(id);
    window.localStorage.setItem(ACTIVE_TEMPLATE_STORAGE_KEY, id);
  };

  const rememberTemplate = (id: string, next: Template, list?: TemplateSummary[]) => {
    setTemplate(next);
    setSummaries((current) => {
      const source = list ?? current;
      const summary: TemplateSummary = {
        id,
        name: next.name,
        width: next.width,
        height: next.height,
      };
      if (source.some((item) => item.id === id)) {
        return source.map((item) => (item.id === id ? summary : item));
      }

      return [...source, summary].sort((left, right) => left.id.localeCompare(right.id));
    });
  };

  const loadById = useCallback(async (id: string): Promise<Template | null> => {
    const loaded = await window.desktopApi.templates.load(id);
    if (!loaded.ok) {
      setError(loaded.error.message);
      return null;
    }

    rememberActiveId(id);
    rememberTemplate(id, loaded.data);
    setError(null);
    return loaded.data;
  }, []);

  const refreshList = useCallback(async (): Promise<TemplateSummary[]> => {
    let listed = await window.desktopApi.templates.list();
    if (!listed.ok) {
      setError(listed.error.message);
      return [];
    }

    if (listed.data.length === 0) {
      const created = await window.desktopApi.templates.load(DEFAULT_TEMPLATE_ID);
      if (!created.ok) {
        setError(created.error.message);
        return [];
      }

      listed = await window.desktopApi.templates.list();
      if (!listed.ok) {
        setError(listed.error.message);
        return [];
      }
    }

    setSummaries(listed.data);
    return listed.data;
  }, []);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const list = await refreshList();
      if (cancelled) {
        return;
      }

      const stored = window.localStorage.getItem(ACTIVE_TEMPLATE_STORAGE_KEY);
      const selected = list.find((item) => item.id === stored)?.id ?? list[0]?.id ?? DEFAULT_TEMPLATE_ID;
      await loadById(selected);
      if (!cancelled) {
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadById, refreshList]);

  const selectTemplate = useCallback(
    async (id: string) => {
      return loadById(id);
    },
    [loadById],
  );

  const saveCurrent = useCallback(
    async (next: Template) => {
      const saved = await window.desktopApi.templates.save(selectedId, next);
      if (!saved.ok) {
        setError(saved.error.message);
        return false;
      }

      rememberTemplate(selectedId, next);
      setError(null);
      return true;
    },
    [selectedId],
  );

  const saveAsNew = useCallback(async (name: string, next: Template) => {
    const created = await window.desktopApi.templates.create(name, next);
    if (!created.ok) {
      setError(created.error.message);
      return null;
    }

    const list = await refreshList();
    rememberActiveId(created.data.id);
    rememberTemplate(created.data.id, { ...next, name: name.trim() }, list);
    setError(null);
    return created.data.id;
  }, [refreshList]);

  const deleteCurrent = useCallback(async () => {
    const removed = await window.desktopApi.templates.remove(selectedId);
    if (!removed.ok) {
      setError(removed.error.message);
      return false;
    }

    const list = await refreshList();
    const nextId = list[0]?.id ?? DEFAULT_TEMPLATE_ID;
    await loadById(nextId);
    setError(null);
    return true;
  }, [loadById, refreshList, selectedId]);

  const value = useMemo(
    () => ({
      summaries,
      selectedId,
      template,
      loading,
      error,
      selectTemplate,
      saveCurrent,
      saveAsNew,
      deleteCurrent,
    }),
    [deleteCurrent, error, loading, saveAsNew, saveCurrent, selectTemplate, selectedId, summaries, template],
  );

  return createElement(TemplateStateContext.Provider, { value }, children);
}

export function useTemplates(): TemplateState {
  const context = useContext(TemplateStateContext);
  if (!context) {
    throw new Error('useTemplates precisa do TemplateStateProvider.');
  }

  return context;
}
