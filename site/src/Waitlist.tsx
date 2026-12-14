import { useRef, useState, type FormEvent } from 'react'
import { Arrow, EMAIL } from './ui'

const sizes = ['1-5', '6-20', '21-50', '51-200', '200+']
type State = 'idle' | 'sending' | 'done' | 'error'

export default function Waitlist() {
  const opened = useRef(Date.now())
  const [state, setState] = useState<State>('idle')
  const [message, setMessage] = useState('')

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const data = {
      email: String(f.get('email') || ''),
      company: String(f.get('company') || ''),
      teamSize: String(f.get('teamSize') || ''),
      website: String(f.get('website') || ''),
      t: opened.current,
    }
    setState('sending')
    try {
      const r = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (r.ok) return setState('done')
      if (r.status === 400) {
        setState('error')
        return setMessage('That email address doesn’t look right. Please check it.')
      }
      throw new Error(String(r.status))
    } catch {
      setState('error')
      setMessage('')
    }
  }

  if (state === 'done')
    return (
      <div className="rounded-2xl border border-line bg-white p-7 text-center sm:p-10">
        <p className="text-[20px] font-semibold tracking-[-0.02em]">You’re on the list.</p>
        <p className="mt-2 text-[15px] text-ink-3">We’ll email you once, when the hosted plan opens.</p>
      </div>
    )

  const field = 'h-11 w-full rounded-xl border border-line bg-white px-3.5 text-[15px] text-ink outline-none transition focus:border-ink'
  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-white p-7 sm:p-10" noValidate={false}>
      <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr_0.8fr]">
        <label className="block">
          <span className="text-[13px] font-medium text-ink-2">Work email</span>
          <input name="email" type="email" required autoComplete="email" maxLength={254} placeholder="you@company.com" className={`mt-1.5 ${field}`} />
        </label>
        <label className="block">
          <span className="text-[13px] font-medium text-ink-2">Company <span className="text-ink-3">(optional)</span></span>
          <input name="company" type="text" autoComplete="organization" maxLength={120} className={`mt-1.5 ${field}`} />
        </label>
        <label className="block">
          <span className="text-[13px] font-medium text-ink-2">Team size</span>
          <select name="teamSize" defaultValue="" className={`mt-1.5 ${field}`}>
            <option value="">Choose</option>
            {sizes.map((s) => (
              <option key={s} value={s}>
                {s} developers
              </option>
            ))}
          </select>
        </label>
      </div>
      <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
        <label>
          Website <input name="website" type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13px] text-ink-3">
          We’ll only email you when the hosted plan opens. <a href="privacy.html" className="underline decoration-line-2 underline-offset-[3px] hover:text-ink">Privacy</a>
        </p>
        <button
          type="submit"
          disabled={state === 'sending'}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {state === 'sending' ? 'Joining…' : 'Join the waitlist'} <Arrow />
        </button>
      </div>
      {state === 'error' && (
        <p role="alert" className="mt-4 text-[14px] text-stop">
          {message || (
            <>
              Something went wrong on our side. You can also join by emailing{' '}
              <a className="underline" href={`mailto:${EMAIL}?subject=ReviewLane%20waitlist`}>{EMAIL}</a>.
            </>
          )}
        </p>
      )}
    </form>
  )
}
