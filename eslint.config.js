import js from '@eslint/js'
import globals from 'globals'
export default [
  {
    ignores: [
      'node_modules/**',
      'frontend/**',
      'agent/dist/**',
      'data/**',
      'coverage/**',
      'reports/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.mjs', '*.js'],
    languageOptions: { globals: globals.node },
    rules: {
      eqeqeq: ['error', 'smart'],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-duplicate-imports': 'error',
      'no-unreachable-loop': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-control-regex': 'off',
    },
  },
  {
    files: ['backend/**/*.{js,mjs}'],
    rules: {
      'no-magic-numbers': [
        'warn',
        {
          ignore: [
            -1, 0, 1, 2, 10, 16, 32, 64, 100, 128, 200, 201, 204, 302, 400, 401, 403, 404, 405, 408,
            409, 413, 415, 429, 500, 502, 503,
          ],
          ignoreArrayIndexes: true,
          ignoreDefaultValues: true,
          ignoreNumericLiteralTypes: true,
          detectObjects: false,
        },
      ],
    },
  },
]
