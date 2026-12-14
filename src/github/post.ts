// Posts one evidence result to GitHub: a check run, a summary comment, a lane label and, only when the
// repo opted in, an approving review for green. It never merges: a person presses merge.
import { GitHub } from './client.js';
import { checkOutput, prComment, COMMENT_MARK } from './summary.js';

export async function postResult(gh: GitHub, o: { repo: string; number: number; sha: string; evidence: any; digest: string; approveGreen: boolean; detailsUrl?: string; shotsUrl?: string }) {
  const { conclusion, output } = checkOutput(o.evidence, o.digest);
  const lane = o.evidence.risk.lane as string;
  const posted: string[] = [];
  const run: any = await gh.checkRun(o.repo, { name: 'ReviewLane', head_sha: o.sha, status: 'completed', conclusion, output, ...(o.detailsUrl ? { details_url: o.detailsUrl } : {}) }); posted.push('check run');
  const note = prComment(o.evidence, run?.html_url, o.shotsUrl);
  const mine = (await gh.comments(o.repo, o.number)).find(c => c.body?.startsWith(COMMENT_MARK));
  if (mine) await gh.editComment(o.repo, mine.id, note); else await gh.comment(o.repo, o.number, note);
  posted.push('summary comment');
  await gh.labels(o.repo, o.number, [`reviewlane:${lane}`], ['green', 'yellow', 'red'].filter(l => l !== lane).map(l => `reviewlane:${l}`)); posted.push('label');
  if (lane === 'green' && o.approveGreen) { await gh.review(o.repo, o.number, o.sha, 'APPROVE', `ReviewLane approved this PR: ${o.evidence.intent} The evidence is in the ReviewLane check.`); posted.push('approving review'); }
  return posted;
}
