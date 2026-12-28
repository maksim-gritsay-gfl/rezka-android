import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createRezkaProxy } from './scripts/rezkaProxy.ts';
import { fileURLToPath } from 'node:url';

// rezka.js 1.0.4 exposes only its Node entry point. Load the parser modules
// directly so got, pino and the Node cookie jar stay out of the WebView.
const rezkaRoot = fileURLToPath(new URL('./node_modules/rezka.js/dist/src/', import.meta.url));
function rezkaBrowser(): Plugin {
  return {
    name: 'rezka-browser',
    enforce: 'pre',
    transform(code, id) {
      const path = id.split('?')[0];
      if (path.endsWith('/rezka.js/dist/src/parsers/utils.js')) {
        return code.replace("import { logger } from '../logger';",
          "import { Buffer } from 'buffer'; const logger = { warn() {} };");
      }
      if (path.endsWith('/rezka.js/dist/src/parsers/movie.js')) {
        // Never evaluate mirror-supplied initCDNSeriesEvents arguments.
        const unsafe = 'new Function(`return [${argsString}]`)()';
        if (!code.includes(unsafe)) this.error('Review rezka.js movie parser before upgrading');
        return code.replace(unsafe, "JSON.parse('[' + argsString + ']')");
      }
    }
  };
}
function localContentProxy():Plugin {
  return {name:'rezka-preview-content',configureServer(server) {
    server.middlewares.use('/api/rezka',createRezkaProxy());
  }};
}
export default defineConfig({plugins:[rezkaBrowser(),react(),localContentProxy()],
  resolve:{alias:[{find:/^rezka\.js\//,replacement:rezkaRoot}]},
  optimizeDeps:{exclude:['rezka.js'],include:['cheerio','buffer']},
  ssr:{noExternal:['rezka.js']},server:{port:5173,strictPort:true},build:{target:'es2020'},test:{environment:'jsdom',include:['tests/**/*.test.ts']}});
