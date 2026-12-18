import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Dois modos de build:
//  - padrão (`npm run build`): build normal em dist/, pronto para hospedar.
//  - SINGLE=1 (`npm run build:single`): um único HTML autocontido em
//    dist-single/, copiado para shopping-empire.html na raiz — abre direto
//    no navegador/celular, sem servidor e sem arquivos externos.
const single = process.env.SINGLE === '1';

export default defineConfig({
  base: './',
  plugins: single ? [viteSingleFile()] : [],
  build: {
    outDir: single ? 'dist-single' : 'dist',
    assetsInlineLimit: single ? 100000000 : 4096,
    chunkSizeWarningLimit: 1600,
  },
});
