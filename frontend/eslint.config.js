import js from '@eslint/js'
import ts from 'typescript-eslint'
import vue from 'eslint-plugin-vue'
import globals from 'globals'
export default ts.config(
  { ignores: ['dist/**', 'node_modules/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...vue.configs['flat/essential'],
  {
    files: ['src/**/*.vue'],
    languageOptions: { parserOptions: { parser: ts.parser, extraFileExtensions: ['.vue'] } },
    rules: {
      'vue/multi-word-component-names': 'off',
      'vue/no-bare-strings-in-template': [
        'error',
        { allowlist: ['＋', '·', '–', '/', '(', ')', ',', '· ', ':'] },
      ],
    },
  },
  { files: ['src/**/*.{ts,vue}'], languageOptions: { globals: globals.browser } },
  {
    files: ['src/api.ts', 'src/composables/useStudio.ts', 'src/features/posts/editor.ts'],
    rules: {
      'no-magic-numbers': [
        'error',
        { ignore: [0, 1, 2, 10, 16, 401], ignoreArrayIndexes: true, ignoreDefaultValues: true },
      ],
    },
  },
)
