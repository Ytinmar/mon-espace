import { useEffect, useState } from 'react';

// Petite navigation interne : #projects, #projects/notes, #projects/p/<id>, #projects/n/<id>.
// Chaque écran a sa propre adresse : le bouton « retour » du navigateur fonctionne.

export function goTo(hash: string) {
  if (window.location.hash.replace('#', '') !== hash) window.location.hash = hash;
  document.querySelector('.main')?.scrollTo({ top: 0 });
}

export const projectHash = (id: string) => `projects/p/${id}`;
export const noteHash = (id: string) => `projects/n/${id}`;

const parts = () => window.location.hash.replace('#', '').split('/').slice(1);

export function useSubRoute(): string[] {
  const [p, setP] = useState(parts);
  useEffect(() => {
    const on = () => setP(parts());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return p;
}

/** Écran d'où l'on vient (liste de notes ou projet), pour le bouton « retour » d'une note. */
let lastList = 'projects/notes';
export const rememberList = (hash: string) => {
  lastList = hash;
};
export const lastListHash = () => lastList;

/** Dossier choisi dans la liste des notes (gardé pendant la session). */
let folderFilter = 'all';
export const getFolderFilter = () => folderFilter;
export const setFolderFilter = (f: string) => {
  folderFilter = f;
};
