import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@crosscart/hooks';
import { UIProvider, Toaster, ErrorBoundary } from '@crosscart/ui';
import App from './App';
import './index.css';

// Register service worker for offline support
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((registration) => {
      console.log('SW registered:', registration.scope);
    }).catch((error) => {
      console.log('SW registration failed:', error);
    });
  });
}

const queryClient = createQueryClient();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <UIProvider>
          <ErrorBoundary>
            <App />
          </ErrorBoundary>
          <Toaster />
        </UIProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
