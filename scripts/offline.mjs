// Self-contained, double-clickable copy. Keep the two stylesheets isolated.
import { build } from 'vite';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const html = await readFile('index.html', 'utf8');
const bundles = [];
for (const entry of ['src/main.ts', 'src/field/lab.ts']) {
  const result = await build({
    configFile: false, logLevel: 'error',
    build: { write: false, cssCodeSplit: false, target: 'es2022', assetsInlineLimit: 10 ** 7,
      rolldownOptions: { input: entry, output: { format: 'iife' } } }
  });
  const css = result.output.find(x => x.fileName.endsWith('.css')).source;
  const js = result.output.find(x => x.type === 'chunk').code;
  bundles.push(`{const style=document.createElement('style');style.textContent=${JSON.stringify(css)};document.head.append(style);\n${js}\n}`);
}
const routing = (await readFile('src/entry.ts','utf8')).split('if (classic)')[0];
const body = `${routing} if(classic) ${bundles[0]} else ${bundles[1]}`.replace(/<\/script/gi, '<\\/script');
await mkdir('dist', {recursive: true});
await writeFile('dist/OptiViz-Lab.html', html.replace(/<script type="module" src="\/src\/entry.ts"><\/script>/, () => `<script>${body}</script>`));
console.log('Built dist/OptiViz-Lab.html');
