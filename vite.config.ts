import { defineConfig } from 'vite';
import { minifyThreeGlslPlugin } from './src/build/minifyThreeGlsl';

export default defineConfig({
  base: './',
  plugins: [minifyThreeGlslPlugin()],
  build: {
    minify: 'terser',
    terserOptions: {
      compress: {
        passes: 2,
        drop_console: true,
        drop_debugger: true,
      },
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.replace(/\\/g, '/').includes('/node_modules/three/')) {
            return 'three';
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
  },
});
