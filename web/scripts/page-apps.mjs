import {build} from 'esbuild';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pageEntries} from '../src/site-path.js';

const root = fileURLToPath(new URL('../public/', import.meta.url));

// Bundle each page's side effects in document order. Keep the full source
// graph available for other routes, on-demand tools and older open tabs.
export async function buildPageApps({write=true}={}) {
  const apps = {};
  for (const [page, modules] of Object.entries(pageEntries)) {
    const outfile = resolve(root, page + '-app.js');
    const contents = ["import './app.js';", ...modules.map(name => `import './modules/${name}.js';`)].join('\n');
    const result = await build({
      stdin: {contents, resolveDir:root}, outfile, bundle:true, write,
      format:'esm', target:'es2022', minify:true, charset:'utf8',
      external:[
        'modules/agent-ui.js', 'modules/compare-ui.js', 'modules/content-ui.js',
        'modules/share-render.js', 'modules/share-guide-model.js', 'vendor/fflate/fflate.mjs',
        ...(page === 'city' ? ['modules/rank-ui.js'] : []),
      ].map(name => resolve(root, name)),
    });
    if (!write) apps[page] = result.outputFiles[0].text;
  }
  return apps;
}
