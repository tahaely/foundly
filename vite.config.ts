import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { description, homeTitle, languages, localeUrl, socialDescription, socialLocales, translate } from './src/i18n/config'

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function localePages(): Plugin {
  return {
    name: 'foundly-localized-pages',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const index = bundle['index.html']
        if (index?.type !== 'asset') return
        for (const language of languages.filter(value => value !== 'en')) {
          const translateText = (text: string) => escapeHtml(translate(language, text))
          const html = String(index.source)
            .replace('<html lang="en" dir="ltr">', `<html lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}">`)
            .replaceAll(homeTitle, translateText(homeTitle))
            .replaceAll(description, translateText(description))
            .replaceAll(socialDescription, translateText(socialDescription))
            .replaceAll('Keys and a green key fob resting on a wooden bench', translateText('Keys and a green key fob resting on a wooden bench'))
            .replace(`property="og:url" content="${localeUrl('en')}"`, `property="og:url" content="${localeUrl(language)}"`)
            .replace(`rel="canonical" href="${localeUrl('en')}"`, `rel="canonical" href="${localeUrl(language)}"`)
            .replace(/<meta property="og:locale(?::alternate)?"[^>]*>\s*/g, '')
            .replace('</head>', [
              `<meta property="og:locale" content="${socialLocales[language]}" />`,
              ...languages.filter(value => value !== language).map(value => `<meta property="og:locale:alternate" content="${socialLocales[value]}" />`),
              '</head>',
            ].join('\n    '))
          this.emitFile({ type: 'asset', fileName: `${language}/index.html`, source: html })
        }
      },
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localePages()],
  build: { rollupOptions: { output: { manualChunks: { supabase: ['@supabase/supabase-js'] } } } },
})
