import React from 'react';
import ReactDOM from 'react-dom/client';

import App from './App';
import { detectInitialViewerLanguage, loadViewerLanguage } from './i18n/languageLoader';
import { enableViewerAnalytics } from './services/analytics';

enableViewerAnalytics();

const render = () => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
};

// Preload the visitor's language chunk before first render so non-English users never flash English.
void loadViewerLanguage(detectInitialViewerLanguage()).finally(render);
