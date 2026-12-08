import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import {trySafeChunkAutoReload} from './app/lazyRoute';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    if (trySafeChunkAutoReload(window.location.pathname)) {
      event.preventDefault();
    }
  });
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({immediate: true});
}

createRoot(document.getElementById('root')!).render(<App />);
