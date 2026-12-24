import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
const App = import.meta.env.MODE === 'preview' ? null : lazy(() => import('./App'));
import Lookup from './Lookup';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {App && location.pathname === '/workspace' ? (
      <Suspense fallback={<p role="status">Loading workspace...</p>}>
        <App />
      </Suspense>
    ) : (
      <Lookup />
    )}
  </StrictMode>,
);
