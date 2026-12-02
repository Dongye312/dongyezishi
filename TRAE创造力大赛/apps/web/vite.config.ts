import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

/**
 * 将入口 JS 与 CSS 内联进 index.html,
 * 让 dist/index.html 可以直接双击用浏览器打开(file:// 下也能运行)。
 */
function inlineSingleFile(): Plugin {
  return {
    name: 'inline-single-file',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const html = Object.values(bundle).find(
        (item) => item.type === 'asset' && item.fileName.endsWith('.html'),
      );
      if (!html || typeof html.source !== 'string') return;

      const entry = Object.values(bundle).find(
        (item) => item.type === 'chunk' && item.isEntry,
      );
      const css = Object.values(bundle).find(
        (item) => item.type === 'asset' && item.fileName.endsWith('.css'),
      );

      let source = html.source;

      if (entry) {
        const code = entry.code.replace(/<\/script/gi, '<\\/script');
        source = source.replace(
          /<script[^>]*src="[^"]*"[^>]*><\/script>/,
          () => `<script type="module">${code}</script>`,
        );
        delete bundle[entry.fileName];
      }

      if (css && typeof css.source === 'string') {
        const style = css.source;
        source = source.replace(/<link[^>]*href="[^"]*"[^>]*>/, () => `<style>${style}</style>`);
        delete bundle[css.fileName];
      }

      html.source = source;
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), inlineSingleFile()],
  build: {
    rollupOptions: {
      output: { inlineDynamicImports: true },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@sameplace/contracts': path.resolve(__dirname, '../../packages/contracts/src/index.ts'),
    },
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});