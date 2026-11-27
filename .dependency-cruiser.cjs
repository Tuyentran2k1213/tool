module.exports = {
  forbidden: [
    { name: 'no-cycles', severity: 'error', from: {}, to: { circular: true } },
    {
      name: 'no-ui-server-imports',
      severity: 'error',
      from: { path: '^frontend/' },
      to: { path: '^backend/' },
    },
    {
      name: 'no-server-ui-imports',
      severity: 'error',
      from: { path: '^backend/' },
      to: { path: '^frontend/' },
    },
    {
      name: 'providers-isolated-from-http',
      severity: 'error',
      from: { path: '^backend/providers/' },
      to: { path: '^backend/(app|main|auth|channels|posts|devices|delivery|oauth)\\.mjs$' },
    },
    {
      name: 'storage-is-leaf',
      severity: 'error',
      from: { path: '^backend/storage\\.mjs$' },
      to: { path: '^backend/(?!policy|i18n)' },
    },
    {
      name: 'api-never-imports-tests',
      severity: 'error',
      from: { path: '^(backend|frontend/src)/' },
      to: { path: '(^test/|\\.test\\.)' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(node_modules|/dist/|frontend/src/.*\\.test\\.)' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'frontend/tsconfig.json' },
  },
}
