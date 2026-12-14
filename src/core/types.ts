// Shared types for the whole pipeline.

export interface ChangedFile {
  path: string;
  added: number;
  deleted: number;
  /** Line ranges changed in the new version of the file (1-based, inclusive). */
  newRanges?: Array<[number, number]>;
  /** Line ranges removed from the old version of the file (1-based, inclusive). */
  oldRanges?: Array<[number, number]>;
  status?: 'added' | 'deleted' | 'modified' | 'renamed';
}

export interface PullRequest {
  repo: string;
  number: number;
  title: string;
  author: string;
  isBot: boolean;
  mergedAt: string; // ISO
  sha: string;
  files: ChangedFile[];
}

export type Lane = 'green' | 'yellow' | 'red';

export interface Reason {
  kind: 'rule' | 'model' | 'evidence' | 'split';
  effect: 'block' | 'raise' | 'lower' | 'info';
  text: string;
}

export interface RiskResult {
  lane: Lane;
  probability: number; // modelled chance of a bad outcome (revert or quick fix)
  reasons: Reason[];
  features: Record<string, number>;
}
