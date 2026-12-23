import { createServer } from 'vite';

/** A Vite dev server on a game's folder, on any free port. */
export async function serve(root) {
  const server = await createServer({ root, logLevel: 'error', server: { port: 0 } });
  await server.listen();
  // @ts-expect-error: `resolvedUrls` is only null before the server listens.
  return { url: server.resolvedUrls.local[0], close: () => server.close() };
}
