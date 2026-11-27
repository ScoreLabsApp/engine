import react from '@vitejs/plugin-react';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { type Plugin, defineConfig } from 'vite';
import dts from 'vite-plugin-dts';

/**
 * Dev server only: pen strokes drawn on another device (a tablet on the same network) are
 * appended to a file on this machine, so recognition can be tuned on real handwriting. The
 * viewer posts here only when `import.meta.env.DEV`; a production build has neither end.
 */
function penLogPlugin(): Plugin {
  const file = path.join(os.tmpdir(), 'scorelabs-pen-log.jsonl');
  return {
    name: 'scorelabs-pen-log',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__pen-log', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }

        let body = '';
        req.on('data', (chunk: Buffer) => {
          if (body.length < 2_000_000) body += chunk.toString();
        });
        req.on('end', () => {
          fs.appendFile(file, body.replace(/\n/g, ' ') + '\n', () => {
            res.statusCode = 204;
            res.end();
          });
        });
      });
      server.config.logger.info(`  pen stroke log: ${file}`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const isLib = mode === 'lib' || process.env.VITE_BUILD_MODE === 'lib';

  return {
    // The API host lives in the repo-root `.env`, the same file the website reads. Without
    // this the viewer never saw `VITE_API_URL` and silently fell back to the production
    // lambda, so a local dev session sent its local JWT to production and got 401s.
    envDir: path.resolve(__dirname, '../../'),
    // The npm library must not carry `public/` (sample scores, drum samples, AMT models and
    // the gitignored audit-library): those belong to the standalone app at viewer.scorelabs.app.
    publicDir: isLib ? false : 'public',
    resolve: {
      alias: {
        '@scorelabs/core': path.resolve(__dirname, '../core/src'),
      },
    },
    plugins: [
      react(),
      penLogPlugin(),
      isLib &&
        dts({
          insertTypesEntry: true,
          include: ['src', 'models', 'layouts', 'rendering', 'importers', 'audio'],
        }),
    ].filter(Boolean),
    define: {
      global: 'globalThis',
    },
    worker: {
      format: 'es',
    },
    optimizeDeps: {
      exclude: ['onnxruntime-node', 'onnxruntime-web'],
    },
    build: isLib
      ? {
          outDir: 'dist',
          lib: {
            entry: 'src/index.ts',
            name: 'ScoreLabsViewer',
            fileName: (format) => `score-viewer.${format === 'es' ? 'js' : 'umd.cjs'}`,
          },
          rollupOptions: {
            external: [
              'react',
              'react-dom',
              '@emotion/react',
              '@emotion/styled',
              '@mui/material',
              '@mui/icons-material',
              'onnxruntime-web',
              'onnxruntime-node',
            ],
            output: {
              globals: {
                react: 'React',
                'react-dom': 'ReactDOM',
                '@emotion/react': 'emotionReact',
                '@emotion/styled': 'emotionStyled',
                '@mui/material': 'MaterialUI',
                '@mui/icons-material': 'MaterialIcons',
              },
            },
          },
        }
      : {
          outDir: 'dist',
          // Standard app build produces index.html and assets
          rollupOptions: {
            input: {
              main: path.resolve(__dirname, 'index.html'),
            },
          },
        },
    server: {
      port: 3000,
      open: true,
    },
  };
});
