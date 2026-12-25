import { readFileSync } from 'node:fs';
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

/** Puts the licenses of everything that ends up in the page next to it, workers and fonts included. */
function licenses(): Plugin {
  const packages = [
    'three',
    'fflate',
    'manifold-3d',
    '@dimforge/rapier3d-compat',
    '@fontsource-variable/anybody',
    '@fontsource-variable/schibsted-grotesk',
  ];
  const read = (file: string) =>
    readFileSync(new URL(`node_modules/${file}`, import.meta.url), 'utf8').trim();
  return {
    name: 'licenses',
    apply: (_, { isSsrBuild }) => !isSsrBuild,
    generateBundle() {
      const texts = packages.map((name) => {
        const { version, license } = JSON.parse(read(`${name}/package.json`));
        return `${name} ${version} (${license})\n\n${read(`${name}/LICENSE`)}\n`;
      });
      const source = texts.join(`\n${'-'.repeat(80)}\n\n`);
      this.emitFile({ type: 'asset', fileName: 'licenses.txt', source });
    },
  };
}

/** The picture for shared links. It needs a full address, so only a build that knows its own has one. */
function linkPreview(site = process.env.SITE_URL): Plugin {
  const url = (path: string) => new URL(path, `${site?.replace(/\/$/, '')}/`).href;
  const tag = (name: string, content: string) => ({
    tag: 'meta',
    attrs: { [name.startsWith('og:') ? 'property' : 'name']: name, content },
  });
  return {
    name: 'link-preview',
    apply: (_, { isSsrBuild }) => !isSsrBuild && !!site,
    generateBundle() {
      const source = readFileSync(new URL('docs/social.png', import.meta.url));
      this.emitFile({ type: 'asset', fileName: 'social.png', source });
    },
    transformIndexHtml: () => [
      tag('og:type', 'website'),
      tag('og:url', url('')),
      tag('og:title', 'Marbleduct: type a word, print a marble run'),
      tag(
        'og:description',
        'Every word grows its own marble run. Watch it, ride it, print it in your colours.',
      ),
      tag('og:image', url('social.png')),
      tag('og:image:alt', 'A marble run in three colours that grew from the word marbleduct'),
      tag('og:image:width', '1280'),
      tag('og:image:height', '640'),
      tag('twitter:card', 'summary_large_image'),
    ],
  };
}

export default defineConfig(({ isSsrBuild }) => ({
  base: './',
  plugins: [streamRapier(), licenses(), linkPreview()],
  worker: { format: 'es', plugins: () => [streamRapier()] },
  build: { target: 'es2023', chunkSizeWarningLimit: 700, copyPublicDir: !isSsrBuild },
  optimizeDeps: { exclude: ['manifold-3d'] },
}));
