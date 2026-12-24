import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Euforia Criar: sai um HTML único (dist/index.html), que o publicar.mjs copia para paginas/ e o fluxo
// "Sites | Publicar LP do GitHub" põe em grupoeuforia.com.br/<slug>.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 5000, assetsInlineLimit: 100000000 },
});
