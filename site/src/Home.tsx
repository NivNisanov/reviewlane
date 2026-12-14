import type { ReactNode } from 'react'
import { GlassButton, GlassCard } from '@/components/liquid-glass'
import { Arrow, Check, Footer, GitHubMark, Nav, PrimaryButton, REPO, SecondaryButton } from './ui'

type Lane = 'green' | 'yellow' | 'red'

const laneStyle: Record<Lane, { dot: string; pill: string; label: string; review: string }> = {
  green: { dot: 'bg-go', pill: 'bg-go-soft text-[#067647]', label: 'Green', review: 'Quick look' },
  yellow: { dot: 'bg-wait', pill: 'bg-wait-soft text-wait-ink', label: 'Yellow', review: 'Normal review' },
  red: { dot: 'bg-stop', pill: 'bg-stop-soft text-[#b42318]', label: 'Red', review: 'Careful review' },
}

function LanePill({ lane, className = '' }: { lane: Lane; className?: string }) {
  const s = laneStyle[lane]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] font-medium ${s.pill} ${className}`}>
      <span className={`size-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  )
}

/* ---------- Hero ---------- */

function PullRequestWindow() {
  const check = (icon: ReactNode, name: string, detail: string, tone = 'text-ink-3') => (
    <div className="flex items-center gap-3 px-4 py-3">
      {icon}
      <p className="min-w-0 flex-1 truncate text-[13px]">
        <span className="font-medium text-ink">{name}</span>
        <span className={`ml-2 ${tone}`}>{detail}</span>
      </p>
      <span className="hidden text-[12px] text-ink-3 sm:block">Details</span>
    </div>
  )
  return (
    <div className="overflow-hidden rounded-2xl bg-white text-left shadow-[0_1px_0_rgb(0_0_0/0.04),0_24px_60px_-20px_rgb(5_5_30/0.55)] ring-1 ring-black/5">
      <div className="flex items-center gap-1.5 border-b border-line px-4 py-3">
        <span className="size-2.5 rounded-full bg-black/10" />
        <span className="size-2.5 rounded-full bg-black/10" />
        <span className="size-2.5 rounded-full bg-black/10" />
        <span className="ml-3 truncate font-mono text-[11px] text-ink-3">github.com/acme/payments/pull/412</span>
      </div>
      <div className="px-5 pb-5 pt-5 sm:px-6">
        <p className="text-[19px] font-semibold leading-snug tracking-[-0.02em] text-ink sm:text-[21px]">
          Move invoice rounding into the billing service <span className="font-normal text-ink-3">#412</span>
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#1f883d] px-2.5 py-0.5 text-[12px] font-medium text-white">Open</span>
          <span>
            <b className="font-medium text-ink-2">maya-k</b> wants to merge 3 commits into <code className="rounded bg-[#ddf4ff] px-1 font-mono text-[11.5px] text-[#0969da]">main</code>
          </span>
        </div>
        <div className="mt-5 divide-y divide-line rounded-xl border border-line">
          {check(
            <span className="grid size-5 place-items-center rounded-full bg-stop text-white">
              <span className="h-[2px] w-2 rounded bg-white" />
            </span>,
            'ReviewLane',
            'Red lane, careful review suggested',
            'text-[#b42318]',
          )}
          {check(
            <span className="grid size-5 place-items-center rounded-full bg-go text-white">
              <Check className="size-3" />
            </span>,
            'CI / test',
            '214 tests passed',
          )}
          {check(
            <span className="grid size-5 place-items-center rounded-full bg-go text-white">
              <Check className="size-3" />
            </span>,
            'CI / lint',
            'Passed in 41s',
          )}
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-[#f6f8fa] px-4 py-3">
          <p className="text-[13px] text-ink-2">Review required before merging</p>
          <span className="rounded-md bg-black/[0.06] px-3 py-1.5 text-[12px] font-medium text-ink-3">Merge</span>
        </div>
      </div>
    </div>
  )
}

function SummaryCard() {
  const row = (k: string, v: string) => (
    <div className="flex items-baseline justify-between gap-4 border-t border-black/[0.07] py-2.5 first:border-t-0">
      <span className="text-[12.5px] text-ink-3">{k}</span>
      <span className="text-right text-[12.5px] font-medium text-ink">{v}</span>
    </div>
  )
  return (
    <GlassCard tint={0.72} className="w-full p-5 text-ink sm:w-[340px]">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-ink-3">ReviewLane check</span>
        <LanePill lane="red" />
      </div>
      <p className="mt-3 text-[20px] font-semibold leading-tight tracking-[-0.025em]">Careful review suggested</p>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-2">Invoice totals change for real customers.</p>
      <div className="mt-4">
        {row('Behavior', '3 of 40 requests differ')}
        {row('Screens', '/checkout total moved')}
        {row('Touches', 'billing/, money format')}
        {row('Split', 'Logging can ship alone')}
      </div>
    </GlassCard>
  )
}

function DiffChip() {
  return (
    <GlassCard tint={0.8} blur={6} className="w-[250px] p-4 text-ink">
      <p className="font-mono text-[10.5px] uppercase tracking-[0.05em] text-ink-3">GET /api/invoices/8812</p>
      <div className="mt-2.5 space-y-1 font-mono text-[12px]">
        <p className="rounded-md bg-stop/12 px-2 py-0.5 text-[#b42318]">− "total": 104.35</p>
        <p className="rounded-md bg-go/14 px-2 py-0.5 text-[#067647]">+ "total": 104.36</p>
      </div>
    </GlassCard>
  )
}

function HeroStage() {
  return (
    <div className="wallpaper relative isolate overflow-hidden rounded-[28px] px-4 pb-6 pt-6 sm:rounded-[36px] sm:px-10 sm:pb-12 sm:pt-12 lg:h-[600px] lg:px-14 lg:pt-14">
      {/* hard-edged shapes give the glass rims something to bend */}
      <div aria-hidden className="absolute inset-0 -z-10">
        <span className="absolute left-[58%] top-[8%] size-40 rounded-full bg-[#ffd166]/90 lg:size-56" />
        <span className="absolute -bottom-28 right-[6%] size-56 rounded-full bg-[#7c6cff]/70" />
      </div>
      <div className="relative lg:w-[64%]">
        <PullRequestWindow />
      </div>
      <div className="relative -mt-8 flex justify-end px-2 sm:px-0 lg:absolute lg:right-14 lg:top-28 lg:mt-0">
        <SummaryCard />
      </div>
      <div className="absolute bottom-10 right-[30%] hidden lg:block">
        <DiffChip />
      </div>
    </div>
  )
}

function Hero() {
  return (
    <section className="wrap pt-14 sm:pt-24">
      <div className="mx-auto max-w-[900px] text-center">
        <div className="flex justify-center">
          <a href={REPO} className="group inline-flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-1 pr-3 text-[13px] text-ink-2 hover:border-line-2">
            <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-medium text-white">New</span>
            The engine is now on GitHub
            <Arrow className="size-3.5 text-ink-3 transition-transform group-hover:translate-x-0.5" />
          </a>
        </div>
        <h1 className="display mt-7 text-[44px] sm:text-[68px] lg:text-[84px]">
          Review the risky pull requests. Skim the rest.
        </h1>
        <p className="mx-auto mt-6 max-w-[620px] text-[17px] leading-[1.6] text-ink-2 sm:text-[19px]">
          ReviewLane runs every pull request, shows how it changes your app's behavior, and puts it in a green, yellow or red lane. Your team
          spends its review time where things can break.
        </p>
        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <PrimaryButton href="pricing.html#waitlist">Join the waitlist</PrimaryButton>
          <SecondaryButton href={REPO} icon={<GitHubMark />}>
            Run it yourself, free
          </SecondaryButton>
        </div>
        <p className="mt-5 text-[13px] text-ink-3">Hosted GitHub App coming soon · never approves or merges</p>
      </div>
      <div className="mt-14 sm:mt-20">
        <HeroStage />
      </div>
    </section>
  )
}

/* ---------- Lanes ---------- */

const queue: { n: number; title: string; who: string; lines: number; lane: Lane; why: string }[] = [
  { n: 418, title: 'Fix typo in onboarding email', who: 'dk', lines: 4, lane: 'green', why: 'No behavior change' },
  { n: 417, title: 'Bump eslint to 9.12', who: 'rs', lines: 12, lane: 'green', why: 'Tooling only' },
  { n: 416, title: 'Add retry to webhook sender', who: 'al', lines: 96, lane: 'yellow', why: '1 response changes' },
  { n: 415, title: 'Paginate the orders list', who: 'jt', lines: 214, lane: 'yellow', why: 'Large, low-risk area' },
  { n: 412, title: 'Move invoice rounding into billing', who: 'mk', lines: 86, lane: 'red', why: 'Totals change for 3 invoices' },
]

const avatarTint: Record<string, string> = {
  dk: 'bg-[#e0e7ff] text-[#3730a3]',
  rs: 'bg-[#fce7f3] text-[#9d174d]',
  al: 'bg-[#dcfce7] text-[#166534]',
  jt: 'bg-[#fef3c7] text-[#92400e]',
  mk: 'bg-[#e0f2fe] text-[#075985]',
}

function Lanes() {
  return (
    <section id="product" className="wrap scroll-mt-20 pt-28 sm:pt-40">
      <div className="grid gap-12 lg:grid-cols-[1fr_1.25fr] lg:items-end">
        <div>
          <p className="eyebrow">The lanes</p>
          <h2 className="headline mt-4 text-[36px] sm:text-[52px]">Every pull request gets a lane.</h2>
        </div>
        <p className="max-w-[520px] text-[17px] leading-[1.6] text-ink-2 lg:justify-self-end">
          Most changes are safe and small. A few can break things for your users. ReviewLane tells them apart before anyone opens the diff, so
          small fixes ship in minutes and risky ones get real attention.
        </p>
      </div>

      <div className="mt-14 overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <p className="text-[13px] font-medium">Open pull requests</p>
          <p className="font-mono text-[11px] text-ink-3">acme/payments</p>
        </div>
        <ul className="divide-y divide-line">
          {queue.map((pr) => (
            <li key={pr.n} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-4 sm:grid-cols-[auto_1fr_140px_200px_90px]">
              <span className={`grid size-7 place-items-center rounded-full text-[11px] font-semibold uppercase ${avatarTint[pr.who]}`}>{pr.who}</span>
              <p className="min-w-0 truncate text-[14px]">
                <span className="font-medium">{pr.title}</span>
                <span className="ml-2 text-ink-3">#{pr.n}</span>
              </p>
              <LanePill lane={pr.lane} className="justify-self-end sm:justify-self-start" />
              <p className="col-start-2 text-[13px] text-ink-3 sm:col-start-auto">{pr.why}</p>
              <p className="hidden text-right font-mono text-[12px] text-ink-3 sm:block">{pr.lines} lines</p>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-3">
        {(
          [
            ['green', 'No change in behavior, small, and in code that rarely causes trouble.'],
            ['yellow', 'Some behavior moves, or the change is large. Read it the way you always do.'],
            ['red', 'Changes what users or other services see, or touches code with a history of bugs.'],
          ] as [Lane, string][]
        ).map(([lane, text]) => (
          <div key={lane} className="bg-white p-6">
            <div className="flex items-center gap-2.5">
              <span className={`h-4 w-1 rounded-full ${laneStyle[lane].dot}`} />
              <p className="text-[15px] font-semibold tracking-[-0.01em]">{laneStyle[lane].review}</p>
            </div>
            <p className="mt-2.5 text-[14px] leading-relaxed text-ink-3">{text}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

/* ---------- Features ---------- */

function Tile({ eyebrow, title, text, children, className = '' }: { eyebrow: string; title: string; text: string; children: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col overflow-hidden rounded-2xl border border-line bg-white ${className}`}>
      <div className="p-6 sm:p-8">
        <p className="eyebrow">{eyebrow}</p>
        <h3 className="mt-3 text-[22px] font-semibold leading-tight tracking-[-0.025em]">{title}</h3>
        <p className="mt-2 max-w-[44ch] text-[15px] leading-relaxed text-ink-3">{text}</p>
      </div>
      <div className="mt-auto px-6 pb-6 sm:px-8 sm:pb-8">{children}</div>
    </div>
  )
}

function BehaviorDiff() {
  const lines: [string, ' ' | '-' | '+'][] = [
    ['"id": "inv_8812",', ' '],
    ['"currency": "EUR",', ' '],
    ['"total": 104.35,', '-'],
    ['"total": 104.36,', '+'],
    ['"tax": 17.74,', '-'],
    ['"tax": 17.75,', '+'],
    ['"status": "open"', ' '],
  ]
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-[#fafafa]">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="font-mono text-[11.5px] text-ink-2">GET /api/invoices/8812</span>
        <span className="font-mono text-[11px] text-ink-3">before → after</span>
      </div>
      <pre className="overflow-x-auto py-2 font-mono text-[12.5px] leading-[1.75]">
        {lines.map(([l, s], i) => (
          <div
            key={i}
            className={`px-4 ${s === '-' ? 'bg-stop/[0.08] text-[#b42318]' : s === '+' ? 'bg-go/[0.1] text-[#067647]' : 'text-ink-3'}`}
          >
            <span className="mr-3 inline-block w-2 select-none opacity-60">{s === ' ' ? '' : s}</span>
            {l}
          </div>
        ))}
      </pre>
    </div>
  )
}

function ScreenDiff() {
  const shot = (label: string, total: string, changed?: boolean) => (
    <div className="flex-1 rounded-xl border border-line bg-[#fafafa] p-3">
      <p className="font-mono text-[10.5px] uppercase tracking-[0.05em] text-ink-3">{label}</p>
      <div className="mt-3 space-y-1.5">
        <span className="block h-1.5 w-3/4 rounded bg-black/[0.07]" />
        <span className="block h-1.5 w-1/2 rounded bg-black/[0.07]" />
      </div>
      <div className={`mt-3 rounded-lg bg-white p-2.5 ring-1 ${changed ? 'ring-2 ring-stop' : 'ring-black/5'}`}>
        <p className="text-[10.5px] text-ink-3">Total</p>
        <p className="text-[15px] font-semibold tabular-nums tracking-[-0.02em]">{total}</p>
      </div>
    </div>
  )
  return (
    <div className="flex gap-3">
      {shot('Before', '€104.35')}
      {shot('After', '€104.36', true)}
    </div>
  )
}

function SplitSuggestion() {
  return (
    <div className="space-y-2">
      {[
        ['Invoice rounding', '62 lines', 'red'],
        ['Logging cleanup', '24 lines', 'green'],
      ].map(([t, n, lane]) => (
        <div key={t} className="flex items-center gap-3 rounded-xl border border-line bg-[#fafafa] px-4 py-3">
          <span className={`h-5 w-1 rounded-full ${laneStyle[lane as Lane].dot}`} />
          <p className="flex-1 text-[13.5px] font-medium">{t}</p>
          <span className="font-mono text-[11.5px] text-ink-3">{n}</span>
        </div>
      ))}
    </div>
  )
}

function MergeBox() {
  return (
    <div className="rounded-xl border border-line bg-[#fafafa] p-4">
      <div className="flex items-center gap-3">
        <span className="grid size-8 place-items-center rounded-full bg-ink text-white">
          <Check className="size-4" />
        </span>
        <div>
          <p className="text-[13.5px] font-medium">Approved by maya-k</p>
          <p className="text-[12px] text-ink-3">ReviewLane comments and checks. People approve.</p>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-end gap-2">
        <span className="rounded-md bg-[#1f883d] px-3.5 py-1.5 text-[12.5px] font-medium text-white">Merge pull request</span>
      </div>
    </div>
  )
}

function Features() {
  return (
    <section className="wrap pt-28 sm:pt-40">
      <div className="max-w-[720px]">
        <p className="eyebrow">What it checks</p>
        <h2 className="headline mt-4 text-[36px] sm:text-[52px]">See what changed, not just which lines.</h2>
      </div>
      <div className="mt-14 grid gap-4 lg:grid-cols-5">
        <Tile
          className="lg:col-span-3"
          eyebrow="Behavior diff"
          title="Every response that came back different"
          text="ReviewLane replays recorded requests against both versions of your app and shows exactly what moved."
        >
          <BehaviorDiff />
        </Tile>
        <Tile className="lg:col-span-2" eyebrow="Screen diff" title="Pages that moved, side by side" text="For apps with a UI, it captures the pages a change touches and outlines what is different.">
          <ScreenDiff />
        </Tile>
        <Tile className="lg:col-span-2" eyebrow="Split" title="Big changes, cut in two" text="When a safe part can ship on its own, ReviewLane says which part, so the risky rest is easier to read.">
          <SplitSuggestion />
        </Tile>
        <Tile className="lg:col-span-3" eyebrow="People merge" title="It sits next to your reviewers" text="One check and one comment that updates as you push. ReviewLane never approves and never merges.">
          <MergeBox />
        </Tile>
      </div>
    </section>
  )
}

/* ---------- Open source ---------- */

function OpenSource() {
  const yaml: [string, string][] = [
    ['on', ': pull_request'],
    ['jobs', ':'],
    ['  lanes', ':'],
    ['    runs-on', ': ubuntu-latest'],
    ['    steps', ':'],
    ['      - uses', ': actions/checkout@v4'],
    ['      - run', ': npm ci'],
    ['      - uses', ': NivNisanov/reviewlane@main'],
    ['        with', ':'],
    ['          github-token', ': ${{ secrets.GITHUB_TOKEN }}'],
  ]
  return (
    <section className="pt-28 sm:pt-40">
      <div className="wrap">
        <div className="grid gap-10 overflow-hidden rounded-[28px] bg-ink p-7 text-white sm:rounded-[36px] sm:p-12 lg:grid-cols-2 lg:items-center lg:gap-16 lg:p-16">
          <div>
            <p className="font-mono text-[12px] uppercase tracking-[0.04em] text-white/50">Fair source</p>
            <h2 className="headline mt-4 text-[34px] sm:text-[46px]">Read the code. Run it in your own CI.</h2>
            <p className="mt-5 max-w-[46ch] text-[16px] leading-[1.65] text-white/65">
              The engine is on GitHub under the Functional Source License. Run it free in your own CI, inside your company too, and each
              version becomes Apache 2.0 two years after release. Pay only if you want us to host it on private repositories.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <GlassButton asChild material="tinted" size="lg" icon={<GitHubMark />} iconPosition="start" className="bg-white text-ink">
                <a href={REPO}>View on GitHub</a>
              </GlassButton>
            </div>
          </div>
          <div className="overflow-hidden rounded-2xl bg-white/[0.04] ring-1 ring-white/10">
            <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
              <span className="font-mono text-[11.5px] text-white/55">.github/workflows/reviewlane.yml</span>
            </div>
            <pre className="overflow-x-auto p-5 font-mono text-[13px] leading-[1.85]">
              {yaml.map(([k, v], i) => (
                <div key={i}>
                  <span className="text-[#7dd3fc]">{k}</span>
                  <span className="text-white/75">{v}</span>
                </div>
              ))}
            </pre>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ---------- Pricing teaser and closing ---------- */

function PricingTeaser() {
  const plans = [
    { name: 'Free', price: '$0', note: 'Run it in your own CI today. Hosted on public repositories soon.', href: REPO, cta: 'Get it on GitHub' },
    { name: 'Team', price: '$15', note: 'Planned price per seat a month for private repositories. Coming soon.', href: 'pricing.html#waitlist', cta: 'Join the waitlist', main: true },
    { name: 'Enterprise', price: 'Custom', note: 'Security review, invoices, help running it on your servers', href: 'mailto:nlniv18@gmail.com', cta: 'Contact us' },
  ]
  return (
    <section className="wrap pt-28 sm:pt-40">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Pricing</p>
          <h2 className="headline mt-4 text-[36px] sm:text-[52px]">Free to run. Simple to host.</h2>
        </div>
        <a href="pricing.html" className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ink hover:opacity-70">
          Compare plans <Arrow />
        </a>
      </div>
      <div className="mt-12 grid gap-4 md:grid-cols-3">
        {plans.map((p) => (
          <a
            key={p.name}
            href={p.href}
            className={`group flex flex-col rounded-2xl border p-7 transition-colors ${p.main ? 'border-ink bg-ink text-white' : 'border-line bg-white hover:border-line-2'}`}
          >
            <p className={`text-[14px] font-medium ${p.main ? 'text-white/70' : 'text-ink-3'}`}>{p.name}</p>
            <p className="mt-3 text-[40px] font-semibold leading-none tracking-[-0.04em]">{p.price}</p>
            <p className={`mt-4 text-[14px] leading-relaxed ${p.main ? 'text-white/65' : 'text-ink-3'}`}>{p.note}</p>
            <p className="mt-8 inline-flex items-center gap-1.5 text-[14px] font-medium">
              {p.cta} <Arrow className="size-4 transition-transform group-hover:translate-x-0.5" />
            </p>
          </a>
        ))}
      </div>
    </section>
  )
}

function Closing() {
  return (
    <section className="wrap pb-24 pt-28 sm:pb-32 sm:pt-40">
      <div className="wallpaper relative isolate overflow-hidden rounded-[28px] px-6 py-20 text-center text-white sm:rounded-[36px] sm:py-28">
        <div aria-hidden className="absolute inset-0 -z-10 bg-[#0d0b24]/30" />
        <p className="font-mono text-[12px] uppercase tracking-[0.06em] text-white/60">Hosted app · coming soon</p>
        <h2 className="headline mx-auto mt-5 max-w-[16ch] text-[38px] sm:text-[60px]">Try it on your next pull request.</h2>
        <p className="mx-auto mt-5 max-w-[46ch] text-[16px] leading-[1.6] text-white/75 sm:text-[18px]">
          Run the engine in your own CI today, or join the waitlist for the hosted GitHub App. It never touches the merge button.
        </p>
        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <GlassButton asChild material="tinted" size="lg" icon={<Arrow />} className="bg-white text-ink">
            <a href="pricing.html#waitlist">Join the waitlist</a>
          </GlassButton>
          <a href={REPO} className="inline-flex h-12 items-center gap-2 rounded-full px-5 text-[15px] font-medium text-white/85 ring-1 ring-white/25 transition hover:bg-white/10 hover:text-white">
            <GitHubMark /> View on GitHub
          </a>
        </div>
      </div>
    </section>
  )
}

export default function Home() {
  return (
    <>
      <Nav current="home" />
      <main>
        <Hero />
        <Lanes />
        <Features />
        <OpenSource />
        <PricingTeaser />
        <Closing />
      </main>
      <Footer />
    </>
  )
}
