import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' : l'app fonctionne quel que soit le sous-dossier (ex. GitHub Pages /mon-espace/)
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2020', sourcemap: false },
});
