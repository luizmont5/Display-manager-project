import { useState } from 'react';
import { TideDashboard } from './components/TideDashboard';
import { TideTemplateEditor } from './editor/TideTemplateEditor';
import { TemplateStateProvider } from './hooks/useTemplates';
import { TideStateProvider } from './hooks/useTides';

type AppView = 'dados' | 'editor';

export function App() {
  const [view, setView] = useState<AppView>('dados');

  return (
    <TideStateProvider>
      <TemplateStateProvider>
        <div className="app-shell">
          <nav className="app-nav" aria-label="Navegação principal">
            <p className="app-nav-brand">Nínive Display Manager</p>
            <div className="app-nav-actions" role="tablist" aria-label="Áreas do aplicativo">
              <button
                type="button"
                role="tab"
                aria-selected={view === 'dados'}
                className={view === 'dados' ? 'is-active' : ''}
                onClick={() => setView('dados')}
              >
                Dados
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={view === 'editor'}
                className={view === 'editor' ? 'is-active' : ''}
                onClick={() => setView('editor')}
              >
                Editor
              </button>
            </div>
          </nav>
          {view === 'dados' ? <TideDashboard /> : <TideTemplateEditor />}
        </div>
      </TemplateStateProvider>
    </TideStateProvider>
  );
}
