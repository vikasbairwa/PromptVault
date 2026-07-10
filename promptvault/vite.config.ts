import { defineConfig, build as viteBuild, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'path'

interface EntryChunkInfo {
  name: string | null
}

const buildContentScriptPlugin = (): Plugin => ({
  name: 'build-content-script-iife',
  closeBundle: async () => {
    await viteBuild({
      configFile: false,
      build: {
        outDir: 'dist',
        emptyOutDir: false,
        lib: {
          entry: resolve(__dirname, 'src/contentScript.tsx'),
          formats: ['iife'],
          name: 'PromptVaultContent',
          fileName: () => 'contentScript.js',
        },
        rollupOptions: {
          output: {
            inlineDynamicImports: true,
            extend: true,
          },
        },
      },
    })
  },
})

export default defineConfig({
  plugins: [react(), tailwindcss(), buildContentScriptPlugin()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, 'popup.html'),
        background: resolve(__dirname, 'src/background.ts'),
      },
      output: {
        entryFileNames: (chunkInfo: EntryChunkInfo) => {
          if (chunkInfo.name === 'background') {
            return '[name].js'
          }
          return 'assets/[name]-[hash].js'
        },
        assetFileNames: '[name].[ext]',
        chunkFileNames: 'assets/[name]-[hash].js',
      },
    },
  },
})
