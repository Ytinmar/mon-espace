import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ensureSetup } from './data/actions';
import { requestPersistence } from './data/backup';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

ensureSetup()
  .then(() => {
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    // demande au système de ne pas effacer les données (accordé en général une fois l'app sur l'écran d'accueil)
    requestPersistence();
  })
  .catch((err) => {
    console.error(err);
    root.render(
      <div style={{ padding: 32, fontFamily: 'system-ui', maxWidth: 560 }}>
        <h1 style={{ fontSize: 22 }}>Impossible d'ouvrir la base de données</h1>
        <p>
          Le stockage local semble indisponible (navigation privée ?). Ouvre l'application depuis l'écran d'accueil ou une fenêtre de
          navigation normale.
        </p>
        <pre style={{ whiteSpace: 'pre-wrap', color: '#a33' }}>{String(err)}</pre>
      </div>,
    );
  });
