import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 页面、图标和 manifest 都是公开静态资源。开发时把接口转给本地 Worker。
const proxy = { '/api': 'http://127.0.0.1:8788' }

export default defineConfig({
  plugins: [vue()],
  server: { proxy },
  preview: { proxy },
})
