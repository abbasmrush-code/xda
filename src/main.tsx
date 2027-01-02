import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Register offline-first Service Worker so the app opens instantly without internet
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/service-worker.js', { scope: '/' })
      .then((registration) => {
        registration.update().catch(() => {});
      })
      .catch(() => {
        // Ignore registration failures inside restricted sandbox/preview contexts
      });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
