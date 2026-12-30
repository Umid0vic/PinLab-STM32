import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

function bloodModel() {
  const source = new URL('../engine/blood/peripherals.wasm', import.meta.url)
  return {
    name: 'pinlab-blood-model',
    configureServer(server) {
      server.middlewares.use('/blood-model.wasm', (request, response) => {
        response.setHeader('Content-Type', 'application/wasm')
        response.end(readFileSync(source))
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'blood-model.wasm', source: readFileSync(source) })
    },
  }
}
export default defineConfig({
  plugins: [react(), bloodModel()],
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'editor', test: /node_modules\/(?:@codemirror|@lezer)\// },
            { name: 'lessons', test: /src\/(?:cLessons|halLessons|lessons)\.js$/ },
          ],
        },
      },
    },
  },
})
