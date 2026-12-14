// Combine security rules, the history model and run evidence into one lane.
import type { Lane, PullRequest, Reason, RiskResult } from '../core/types.js';
import { FEATURE_NAMES, features, summarize, type History } from './features.js';
import { describe, explain, percentile, score, type ModelFile } from './model.js';
import { classifyFile, type RulesConfig } from './rules.js';

export interface EvidenceSignal {
  testsFailed: number;
  testsPassed: number;
  apiChanged: number; // responses that differ old vs new
  apiTotal: number;
  uiChanged: number; // page regions that differ
  uiTotal: number;
  noisyFields: number;
  /** Tests that failed on the old code too. ReviewLane cannot tell whether they cover this change. */
  testsAlreadyFailing?: number;
}

export function decideLane(pr: PullRequest, hist: History, model: ModelFile, rules: RulesConfig, ev?: EvidenceSignal): RiskResult {
  const reasons: Reason[] = [];
  const s = summarize(pr, rules);
  const f = features(pr, hist, rules);
  const x = FEATURE_NAMES.map(n => f[n]);
  const p = score(model, x);

  let lane: Lane = p <= model.greenThreshold ? 'green' : p >= model.redThreshold ? 'red' : 'yellow';
  reasons.push({ kind: 'model', effect: lane === 'green' ? 'lower' : 'raise',
    text: `History model: riskier than ${percentile(model, p) ?? '?'}% of past PRs (score ${p.toFixed(2)}; green up to ${model.greenThreshold.toFixed(2)}, red from ${model.redThreshold.toFixed(2)})` });
  for (const e of explain(model, x)) reasons.push({ kind: 'model', effect: e.c > 0 ? 'raise' : 'lower', text: describe(e.name, e.c, e.high) });

  if (s.protectedHit) { lane = 'red'; reasons.unshift({ kind: 'rule', effect: 'block', text: `Protected path always needs a person: ${s.protectedHit}` }); }
  const size = s.testLines ? `${s.codeLines} changed lines of code (plus ${s.testLines} of tests, which don't count)` : `${s.codeLines} changed lines`;
  if (s.codeLines > rules.splitAboveLines) { lane = 'red'; reasons.unshift({ kind: 'split', effect: 'block', text: `${size} is over the ${rules.splitAboveLines}-line limit, so a stack split is proposed` }); }
  else if (lane === 'green' && s.codeLines > rules.greenMaxLines) { lane = 'yellow'; reasons.unshift({ kind: 'rule', effect: 'raise', text: `${size} is over the ${rules.greenMaxLines}-line green limit` }); }

  if (ev) {
    if (ev.testsFailed > 0) { lane = 'red'; reasons.unshift({ kind: 'evidence', effect: 'block', text: `${ev.testsFailed} test${ev.testsFailed > 1 ? 's' : ''} failed` }); }
    // A code change whose tests could not run, or ran broken, was never checked: it needs a person.
    const codeChanged = pr.files.some(f => classifyFile(f.path) === 'source');
    const unverified = codeChanged && (ev.testsPassed + ev.testsFailed === 0 ? 'no tests ran for this code'
      : (ev.testsAlreadyFailing ?? 0) > 0 ? `${ev.testsAlreadyFailing} test${ev.testsAlreadyFailing! > 1 ? 's' : ''} could not run properly (they failed before this PR too), so the change may not be checked` : '');
    if (unverified && lane === 'green') { lane = 'yellow'; reasons.unshift({ kind: 'evidence', effect: 'raise', text: `Not green because ${unverified}` }); }
    const changed = ev.apiChanged + ev.uiChanged;
    if (changed > 0 && lane === 'green') { lane = 'yellow'; reasons.unshift({ kind: 'evidence', effect: 'raise', text: `Behavior changed (${ev.apiChanged} API responses, ${ev.uiChanged} page areas), so a person confirms it` }); }
    else if (changed === 0 && ev.testsFailed === 0) reasons.push({ kind: 'evidence', effect: 'lower', text: `No behavior change across ${ev.apiTotal} replayed requests and ${ev.uiTotal} pages; ${ev.testsPassed} tests passed` });
    else if (changed > 0) reasons.push({ kind: 'evidence', effect: 'info', text: `${ev.apiChanged} of ${ev.apiTotal} replayed responses and ${ev.uiChanged} page areas changed` });
  }
  return { lane, probability: p, reasons, features: f };
}
