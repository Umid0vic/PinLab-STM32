import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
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
