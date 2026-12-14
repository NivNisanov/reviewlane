// Build one version (base or head) of the sample app into runnable bundles.
import { build } from 'esbuild';
import { existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { globSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOL_NODE_MODULES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'node_modules');

export interface Built { apiEntry?: string; webDir?: string; tests: string[] }

export async function buildVersion(root: string, cfg: any, outDir: string): Promise<Built> {
  mkdirSync(outDir, { recursive: true });
  const res: Built = { tests: [] };
  const common = { bundle: true, logLevel: 'silent' as const, nodePaths: [join(root, 'node_modules'), TOOL_NODE_MODULES] };
  if (cfg.api?.build && existsSync(join(root, cfg.api.build))) {
    res.apiEntry = join(outDir, 'api.mjs');
    await build({ ...common, entryPoints: [join(root, cfg.api.build)], outfile: res.apiEntry, platform: 'node', format: 'esm' });
  }
  if (cfg.web?.build && existsSync(join(root, cfg.web.build))) {
    res.webDir = join(outDir, 'web');
    mkdirSync(res.webDir, { recursive: true });
    await build({ ...common, entryPoints: [join(root, cfg.web.build)], outfile: join(res.webDir, 'app.js'), platform: 'browser',
      format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, minify: true });
    copyFileSync(join(root, cfg.web.html), join(res.webDir, 'index.html'));
  }
  if (cfg.tests) {
    const files = globSync(cfg.tests, { cwd: root });
    mkdirSync(join(outDir, 'tests'), { recursive: true });
    for (const f of files) {
      const out = join(outDir, 'tests', basename(f).replace(/\.ts$/, '.mjs'));
      await build({ ...common, entryPoints: [join(root, f)], outfile: out, platform: 'node', format: 'esm' });
      res.tests.push(out);
    }
  }
  return res;
}
