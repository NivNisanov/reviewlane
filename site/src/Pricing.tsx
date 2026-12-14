import { useState } from 'react'
import Waitlist from './Waitlist'
import { GlassTabs } from '@/components/liquid-glass'
import { Arrow, Check, EMAIL, Footer, GitHubMark, Nav, PrimaryButton, REPO, SecondaryButton } from './ui'

type Billing = 'monthly' | 'yearly'

const free = ['GitHub Action and CLI', 'Hosted app on public repositories, coming soon', 'Lanes, behavior diff and split suggestions', 'Community support on GitHub']
const team = ['Hosted app on private repositories', 'Everything in Free', 'Email support', 'Nothing to pay today']
const enterprise = ['Everything in Team', 'Volume pricing and invoices', 'Security review', 'Help running it on your own servers']

function List({ items, dark }: { items: string[]; dark?: boolean }) {
  return (
    <ul className="mt-7 space-y-3">
      {items.map((i) => (
        <li key={i} className={`flex gap-3 text-[14px] ${dark ? 'text-white/80' : 'text-ink-2'}`}>
          <Check className={`mt-[3px] size-4 shrink-0 ${dark ? 'text-go' : 'text-ink'}`} />
          {i}
        </li>
      ))}
    </ul>
  )
}

const faq: [string, string][] = [
  ['What is a seat?', 'A person, not a bot, who had a pull request checked in one of your private repositories in the last 30 days. We count once a day and prorate changes on your next bill.'],
  ['Can I buy it now?', "Not yet. The hosted Team plan isn't on sale, and the prices here are what we plan to charge. Join the waitlist and we'll email you when it opens."],
  ['Can I use ReviewLane today?', 'Yes. The engine is free on GitHub, and you can run it in your own CI as a GitHub Action or from the command line.'],
]

export default function Pricing() {
  const [billing, setBilling] = useState<Billing>('yearly')
  const price = billing === 'yearly' ? 12 : 15

  return (
    <>
      <Nav current="pricing" />
      <main>
        <section className="wallpaper-soft border-b border-line">
          <div className="wrap pb-16 pt-16 text-center sm:pb-20 sm:pt-24">
            <p className="eyebrow">Pricing</p>
            <h1 className="display mx-auto mt-5 max-w-[14ch] text-[44px] sm:text-[72px]">Free to run. Simple to host.</h1>
            <p className="mx-auto mt-6 max-w-[56ch] text-[17px] leading-[1.6] text-ink-2">
              Run ReviewLane yourself at no cost. A hosted app for private repositories is coming soon.
            </p>
            <div className="mt-10 flex justify-center">
              <GlassTabs
                aria-label="Billing period"
                size="lg"
                value={billing}
                onValueChange={(v) => setBilling(v as Billing)}
                options={[
                  { value: 'monthly', label: 'Monthly' },
                  { value: 'yearly', label: 'Yearly · save 20%' },
                ]}
              />
            </div>
          </div>
        </section>

        <section className="wrap -mt-px pt-12 sm:pt-16">
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="flex flex-col rounded-2xl border border-line bg-white p-7 sm:p-8">
              <p className="text-[15px] font-semibold">Free</p>
              <p className="mt-1 text-[14px] text-ink-3">Open-source projects and teams that run it in their own CI.</p>
              <p className="mt-7 flex items-baseline gap-1.5">
                <span className="text-[48px] font-semibold leading-none tracking-[-0.045em]">$0</span>
                <span className="text-[14px] text-ink-3">forever</span>
              </p>
              <List items={free} />
              <div className="mt-auto pt-9">
                <SecondaryButton href={REPO} icon={<GitHubMark />} size="md">
                  Get it on GitHub
                </SecondaryButton>
              </div>
            </div>

            <div id="team" className="relative flex scroll-mt-24 flex-col rounded-2xl bg-ink p-7 text-white ring-1 ring-ink sm:p-8">
              <div className="flex items-center justify-between">
                <p className="text-[15px] font-semibold">Team</p>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[12px] text-white/80">Coming soon</span>
              </div>
              <p className="mt-1 text-[14px] text-white/60">Teams on private repositories who want it hosted, with no setup.</p>
              <p className="mt-7 flex items-baseline gap-1.5">
                <span className="text-[48px] font-semibold leading-none tracking-[-0.045em] tabular-nums">${price}</span>
                <span className="text-[14px] text-white/60">per seat / month</span>
              </p>
              <p className="mt-2 text-[13px] text-white/50">{billing === 'yearly' ? 'Planned price, billed yearly at $144 per seat' : 'Planned price. $12 a month when billed yearly'}</p>
              <List items={team} dark />
              <div className="mt-auto pt-9">
                <a
                  href="#waitlist"
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-[14px] font-medium text-ink transition-opacity hover:opacity-90"
                >
                  Join the waitlist <Arrow />
                </a>
              </div>
            </div>

            <div className="flex flex-col rounded-2xl border border-line bg-white p-7 sm:p-8">
              <p className="text-[15px] font-semibold">Enterprise</p>
              <p className="mt-1 text-[14px] text-ink-3">Larger companies with security or hosting needs.</p>
              <p className="mt-7 text-[48px] font-semibold leading-none tracking-[-0.045em]">Custom</p>
              <List items={enterprise} />
              <div className="mt-auto pt-9">
                <SecondaryButton href={`mailto:${EMAIL}?subject=ReviewLane%20Enterprise`} size="md">
                  Contact us
                </SecondaryButton>
              </div>
            </div>
          </div>
        </section>

        <section id="waitlist" className="wrap scroll-mt-24 pt-20 sm:pt-28">
          <div className="mx-auto max-w-[880px]">
            <p className="eyebrow text-center">Waitlist</p>
            <h2 className="headline mt-4 text-center text-[32px] sm:text-[44px]">Get the hosted app first.</h2>
            <p className="mx-auto mt-4 max-w-[52ch] text-center text-[16px] leading-[1.6] text-ink-3">
              Leave your email and we’ll tell you when the Team plan opens. Nothing to pay, and no other emails.
            </p>
            <div className="mt-10">
              <Waitlist />
            </div>
          </div>
        </section>

        <section className="wrap pb-24 pt-24 sm:pb-32 sm:pt-32">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
            <h2 className="headline text-[32px] sm:text-[40px]">Questions</h2>
            <dl className="divide-y divide-line border-y border-line">
              {faq.map(([q, a]) => (
                <div key={q} className="grid gap-2 py-6 sm:grid-cols-[220px_1fr] sm:gap-8">
                  <dt className="text-[15px] font-medium">{q}</dt>
                  <dd className="text-[15px] leading-relaxed text-ink-3">
                    {a}
                    {q === 'Can I cancel?' && (
                      <>
                        {' '}
                        <a href="refund.html" className="text-ink underline decoration-line-2 underline-offset-[3px] hover:decoration-ink">
                          Refund policy
                        </a>
                      </>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="mt-20 flex flex-col items-center gap-3 text-center">
            <p className="text-[15px] text-ink-3">Want to see a check on a real pull request first?</p>
            <PrimaryButton href="index.html#product" size="md">
              See how it works
            </PrimaryButton>
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}
