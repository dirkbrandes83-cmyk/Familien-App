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
      // Mit Zeitstempel, damit weder Browser- noch Service-Worker-Cache eine alte Seite liefert
      const html = await (await fetch(`./index.html?pruefen=${Date.now()}`, { cache: 'no-store' })).text();
      const neu = html.match(/assets\/(index-[\w-]+\.js)/)?.[1];
      const alt = meins();
      if (!neu || !alt || neu === alt) return;
      // Nicht neu laden, während jemand tippt oder ein Fenster offen ist
      const tippt = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if (tippt || document.querySelector('.sheet, [role="dialog"]')) return;
      // Höchstens einmal pro neuer Version neu laden (keine Schleife)
      if (sessionStorage.getItem('neu-geladen') === neu) return;
      sessionStorage.setItem('neu-geladen', neu);
      window.location.reload();
    } catch { /* offline */ }
  };
  document.addEventListener('visibilitychange', pruefen);
  window.addEventListener('focus', pruefen);
}
