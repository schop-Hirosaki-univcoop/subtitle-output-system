import { defineConfig } from 'vite';
import { resolve } from 'path';
import vue from '@vitejs/plugin-vue';
import { copyrightYears } from './tools/build/copyright-years.mjs';

/** 各ページのフッター（ただの HTML）の %COPYRIGHT_YEARS% に年を入れる */
function copyrightYearsPlugin() {
  return {
    name: 'copyright-years',
    transformIndexHtml(html) {
      return html.replaceAll('%COPYRIGHT_YEARS%', copyrightYears());
    }
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [vue(), copyrightYearsPlugin()],
  // Vue の部品のフッターの年（HTML の %COPYRIGHT_YEARS% と同じ値）
  define: { __COPYRIGHT_YEARS__: JSON.stringify(copyrightYears()) },
  
  // GitHub Pages 用のベースパス設定
  // リポジトリ名に合わせて設定
  base: '/subtitle-output-system/',
  
  // Multi-page application の設定
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        operator: resolve(__dirname, 'operator.html'),
        display: resolve(__dirname, 'display.html'),
        display2: resolve(__dirname, 'display2.html'),
        login: resolve(__dirname, 'login.html'),
        questionForm: resolve(__dirname, 'question-form.html'),
        glForm: resolve(__dirname, 'gl-form.html'),
        notFound: resolve(__dirname, '404.html'),
      },
    },
    outDir: 'dist',
  },
  
  // 開発サーバーの設定
  server: {
    port: 3000,
    open: true,
  },
  
  // パスの解決設定
  resolve: {
    alias: {
      '@': resolve(__dirname, './'),
    },
  },
});

