import type { ReactNode } from 'react'
import { GlassButton } from '@/components/liquid-glass'

export const REPO = 'https://github.com/NivNisanov/reviewlane'
export const EMAIL = 'nlniv18@gmail.com'
export const WAITLIST = `mailto:${EMAIL}?subject=${encodeURIComponent('ReviewLane waitlist')}&body=${encodeURIComponent('Please add me to the ReviewLane waitlist.\n\nCompany:\nTeam size:\n')}`

export function Logo({ className = '' }: { className?: string }) {
  return (
    <a href="index.html" className={`flex items-center gap-2.5 ${className}`} aria-label="ReviewLane home">
      <span aria-hidden className="flex h-6 items-end gap-[3px] rounded-[7px] bg-ink px-[5px] pb-[5px] pt-[5px]">
        <span className="h-full w-[3px] rounded-full bg-go" />
        <span className="h-full w-[3px] rounded-full bg-wait" />
        <span className="h-full w-[3px] rounded-full bg-stop" />
      </span>
      <span className="text-[15px] font-semibold tracking-[-0.02em]">ReviewLane</span>
    </a>
  )
}

export function Arrow({ className = 'size-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden>
      <path d="M3 8h9m-3.5-4L12.5 8 8.5 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function GitHubMark({ className = 'size-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}

export function Check({ className = 'size-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden>
      <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** The main call to action on a light page: tinted dark glass. */
export function PrimaryButton({ href, children, size = 'lg' }: { href: string; children: ReactNode; size?: 'md' | 'lg' }) {
  return (
    <GlassButton asChild material="tinted" size={size} icon={<Arrow />} className="bg-ink text-white">
      <a href={href}>{children}</a>
    </GlassButton>
  )
}

export function SecondaryButton({ href, children, icon, size = 'lg' }: { href: string; children: ReactNode; icon?: ReactNode; size?: 'md' | 'lg' }) {
  return (
    <GlassButton asChild material="tinted" size={size} icon={icon} iconPosition="start" className="border border-black/12 bg-white text-ink">
      <a href={href}>{children}</a>
    </GlassButton>
  )
}

export function Nav({ current }: { current?: 'home' | 'pricing' }) {
  const link = (href: string, label: string, on?: boolean) => (
    <a
      href={href}
      className={`rounded-full px-3 py-1.5 text-[14px] transition-colors ${on ? 'text-ink' : 'text-ink-3 hover:text-ink'}`}
      aria-current={on ? 'page' : undefined}
    >
      {label}
    </a>
  )
  return (
    <header className="sticky top-0 z-50 border-b border-line bg-paper/80 backdrop-blur-xl backdrop-saturate-150">
      <div className="wrap flex h-14 items-center gap-2">
        <Logo />
        <nav className="ml-6 hidden items-center sm:flex" aria-label="Main">
          {link('index.html#product', 'Product')}
          {link('pricing.html', 'Pricing', current === 'pricing')}
          {link(REPO, 'Source')}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <a href={REPO} className="hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-[14px] text-ink-3 hover:text-ink md:flex">
            <GitHubMark /> GitHub
          </a>
          <a href="pricing.html" className="rounded-full px-3 py-1.5 text-[14px] text-ink-3 hover:text-ink sm:hidden">
            Pricing
          </a>
          <GlassButton asChild material="tinted" size="sm" className="bg-ink text-white">
            <a href={WAITLIST}>Join waitlist</a>
          </GlassButton>
        </div>
      </div>
    </header>
  )
}

export function Footer() {
  const col = (title: string, links: [string, string][]) => (
    <div>
      <p className="text-[13px] font-medium text-ink">{title}</p>
      <ul className="mt-3 space-y-2">
        {links.map(([label, href]) => (
          <li key={label}>
            <a href={href} className="text-[13px] text-ink-3 hover:text-ink">
              {label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
  return (
    <footer className="border-t border-line">
      <div className="wrap grid grid-cols-3 gap-x-6 gap-y-10 py-14 sm:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="col-span-3 sm:col-span-1">
          <Logo />
          <p className="mt-4 max-w-[30ch] text-[13px] leading-relaxed text-ink-3">
            Pull request checks that show reviewers where the risk is. People still merge.
          </p>
        </div>
        {col('Product', [
          ['How it works', 'index.html#product'],
          ['Pricing', 'pricing.html'],
          ['Join the waitlist', WAITLIST],
        ])}
        {col('Source', [
          ['GitHub', REPO],
          ['License (FSL-1.1)', `${REPO}/blob/main/LICENSE.md`],
          ['Security', `${REPO}/blob/main/SECURITY.md`],
        ])}
        {col('Company', [
          ['Terms', 'terms.html'],
          ['Privacy', 'privacy.html'],
          ['Contact', `mailto:${EMAIL}`],
        ])}
      </div>
      <div className="wrap flex flex-col gap-2 border-t border-line py-6 text-[12px] text-ink-3 sm:flex-row sm:justify-between">
        <p>© 2026 Niv Nisanov, trading as ReviewLane.</p>
        <p>The hosted app is coming soon. Nothing is for sale yet.</p>
      </div>
    </footer>
  )
}
