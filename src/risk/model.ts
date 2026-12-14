// A small, explainable logistic regression. Trained per team on its own history.
import { FEATURE_NAMES, type FeatureName } from './features.js';

export interface ModelFile {
  version: 1;
  trainedOn: string;
  trainedAt: string;
  examples: number;
  badRate: number;
  mean: number[];
  std: number[];
  weights: number[];
  bias: number;
  greenThreshold: number;
  redThreshold: number;
  /** 101 quantiles of training scores, to say "riskier than N% of past PRs". */
  quantiles?: number[];
}

export function sigmoid(z: number) { return 1 / (1 + Math.exp(-z)); }

export function train(X: number[][], y: number[], opts = { epochs: 600, lr: 0.1, l2: 0.01 }) {
  const d = X[0].length, n = X.length;
  const mean = Array(d).fill(0), std = Array(d).fill(0);
  for (const r of X) r.forEach((v, j) => (mean[j] += v / n));
  for (const r of X) r.forEach((v, j) => (std[j] += (v - mean[j]) ** 2 / n));
  for (let j = 0; j < d; j++) std[j] = Math.sqrt(std[j]) || 1;
  const Z = X.map(r => r.map((v, j) => (v - mean[j]) / std[j]));
  const pos = y.reduce((a, b) => a + b, 0);
  // Balance the classes so a rare outcome (reverts are rare) still shapes the weights.
  const wPos = n / (2 * Math.max(pos, 1)), wNeg = n / (2 * Math.max(n - pos, 1));
  const w = Array(d).fill(0); let b = 0;
  for (let e = 0; e < opts.epochs; e++) {
    const gw = Array(d).fill(0); let gb = 0;
    for (let i = 0; i < n; i++) {
      const p = sigmoid(b + Z[i].reduce((s, v, j) => s + v * w[j], 0));
      const sw = y[i] ? wPos : wNeg;
      const err = (p - y[i]) * sw;
      for (let j = 0; j < d; j++) gw[j] += err * Z[i][j];
      gb += err;
    }
    for (let j = 0; j < d; j++) w[j] -= opts.lr * (gw[j] / n + opts.l2 * w[j]);
    b -= opts.lr * gb / n;
  }
  return { mean, std, weights: w, bias: b };
}

export function score(model: Pick<ModelFile, 'mean' | 'std' | 'weights' | 'bias'>, x: number[]): number {
  return sigmoid(model.bias + x.reduce((s, v, j) => s + ((v - model.mean[j]) / model.std[j]) * model.weights[j], 0));
}

/** Which features pushed this PR's score up or down the most. */
export function explain(model: ModelFile, x: number[], top = 3) {
  const contrib = x.map((v, j) => ({ name: FEATURE_NAMES[j] as FeatureName, high: v > model.mean[j], c: ((v - model.mean[j]) / model.std[j]) * model.weights[j] }));
  contrib.sort((a, b) => Math.abs(b.c) - Math.abs(a.c));
  return contrib.slice(0, top);
}

export const FEATURE_LABELS: Record<FeatureName, [string, string]> = {
  logLines: ['many changed lines', 'few changed lines'],
  logFiles: ['many files', 'few files'],
  logDirs: ['spans many folders', 'stays in one folder'],
  testsTouched: ['tests changed', 'no tests changed'],
  srcWithoutTests: ['code changed without tests', 'tests come with the code'],
  docsOrTestsOnly: ['only docs or tests', 'touches running code'],
  depsOnly: ['dependency bump only', 'not just a dependency bump'],
  newFileShare: ['mostly new files', 'edits existing files'],
  dirBadRate: ['folder with past reverts or quick fixes', 'folder with a clean history'],
  fileBadRate: ['files with past reverts or quick fixes', 'files with a clean history'],
  authorLogPrior: ['author has many merged PRs here', 'author is new to this repo'],
  authorBadRate: ['author\'s PRs were reverted or fixed before', 'author\'s past PRs held up'],
  isBot: ['written by a bot', 'written by a person'],
  configOrCi: ['changes config or CI', 'no config or CI changes'],
};

export function describe(name: FeatureName, contribution: number, high: boolean): string {
  const [hi, lo] = FEATURE_LABELS[name];
  return `${contribution > 0 ? 'raises' : 'lowers'} risk: ${high ? hi : lo}`;
}

export function percentile(model: ModelFile, p: number): number | null {
  if (!model.quantiles) return null;
  let i = 0; while (i < 100 && model.quantiles[i + 1] <= p) i++;
  return i;
}
