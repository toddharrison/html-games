import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** The build's version stamp (the builder's plate, SPEC 18.6): package.json's version and the git commit. */
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
function commit(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'unknown';
  }
}

/**
 * The ship builder's endpoint (SPEC 8.12), for the dev server only: list the ship files, load one's data,
 * and save one. `builder.html` is never part of the production build (it isn't an input).
 *   GET  /__ships        -> ["dray", ...]
 *   GET  /__ships/<id>   -> { name, data }
 *   POST /__ships/<id>   <- the file's new source; the old file's leading comment is kept
 */
function shipEndpoint(): Plugin {
  const dir = new URL('./src/content/ships/', import.meta.url);
  const NOT_SHIPS = ['format.ts', 'components.ts'];
  const ID = /^[a-z][a-zA-Z0-9]{0,40}$/;
  return {
    name: 'deadhead-ship-endpoint',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__ships', (req, res) => {
        const send = (code: number, body: unknown) => {
          res.statusCode = code;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(body));
        };
        const id = (req.url ?? '/').replace(/^\//, '').replace(/\?.*$/, '');
        if (!id) {
          send(200, readdirSync(dir).filter((f) => f.endsWith('.ts') && !NOT_SHIPS.includes(f)).map((f) => f.slice(0, -3)).sort());
          return;
        }
        if (!ID.test(id)) {
          send(400, { error: 'bad ship id' });
          return;
        }
        const file = new URL(`${id}.ts`, dir);
        if (req.method === 'GET') {
          server
            .ssrLoadModule(`/src/content/ships/${id}.ts`)
            .then((mod) => {
              const entry = Object.entries(mod).find(([, v]) => v && typeof v === 'object' && 'decks' in (v as object));
              if (!entry) send(404, { error: 'no plan in that file' });
              else send(200, { name: entry[0], data: entry[1] });
            })
            .catch((e: unknown) => send(500, { error: String(e) }));
          return;
        }
        if (req.method === 'POST') {
          let body = '';
          req.on('data', (c: Buffer) => (body += c.toString('utf8')));
          req.on('end', () => {
            try {
              const { source } = JSON.parse(body) as { source: string };
              const old = existsSync(file) ? readFileSync(file, 'utf8') : `// The ${id} (SPEC 8.9), made in the ship builder.\n`;
              const head = old.split('\n').filter((_, i, all) => all.slice(0, i + 1).every((l) => l.startsWith('//'))).join('\n');
              writeFileSync(file, `${head}\n\n${source}`);
              send(200, { ok: true });
            } catch (e) {
              send(500, { error: String(e) });
            }
          });
          return;
        }
        send(405, { error: 'GET or POST' });
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [shipEndpoint()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_COMMIT__: JSON.stringify(commit()),
  },
  build: {
    target: 'es2022',
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // CI runs 2.5x to 5x slower than a laptop (SPEC 17.6; the bots' tests were 5x on 2026-12-05). A test over
    // about a second here gets its own explicit timeout, of at least ten times what it takes here.
    testTimeout: 20000,
    setupFiles: ['tests/setup.ts'],
  },
});
