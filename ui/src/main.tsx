// IBM Plex is self hosted from public/fonts and linked in index.html, woff2 only,
// so the offline cache holds the fonts and nothing else of them.
import './styles/tokens.css'
import './styles/app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
