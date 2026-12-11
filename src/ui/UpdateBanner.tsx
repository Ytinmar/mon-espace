import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';

/**
 * Enregistre le service worker (fonctionnement hors connexion) et propose
 * d'appliquer une nouvelle version quand elle est disponible.
 */
let updateRequested = false;

export function UpdateBanner() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let reloading = false;
    // Recharge uniquement quand l'utilisateur a accepté une mise à jour
    // (pas lors de la toute première installation, pour ne rien interrompre).
    const onControllerChange = () => {
      if (reloading || !updateRequested) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const sw = reg.installing;
          sw?.addEventListener('statechange', () => {
            if (sw.state === 'installed' && navigator.serviceWorker.controller) setWaiting(sw);
          });
        });
        // vérifie les mises à jour à chaque retour sur l'application
        const check = () => document.visibilityState === 'visible' && reg.update().catch(() => {});
        document.addEventListener('visibilitychange', check);
      })
      .catch(() => {
        /* hors ligne ou navigateur sans support : l'app fonctionne quand même */
      });
    return () => navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
  }, []);

  if (!waiting) return null;
  return (
    <div className="banner">
      <RefreshCw size={18} />
      <span className="grow">Une nouvelle version de l'application est disponible.</span>
      <button className="btn small primary" onClick={() => {
          updateRequested = true;
          waiting.postMessage('skipWaiting');
        }}>
        Mettre à jour
      </button>
    </div>
  );
}
