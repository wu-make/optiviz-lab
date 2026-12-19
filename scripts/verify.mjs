import { createServer } from 'vite';
const server = await createServer({
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
});
try {
  await server.ssrLoadModule('/scripts/verify-notes.ts');
  await server.ssrLoadModule('/scripts/verify-field.ts');
  await server.ssrLoadModule('/scripts/verify-all.ts');
} finally {
  await server.close();
}
