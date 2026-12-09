import { installGoogleTranslateDomPatch } from './core/i18n/googleTranslatePatch';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { AppProviders } from './app/providers.tsx';
import { registerSW } from 'virtual:pwa-register';

// Install Google Translate DOM reconciliation patch before React mounts
installGoogleTranslateDomPatch();

// Register Service Worker for PWA
if ('serviceWorker' in navigator) {
  registerSW({ immediate: true });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </React.StrictMode>,
);
