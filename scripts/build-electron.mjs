import esbuild from 'esbuild';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isWatch = process.argv.includes('--watch');

const ctx = await esbuild.context({
  entryPoints: [
    path.join(__dirname, '../electron/main.ts'),
    path.join(__dirname, '../electron/preload.ts')
  ],
  outdir: path.join(__dirname, '../dist-electron'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  external: ['electron'],
  outExtension: { '.js': '.cjs' },   // force .cjs so Node respects "type":"module" in pkg.json
});

if (isWatch) {
  await ctx.watch();
  console.log('Esbuild is watching electron files...');
} else {
  await ctx.rebuild();
  await ctx.dispose();
  console.log('Esbuild compiled electron files successfully.');
}
