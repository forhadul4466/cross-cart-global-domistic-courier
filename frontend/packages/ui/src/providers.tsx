'use client';
import React from 'react';
import { ThemeProvider } from './theme';
import { I18nProvider } from './i18n';

interface UIProviderProps {
  children: React.ReactNode;
}

/**
 * Shared client providers for every Cross Cart app:
 * - theme (light/dark/system, persisted)
 * - language (English/Bangla, persisted)
 *
 * Kept as a single entry point so existing apps do not need another wrapper.
 */
export const UIProvider = ({ children }: UIProviderProps) => (
  <ThemeProvider>
    <I18nProvider>{children}</I18nProvider>
  </ThemeProvider>
);
