// Rules the security team sets, plus file classification.

export interface RulesConfig {
  /** Paths that always need a person (glob-ish: ** and * supported). */
  protectedPaths: string[];
  /** A PR above this many changed lines gets a split proposal and cannot be green. */
  splitAboveLines: number;
  /** A PR above this many changed lines cannot be green even if the model likes it. */
  greenMaxLines: number;
}

export const DEFAULT_RULES: RulesConfig = {
  protectedPaths: [
    '**/auth/**', '**/*auth*.*', '**/*session*.*', '**/*password*.*', '**/*token*.*',
    '**/payment*/**', '**/billing/**', '**/*payment*.*', '**/*billing*.*',
    '**/security/**', '**/*crypto*.*', '**/migrations/**', '**/*.sql',
    '.github/workflows/**', 'infra/**', '**/terraform/**', '**/Dockerfile', '**/*.tf',
  ],
  splitAboveLines: 400,
  greenMaxLines: 200,
};

export function globToRegExp(glob: string): RegExp {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i++;
        if (glob[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*';
      } else re += '[^/]*';
    } else if ('.+?^${}()|[]\\'.includes(c)) re += '\\' + c;
    else re += c;
  }
  return new RegExp('^' + re + '$', 'i');
}

export function matchesAny(path: string, globs: string[]): string | null {
  for (const g of globs) if (globToRegExp(g).test(path)) return g;
  return null;
}

export type FileClass = 'test' | 'docs' | 'deps' | 'ci' | 'generated' | 'config' | 'source' | 'asset';

export function classifyFile(path: string): FileClass {
  const p = path.toLowerCase();
  const base = p.split('/').pop() ?? p;
  if (/(^|\/)(pnpm-lock\.yaml|yarn\.lock|package-lock\.json|bun\.lockb?)$/.test(p)) return 'deps';
  if (base === 'package.json') return 'deps';
  if (/(^|\/)(__tests__|tests?|e2e|spec|__snapshots__|fixtures)\//.test(p) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(p) || p.endsWith('.snap')) return 'test';
  if (/\.(md|mdx|txt|rst)$/.test(p) || /(^|\/)(docs?|www|website|apps\/docs)\//.test(p) || base === 'license' || base === 'changelog.md') return 'docs';
  if (p.startsWith('.github/') || p.startsWith('.circleci/') || base === '.gitlab-ci.yml') return 'ci';
  if (/(^|\/)(dist|build|generated|__generated__)\//.test(p) || /\.(min\.js|d\.ts\.map|map)$/.test(p)) return 'generated';
  if (/\.(png|jpe?g|gif|svg|ico|webp|woff2?|ttf|mp4|lottie)$/.test(p)) return 'asset';
  if (/\.(json|ya?ml|toml|ini|env|config\.[cm]?[jt]s)$/.test(base) || /^(\.|tsconfig|eslint|prettier|vite\.config|vitest\.config|jest\.config|turbo)/.test(base)) return 'config';
  return 'source';
}

export function isBotAuthor(author: string): boolean {
  return /\[bot\]|^(renovate|dependabot|github-actions|changeset|semantic-release)|bot@|noreply@github\.com.*bot/i.test(author);
}
