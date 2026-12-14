import React from 'react';
import ReactDOM from 'react-dom/client';
import { Toaster, UIProvider, ErrorBoundary } from '@crosscart/ui';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <UIProvider>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
      <Toaster />
    </UIProvider>
  </React.StrictMode>,
);
