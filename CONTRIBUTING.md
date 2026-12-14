# Contributing to ReviewLane

Thanks for helping. Issues and pull requests are welcome.

## Before you start

- For anything bigger than a small fix, open an issue first so we can agree on the approach.
- ReviewLane must never approve or merge a pull request on its own. Changes that add that will not be accepted.
- Settings are read from the base branch, so a PR can't loosen its own review. Keep it that way.

## Working on the code

```
npm install
npm test          # unit tests, plus the Action and App against a local stand-in for GitHub
npm run demo      # evidence for the three demo PRs -> out/evidence/
npm run render    # reviewer screen -> out/site/
```

- TypeScript, ES modules, Node 22.
- Add or update a test in `test/` for every behavior change.
- Never commit real user data. Sample traffic and PR authors use `example.com`, `example.org` or `.test` addresses and `203.0.113.x` IPs.
- Saved history files key authors by a hash (`authorKey` in `src/risk/features.ts`), not by name or email.

## License of contributions

By opening a pull request you agree that your contribution is licensed under the same terms as the project ([FSL-1.1-ALv2](LICENSE.md)), and that the maintainer may also offer it under other terms, such as the hosted service.
