import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 构建时把图标直接写进页面和 manifest（data: 网址），不用再单独去取
// （以前整个站点在 Cloudflare Access 后面，单独取图标会拿到登录页；现在登录只管 /api/admin/*，留着也没坏处）
const dataUrl = (file, type) => `data:${type};base64,${readFileSync(new URL(`./public/jobhunt/${file}`, import.meta.url)).toString('base64')}`

const inlineIcons = () => ({
  name: 'inline-icons',
  transformIndexHtml: (html) =>
    html
      .replace('href="/jobhunt/apple-touch-icon.png"', `href="${dataUrl('apple-touch-icon.png', 'image/png')}"`)
      .replace('href="/favicon.svg"', `href="${dataUrl('logo.svg', 'image/svg+xml')}"`),
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'jobhunt/manifest.webmanifest',
      source: JSON.stringify(
        {
          name: '就活后台',
          short_name: '就活',
          start_url: '/#/',
          scope: '/',
          display: 'standalone',
          background_color: '#faf8f5',
          theme_color: '#faf8f5',
          icons: [
            { src: dataUrl('icon-192.png', 'image/png'), sizes: '192x192', type: 'image/png' },
            { src: dataUrl('icon-512.png', 'image/png'), sizes: '512x512', type: 'image/png' },
            { src: dataUrl('logo.svg', 'image/svg+xml'), sizes: 'any', type: 'image/svg+xml' },
          ],
        },
        null,
        2,
      ),
    })
  },
})

export default defineConfig({
  plugins: [vue(), inlineIcons()],
})
