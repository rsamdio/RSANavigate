import { defineConfig, build as viteBuild, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

const commonAlias = {
  '@serverless-tour/common': path.resolve(__dirname, '../common/src')
};

/**
 * Classic MV3 content scripts cannot load ES module chunks (`import ... from "./x.js"`).
 * Build contentScript.js as a self-contained IIFE after the main multi-entry bundle.
 */
function buildContentScriptIife(): Plugin {
  return {
    name: 'build-content-script-iife',
    apply: 'build',
    async closeBundle() {
      await viteBuild({
        configFile: false,
        root: __dirname,
        resolve: { alias: commonAlias },
        build: {
          emptyOutDir: false,
          outDir: 'dist',
          lib: {
            entry: path.resolve(__dirname, 'src/content/recorder.ts'),
            name: 'NavigateContentScript',
            formats: ['iife'],
            fileName: () => 'contentScript.js'
          },
          rollupOptions: {
            output: {
              inlineDynamicImports: true,
              extend: true
            }
          }
        },
        logLevel: 'warn'
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), buildContentScriptIife()],
  resolve: {
    alias: commonAlias
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        popup: path.resolve(__dirname, 'popup.html'),
        serviceWorker: path.resolve(__dirname, 'src/background/serviceWorker.ts')
        // contentScript is built separately as IIFE via buildContentScriptIife plugin
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: '[name].js',
        assetFileNames: '[name].[ext]'
      }
    }
  },
  envDir: '../../'
});
