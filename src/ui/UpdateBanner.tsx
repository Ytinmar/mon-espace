import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';

/**
 * Enregistre le service worker (fonctionnement hors connexion).
 * Les nouvelles versions s'installent d'elles-mêmes en arrière-plan, uniquement si elles sont complètes ;
 * elles sont utilisées au prochain lancement, ou tout de suite avec le bouton « Recharger ».
 */
export function UpdateBanner() {
  const [updated, setUpdated] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const sw = navigator.serviceWorker;
    const hadController = !!sw.controller; // faux à la toute première installation
    const onControllerChange = () => hadController && setUpdated(true);
    sw.addEventListener('controllerchange', onControllerChange);

    const watch = (reg: ServiceWorkerRegistration) => {
      // Cherche une nouvelle version au retour sur l'app ou au retour du réseau,
      // jamais hors ligne (sinon iPadOS affiche « Désactivez le mode Avion »).
      const check = () => {
        if (document.visibilityState === 'visible' && navigator.onLine) reg.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', check);
      window.addEventListener('online', check);
    };

    if (navigator.onLine) {
      sw.register('./sw.js').then(watch).catch(() => {});
    } else {
      // hors ligne : on reprend l'installation existante sans aucun accès réseau
      sw.getRegistration().then((reg) => {
        if (reg) watch(reg);
        else window.addEventListener('online', () => sw.register('./sw.js').then(watch).catch(() => {}), { once: true });
      });
    }
    return () => sw.removeEventListener('controllerchange', onControllerChange);
  }, []);

  if (!updated) return null;
  return (
    <div className="banner">
      <RefreshCw size={18} />
      <span className="grow">Une nouvelle version est installée. Elle s'appliquera au prochain lancement.</span>
      <button className="btn small primary" onClick={() => location.reload()}>
        Recharger maintenant
      </button>
    </div>
  );
}
