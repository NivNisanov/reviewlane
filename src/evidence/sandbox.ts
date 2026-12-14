// Environment for running a PR's own code (its build, tests and API server). It carries no
// tokens or secrets from the runner, so code in a PR cannot read the token ReviewLane posts with.
export function prCodeEnv(): NodeJS.ProcessEnv {
  const keep = ['PATH', 'HOME', 'TMPDIR', 'LANG', 'TZ'];
  const env: NodeJS.ProcessEnv = { NODE_ENV: 'test', CI: 'true' };
  for (const k of keep) if (process.env[k]) env[k] = process.env[k];
  return env;
}
