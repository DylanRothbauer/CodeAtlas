import js from '@eslint/js'
import vue from 'eslint-plugin-vue'
export default [
  {
    ignores: [
      '**/node_modules/**',
      'dist/**',
      '.local/**',
      '.firebase/**',
      'coverage/**',
    ],
  },
  js.configs.recommended,
  ...vue.configs['flat/essential'],
  {
    files: ['scripts/*.js'],
    languageOptions: {
      globals: { fetch: 'readonly', AbortSignal: 'readonly' },
    },
  },
]
