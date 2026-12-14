# ReviewLane

ReviewLane looks at a pull request, shows what it changes in behavior, and sorts it into a lane:

- **Green**: passes the ReviewLane check and is ready to merge. ReviewLane never merges; a person presses the merge button.
- **Yellow**: a quick human check of the behavior changes it found.
- **Red**: expert review. Protected code (auth, payments, workflows, migrations, infra, the ReviewLane settings), failing tests, or a PR big enough that it should be split.

## Free here, or hosted

| | This repo (free) | ReviewLane Cloud (paid) |
|---|---|---|
| Lanes, behavior diff, screenshots, blast radius, split proposals | yes | yes |
| Runs in | your own GitHub Actions | our GitHub App, nothing to set up |
| Risk model | the bundled stand-in, or one you train with `npm run replay` | trained on your own PR history and kept up to date |
| Green lane turned on only after your repo passes its own replay | you run it | done for you |
| Team dashboard, SSO, support | no | yes |
| Public repositories | free | free |

## What is in here

| Part | Where | What it does |
|---|---|---|
| Risk scorer | `src/risk/` | Rules first, then a logistic model on 14 signals (size, tests, folder and file history, author history). Each signal uses only what was known when the PR merged. |
| History replay | `src/replay/` | Replays a repo's merged PRs from a public git clone and reports the green share, revert rates and linked fixes for green vs the rest. |
| Behavior diff | `src/evidence/` | Builds the old and new version, runs tests, replays scrubbed recorded API traffic against both and diffs the JSON, screenshots pages and labels the changed areas. |
| Blast radius | `src/evidence/blast.ts` | TypeScript call graph from each edited function out to the endpoints and pages that reach it. |
| Stack split | `src/split/` | Proposes a split by import graph when a PR is over 400 lines or mixes separate concerns. |
| Proof bundle | `src/evidence/bundle.ts` | Hashes every evidence file and signs the list with Ed25519. `verifyBundle(dir, trustedKey)` checks it. |
| Reviewer screen | `src/report/` | Renders the bundles and replay results into a static page. |
| GitHub Action | `action.yml`, `src/github/action.ts` | Runs in the repo's workflow and posts a check run (green: "Passes the ReviewLane check: ready to merge") and a lane label. An approving review is off unless the repo opts in. |
| GitHub App | `src/github/app.ts` | Webhook server: verifies signatures, gets an installation token, downloads both commits, posts the same result. |
| Sample repo | `sample-repo/`, `demo/prs/` | A small shop API and React app with three made-up PRs (green, yellow, red). |

ReviewLane never merges anything.

## Run it

```
npm install
npm test                      # 12 tests: unit tests plus the Action and App against a local stand-in for GitHub
npm run demo                  # evidence for the three demo PRs -> out/evidence/
npm run render                # reviewer screen -> out/site/
npm run replay -- --repos /path/to/clones --out out/replay   # history replay on git clones
```

To use the Action in a repo, copy `sample-repo/.github/workflows/reviewlane.yml` and `sample-repo/.reviewlane.yml` into it. The workflow points `uses:` at `NivNisanov/reviewlane@main`.

## Results so far

History replay on five public repos, scoring each one's most recent PRs with a model trained only on its older ones. A linked fix is a fix-titled PR within 14 days that names the earlier PR or changes lines git blame says it wrote.

| Repo | PRs scored | Green | Reverted: green vs others | Needed a linked fix: green vs others | AUC | Strict pass |
|---|---|---|---|---|---|---|
| calcom/cal.com | 1595 | 55% | 3 of 883 vs 4 of 712 | 5.1% vs 12.2% | 0.76 | yes |
| TanStack/query | 749 | 77% | 0 of 577 vs 0 of 172 | 2.3% vs 16.9% | 0.81 | yes |
| trpc/trpc | 280 | 60% | 1 of 169 vs 0 of 111 | 11.8% vs 12.6% | 0.74 | no, green not clearly safer |
| excalidraw/excalidraw | 157 | 43% | 1 of 68 vs 0 of 89 | 4.4% vs 24.7% | 0.74 | yes |
| honojs/hono | 169 | 82% | 0 of 138 vs 0 of 31 | 2.2% vs 9.7% | 0.71 | yes |

Strict pass: at least 20% green, and even the pessimistic end (95% upper bound) of the green linked-fix rate is below the rest. hono failed under the first, looser label ("any fix to the same files within 7 days"), which blamed PRs for unrelated fixes in large shared files; out/replay/results.before.json keeps those numbers.

Demo PRs: #101 green (refactor, all 22 API responses and both pages unchanged, matches its "no behavior change" claim), #102 yellow (16 of 22 responses and 9 page areas change prices and add a currency field), #103 red (touches `auth.ts`, and a 3-part split is proposed).

## Honest limits

- Reverts are rare in all five repos (7 in cal.com's 1,595 scored PRs), so they can't tell the lanes apart yet. Linked fixes are still a stand-in for real incidents.
- hono's 82% green rests on only 6 bad PRs in its test window, so it's a weak pass. A repo has to pass its own replay before the green lane is turned on, and trpc doesn't yet.
- The demo model is trained on cal.com's public history as a stand-in. A customer's own history replaces it.
- The PR's intent comes from the PR text. No language model reads the code yet.
- Screenshots cover listed pages at one screen size. Endpoints without recorded traffic are listed as not checked.
- The Action and the hosted App have run on real GitHub only on the three demo PRs so far.
- Security: settings come from the base branch, so a PR cannot loosen its own review. PR code runs without the runner's tokens, and the workflow turns off persisted git credentials. PR code still runs on the runner, so for untrusted forks, run the evidence job with no write token and post the result from a separate `workflow_run` job.

## License

ReviewLane is [fair source](https://fair.io): it is published under the [Functional Source License, Version 1.1, ALv2 Future License](LICENSE.md) (FSL-1.1-ALv2). You can use, change and run it for anything, including inside your company, except offering it to others as a competing commercial product or service. Two years after each version is published, that version is also available under the Apache License 2.0.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem privately, see [SECURITY.md](SECURITY.md).
