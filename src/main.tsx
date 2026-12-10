import { createRoot } from 'react-dom/client'
import './global.css'

createRoot(document.getElementById('root')!).render(
  <main className="container stack" style={{ paddingBlock: '15vh' }}>
    <img src="/favicon.svg" alt="" width="64" height="64" />
    <h1>Lost something? Let's bring it home.</h1>
    <p>Foundly connects people who find lost belongings with their owners.</p>
  </main>,
)
