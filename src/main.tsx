import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ensureSetup } from './data/actions';
import { requestPersistence } from './data/backup';
import { startSync } from './data/sync';
import { ErrorBoundary } from './ui/ErrorBoundary';
import './styles.css';

declare global {
  interface Window {
    __appStarted?: boolean;
    __bootProblem?: (msg: string) => void;
  }
}

function bootProblem(msg: string) {
  if (window.__bootProblem) window.__bootProblem(msg);
}

ensureSetup()
  .then(() => {
    const el = document.getElementById('root')!;
    el.innerHTML = '';
    createRoot(el).render(
      <StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </StrictMode>,
    );
    window.__appStarted = true;
    try {
      sessionStorage.removeItem('boot-retry');
    } catch {
      /* ignoré */
    }
    // demande au système de ne pas effacer les données (accordé en général une fois l'app sur l'écran d'accueil)
    requestPersistence();
    // synchronisation entre appareils (si elle a été configurée sur cet appareil)
    startSync();
  })
  .catch((err) => {
    console.error(err);
    window.__appStarted = true; // évite le rechargement automatique en boucle
    bootProblem(`Impossible d'ouvrir la base de données (${String((err as Error)?.message ?? err)}). Tes données ne sont pas effacées.`);
  });
