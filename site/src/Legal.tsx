import { Footer, Nav } from './ui'
import terms from './legal/terms.html?raw'
import refund from './legal/refund.html?raw'
import privacy from './legal/privacy.html?raw'

const pages = { terms, refund, privacy }

export default function Legal({ page }: { page: keyof typeof pages }) {
  const others = (['terms', 'refund', 'privacy'] as const).filter((p) => p !== page)
  const name = { terms: 'Terms of service', refund: 'Refund policy', privacy: 'Privacy policy' }
  return (
    <>
      <Nav />
      <main className="wrap pb-24 pt-16 sm:pb-32 sm:pt-24">
        <div className="mx-auto max-w-[680px]">
          <article className="prose-legal" dangerouslySetInnerHTML={{ __html: pages[page] }} />
          <div className="mt-16 flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-6 text-[14px]">
            {others.map((p) => (
              <a key={p} href={`${p}.html`} className="text-ink-3 hover:text-ink">
                {name[p]}
              </a>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </>
  )
}
