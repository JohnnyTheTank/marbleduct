import { defineConfig } from 'vite';

export default defineConfig(({ isSsrBuild }) => ({
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2023', chunkSizeWarningLimit: 4500, copyPublicDir: !isSsrBuild },
  optimizeDeps: { exclude: ['manifold-3d'] },
}));
