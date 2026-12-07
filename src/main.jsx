import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(<App />);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

// Neue Version automatisch holen: Wenn die App wieder in den Vordergrund kommt (iPhone/iPad
// halten Home-Bildschirm-Apps lange im Speicher), prüfen, ob es ein neues Programmpaket gibt.
if (import.meta.env.PROD) {
  const meins = () => document.querySelector('script[type="module"][src*="/assets/index-"]')?.getAttribute('src')?.split('/').pop();
  let zuletzt = 0;
  const pruefen = async () => {
    if (document.visibilityState !== 'visible' || Date.now() - zuletzt < 60000) return;
    zuletzt = Date.now();
    try {
      const html = await (await fetch('./', { cache: 'no-store' })).text();
      const neu = html.match(/assets\/(index-[\w-]+\.js)/)?.[1];
      const alt = meins();
      // Nicht neu laden, während jemand tippt
      const tippt = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if (neu && alt && neu !== alt && !tippt) window.location.reload();
    } catch { /* offline */ }
  };
  document.addEventListener('visibilitychange', pruefen);
  window.addEventListener('focus', pruefen);
}
