import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import './styles.css'
import Home from './Home'
import Pricing from './Pricing'
import Legal from './Legal'

const page = document.body.dataset.page

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {page === 'pricing' ? <Pricing /> : page === 'terms' || page === 'refund' || page === 'privacy' ? <Legal page={page} /> : <Home />}
  </StrictMode>,
)
