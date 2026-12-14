// Screenshot each page in the old and new build and find the areas that changed.
import { chromium } from 'playwright';
import { createServer, type Server } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

export interface Region { x: number; y: number; w: number; h: number; label: string; beforeText: string; afterText: string }
export interface PageEvidence { page: string; changedPixels: number; regions: Region[]; base: string; head: string; diff: string }
export interface UiEvidence { total: number; changed: number; pages: PageEvidence[] }

function serve(dir: string): Promise<{ server: Server; port: number }> {
  return new Promise(res => {
    const server = createServer((req, resp) => {
      const p = join(dir, (req.url ?? '/').split('?')[0].replace(/^\/$/, '/index.html'));
      if (!p.startsWith(dir) || !existsSync(p)) { resp.writeHead(404); return resp.end(); }
      resp.writeHead(200, { 'content-type': extname(p) === '.js' ? 'text/javascript' : 'text/html' });
      resp.end(readFileSync(p));
    }).listen(0, () => res({ server, port: (server.address() as any).port }));
  });
}

/** Group changed pixels into rectangles on a coarse grid, then merge touching cells. */
export function regionsFromDiff(mask: Uint8Array, w: number, h: number, cell = 16) {
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
  const grid = new Uint8Array(gw * gh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) grid[Math.floor(y / cell) * gw + Math.floor(x / cell)] = 1;
  const seen = new Uint8Array(gw * gh), boxes: { x: number; y: number; w: number; h: number }[] = [];
  for (let i = 0; i < grid.length; i++) {
    if (!grid[i] || seen[i]) continue;
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; const st = [i]; seen[i] = 1;
    while (st.length) {
      const c = st.pop()!, cx = c % gw, cy = Math.floor(c / gw);
      x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx); y1 = Math.max(y1, cy);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { // join cells up to 2 apart
        const nx = cx + dx, ny = cy + dy, n = ny * gw + nx;
        if (nx >= 0 && ny >= 0 && nx < gw && ny < gh && grid[n] && !seen[n]) { seen[n] = 1; st.push(n); }
      }
    }
    boxes.push({ x: x0 * cell, y: y0 * cell, w: (x1 - x0 + 1) * cell, h: (y1 - y0 + 1) * cell });
  }
  return boxes;
}

const LABEL_JS = `([x, y, w, h]) => {
  const texts = [];
  for (let i = 1; i <= 3; i++) for (let j = 1; j <= 3; j++) {
    let el = document.elementFromPoint(x + w * i / 4, y + h * j / 4);
    while (el && el !== document.body) {
      const t = (el.value || el.placeholder || el.innerText || '').trim().replace(/\\s+/g, ' ');
      if (t && t.length < 80) { if (!texts.includes(t)) texts.push(t); break; }
      el = el.parentElement;
    }
  }
  return texts.slice(0, 6).join(' | ');
}`;

export async function diffPages(baseDir: string, headDir: string, pages: string[], outDir: string): Promise<UiEvidence> {
  const [b, h] = await Promise.all([serve(baseDir), serve(headDir)]);
  // Playwright's own Chromium on CI runners; the packaged Chromium where that download is blocked.
  const browser = await chromium.launch({ headless: true }).catch(async () => {
    const pkg = (await import('@sparticuz/chromium')).default;
    return chromium.launch({ executablePath: await pkg.executablePath(), args: pkg.args, headless: true });
  });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 }, deviceScaleFactor: 1 });
    const out: PageEvidence[] = [];
    for (const page of pages) {
      const slug = page.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home';
      const shots: Buffer[] = [], labelers: Array<(r: number[]) => Promise<string>> = [];
      for (const [srv, tag] of [[b, 'base'], [h, 'head']] as const) {
        const pg = await ctx.newPage();
        await pg.goto(`http://127.0.0.1:${srv.port}/${page}`);
        await pg.waitForLoadState('networkidle');
        await pg.addStyleTag({ content: '*{animation:none!important;transition:none!important;caret-color:transparent!important}' });
        const buf = await pg.screenshot({ fullPage: false });
        writeFileSync(join(outDir, `${slug}.${tag}.png`), buf); shots.push(buf);
        labelers.push(async r => pg.evaluate(`(${LABEL_JS})(${JSON.stringify(r)})`) as Promise<string>);
      }
      const A = PNG.sync.read(shots[0]), B = PNG.sync.read(shots[1]);
      const { width, height } = A, D = new PNG({ width, height });
      const n = pixelmatch(A.data, B.data, D.data, width, height, { threshold: 0.1, alpha: 0.25, diffColor: [230, 60, 60] });
      writeFileSync(join(outDir, `${slug}.diff.png`), PNG.sync.write(D));
      const mask = new Uint8Array(width * height);
      for (let i = 0; i < width * height; i++) { const r = D.data[i * 4], g = D.data[i * 4 + 1], bl = D.data[i * 4 + 2]; if (r === 230 && g === 60 && bl === 60) mask[i] = 1; }
      const regions: Region[] = [];
      for (const box of regionsFromDiff(mask, width, height)) {
        const r = [box.x, box.y, box.w, box.h];
        const [beforeText, afterText] = [await labelers[0](r), await labelers[1](r)];
        regions.push({ ...box, label: afterText.split(' | ')[0] || beforeText.split(' | ')[0] || 'visual change', beforeText, afterText });
      }
      out.push({ page, changedPixels: n, regions, base: `${slug}.base.png`, head: `${slug}.head.png`, diff: `${slug}.diff.png` });
    }
    return { total: out.length, changed: out.filter(p => p.changedPixels > 0).length, pages: out };
  } finally { await browser.close(); b.server.close(); h.server.close(); }
}
