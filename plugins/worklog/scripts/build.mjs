import { build } from 'esbuild'

await build({
  entryPoints: ['src/client.jsx'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  loader: { '.jsx': 'jsx' },
  outfile: 'lib/client.js',
  external: ['react'],
  logLevel: 'silent',
})
