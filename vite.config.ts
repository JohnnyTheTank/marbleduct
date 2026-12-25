import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Rapier's package carries its WebAssembly as text inside the script. For the page, the file that
 * lies next to it is better: a quarter less to download, and it compiles while it arrives.
 */
function streamRapier(): Plugin {
  const entry = createRequire(import.meta.url).resolve('@dimforge/rapier3d-compat');
  const wasm = join(dirname(entry), 'rapier_wasm3d_bg.wasm');
  const inline = /[\w$]+\.toByteArray\("[A-Za-z0-9+/=]{100000,}"\)\.buffer/g;
  return {
    name: 'stream-rapier',
    apply: (_, { isSsrBuild }) => !isSsrBuild,
    transform(code, id) {
      if (!id.endsWith('/rapier3d-compat/dist/rapier.mjs')) return null;
      if (this.environment.mode !== 'build') return null;
      if (code.match(inline)?.length !== 1) this.error('Rapier no longer inlines its WebAssembly.');
      return {
        code: `import wasmUrl from ${JSON.stringify(`${wasm}?url`)};\n${code.replace(inline, 'wasmUrl')}`,
        map: null,
      };
    },
  };
}

export default defineConfig(({ isSsrBuild }) => ({
  base: './',
  plugins: [streamRapier()],
  worker: { format: 'es', plugins: () => [streamRapier()] },
  build: { target: 'es2023', chunkSizeWarningLimit: 700, copyPublicDir: !isSsrBuild },
  optimizeDeps: { exclude: ['manifold-3d'] },
}));
