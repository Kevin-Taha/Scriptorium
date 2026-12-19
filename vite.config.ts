import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

const require = createRequire(import.meta.url);
const pdfjsRoot = path.dirname(require.resolve('pdfjs-dist/package.json'));
const PDFJS_ASSET_DIRS = ['cmaps', 'standard_fonts', 'wasm', 'iccs'];

/**
 * Serves (dev) and emits (build) the pdf.js runtime assets — CMaps, standard
 * fonts, and WASM decoders — under `/pdfjs/` so documents with CJK text,
 * non-embedded fonts, or JPEG2000 images render correctly offline.
 */
/**
 * The optional natural voice runs on onnxruntime-web and a small phonemizer, both self-hosted under
 * `/voice/` so the CSP can stay on `'self'` and nothing is fetched from a CDN. The files are large
 * and only wanted after opt-in, so they are emitted but kept out of the service worker's precache;
 * the voice dialog stores them itself when someone downloads the voice.
 */
// Neither package exports its package.json, so find them by their place in node_modules.
const ortDist = path.resolve('node_modules/onnxruntime-web/dist');
const misakiData = path.resolve('node_modules/misaki-js/data');
const VOICE_FILES: Record<string, string> = {
  'ort-wasm-simd-threaded.jsep.mjs': path.join(ortDist, 'ort-wasm-simd-threaded.jsep.mjs'),
  'ort-wasm-simd-threaded.jsep.wasm': path.join(ortDist, 'ort-wasm-simd-threaded.jsep.wasm'),
  ...Object.fromEntries(
    [
      'spacy-tokenizer.json',
      'tagger.json',
      'us_gold.json',
      'us_silver.json',
      'bart-us.json',
      'bart-us.bin',
    ].map((name) => [`misaki/${name}`, path.join(misakiData, name)]),
  ),
};

function naturalVoiceAssets(): Plugin {
  return {
    name: 'scriptorium:natural-voice-assets',
    configureServer(server) {
      server.middlewares.use('/voice', (req, res, next) => {
        const rel = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, '');
        const file = VOICE_FILES[rel];
        if (!file) return next();
        res.setHeader('Cache-Control', 'no-cache');
        if (file.endsWith('.mjs')) res.setHeader('Content-Type', 'text/javascript');
        createReadStream(file).pipe(res);
      });
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        // onnxruntime-web names its own copy of the wasm in the worker bundle. The worker is pointed
        // at the `voice/` copy instead, so drop that one rather than precache 21 MB under assets/.
        for (const key of Object.keys(bundle)) if (/ort-wasm.*\.wasm$/.test(key)) delete bundle[key];
        for (const [name, file] of Object.entries(VOICE_FILES)) {
          this.emitFile({ type: 'asset', fileName: `voice/${name}`, source: readFileSync(file) });
        }
      },
    },
  };
}

function pdfjsAssets(): Plugin {
  return {
    name: 'scriptorium:pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const rel = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, '');
        const [dir] = rel.split('/');
        const file = path.resolve(pdfjsRoot, rel);
        if (!PDFJS_ASSET_DIRS.includes(dir) || !file.startsWith(pdfjsRoot)) return next();
        try {
          if (!statSync(file).isFile()) return next();
        } catch {
          return next();
        }
        res.setHeader('Cache-Control', 'public, max-age=86400');
        createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const dir of PDFJS_ASSET_DIRS) {
        const abs = path.join(pdfjsRoot, dir);
        for (const name of readdirSync(abs)) {
          const file = path.join(abs, name);
          if (!statSync(file).isFile()) continue;
          this.emitFile({ type: 'asset', fileName: `pdfjs/${dir}/${name}`, source: readFileSync(file) });
        }
      }
    },
  };
}

/**
 * Gives the built app a strict Content-Security-Policy: everything comes from its own origin, and
 * the one inline script (the pre-paint theme) is allowed by a hash taken from the final markup so
 * the two can't drift. Covers and thumbnails are `data:` URLs. Define looks words up on Wiktionary.
 * The dev server is left without a
 * policy because Vite injects inline scripts for hot reloading. Builds with a Google client id
 * (Google Drive sync) also allow Google's sign-in library and the Drive API, and nothing else.
 */
function contentSecurityPolicy(): Plugin {
  let google = false;
  return {
    name: 'scriptorium:content-security-policy',
    apply: 'build',
    configResolved(config) {
      google = Boolean(config.env.VITE_GOOGLE_CLIENT_ID?.trim());
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const inlineScripts = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
        const hashes = inlineScripts.map(
          ([, source]) => `'sha256-${createHash('sha256').update(source).digest('base64')}'`,
        );
        const signIn = 'https://accounts.google.com/gsi/';
        const extra = (...sources: string[]) => (google ? sources : []);
        const policy = [
          "default-src 'self'",
          ["script-src 'self' 'wasm-unsafe-eval'", ...hashes, ...extra(`${signIn}client`)].join(' '),
          ["style-src 'self'", ...extra(`${signIn}style`)].join(' '),
          "img-src 'self' data: blob:",
          "font-src 'self' data:",
          [
            "connect-src 'self'",
            'https://en.wiktionary.org',
            // The optional natural voice downloads its model from Hugging Face, which redirects to its CDN.
            'https://huggingface.co',
            'https://*.hf.co',
            ...extra('https://www.googleapis.com', signIn),
          ].join(' '),
          ...(google ? [`frame-src 'self' ${signIn}`] : []),
          "worker-src 'self'",
          "manifest-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ');
        return [
          {
            tag: 'meta',
            attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
            injectTo: 'head-prepend',
          },
        ];
      },
    },
  };
}

function offlineApp(): Plugin {
  let outDir: string;
  return {
    name: 'scriptorium:offline-app',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    writeBundle: {
      order: 'post',
      handler() {
        const files = (directory: string): string[] =>
          readdirSync(path.join(outDir, directory), { withFileTypes: true }).flatMap((entry) => {
            const name = path.posix.join(directory, entry.name);
            return entry.isDirectory() ? files(name) : [name];
          });
        const urls = files('')
          .filter(
            (name) =>
              name === 'index.html' ||
              name === 'manifest.webmanifest' ||
              name === 'favicon.svg' ||
              name.startsWith('icons/') ||
              name.startsWith('assets/') ||
              name.startsWith('pdfjs/'),
          )
          .sort();
        const template = readFileSync(
          fileURLToPath(new URL('./src/app/pwa/service-worker.js', import.meta.url)),
          'utf8',
        );
        const hash = createHash('sha256').update(template);
        for (const name of urls) hash.update(name).update(readFileSync(path.join(outDir, name)));
        const source = template
          .replace('__PRECACHE_URLS__', JSON.stringify(urls.map((name) => `./${name}`)))
          .replace('__CACHE_VERSION__', hash.digest('hex').slice(0, 16));
        writeFileSync(path.join(outDir, 'sw.js'), source);
      },
    },
  };
}

export default defineConfig({
  base: './',
  // Browser storage belongs to an exact address, so a fallback port would open an empty library.
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  plugins: [react(), pdfjsAssets(), naturalVoiceAssets(), contentSecurityPolicy(), offlineApp()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  test: {
    // Setting up a DOM costs far more than most tests here, so only files that render or touch
    // browser globals opt in with a `// @vitest-environment happy-dom` first line.
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
    // Tests decide for themselves whether Google Drive is offered, whatever `.env.local` says.
    env: { VITE_GOOGLE_CLIENT_ID: '' },
  },
});
