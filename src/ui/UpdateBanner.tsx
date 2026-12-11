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

    const watch = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const sw = reg.installing;
        sw?.addEventListener('statechange', () => {
          if (sw.state === 'installed' && navigator.serviceWorker.controller) setWaiting(sw);
        });
      });
      // Cherche une nouvelle version au retour sur l'app ou au retour du réseau,
      // jamais hors ligne (sinon iPadOS affiche « Désactivez le mode Avion »).
      const check = () => {
        if (document.visibilityState === 'visible' && navigator.onLine) reg.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', check);
      window.addEventListener('online', check);
    };

    if (navigator.onLine) {
      navigator.serviceWorker.register('./sw.js').then(watch).catch(() => {});
    } else {
      // hors ligne : on reprend l'installation existante sans aucun accès réseau
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (reg) watch(reg);
        else window.addEventListener('online', () => navigator.serviceWorker.register('./sw.js').then(watch).catch(() => {}), { once: true });
      });
    }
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
