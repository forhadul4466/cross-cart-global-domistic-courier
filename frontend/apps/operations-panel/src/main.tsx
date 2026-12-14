import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@crosscart/hooks';
import { Toaster, UIProvider, ErrorBoundary } from '@crosscart/ui';
import App from './App';
import './index.css';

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
