'use client';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type Language = 'en' | 'bn';

type Entry = { en: string; bn: string };

/**
 * Lightweight UI dictionary. Keys are the English labels already used by the
 * apps, so `t('Parcels')` works without rewriting every page. Anything not in
 * the dictionary falls back to the key itself (safe for dynamic data).
 */
const DICT: Record<string, Entry> = {
  Dashboard: { en: 'Dashboard', bn: 'ড্যাশবোর্ড' },
  'Command Center': { en: 'Command Center', bn: 'কমান্ড সেন্টার' },
  Parcels: { en: 'Parcels', bn: 'পার্সেল' },
  Pickups: { en: 'Pickups', bn: 'পিকআপ' },
  Deliveries: { en: 'Deliveries', bn: 'ডেলিভারি' },
  Riders: { en: 'Riders', bn: 'রাইডার' },
  Hubs: { en: 'Hubs', bn: 'হাব' },
  Merchants: { en: 'Merchants', bn: 'মার্চেন্ট' },
  Users: { en: 'Users', bn: 'ইউজার' },
  Finance: { en: 'Finance', bn: 'ফিন্যান্স' },
  Reports: { en: 'Reports', bn: 'রিপোর্ট' },
  Support: { en: 'Support', bn: 'সাপোর্ট' },
  Notifications: { en: 'Notifications', bn: 'নোটিফিকেশন' },
  Settings: { en: 'Settings', bn: 'সেটিংস' },
  Profile: { en: 'Profile', bn: 'প্রোফাইল' },
  Automations: { en: 'Automations', bn: 'অটোমেশন' },
  Exceptions: { en: 'Exceptions', bn: 'এক্সসেপশন' },
  Returns: { en: 'Returns', bn: 'রিটার্ন' },
  Invoices: { en: 'Invoices', bn: 'ইনভয়েস' },
  Payments: { en: 'Payments', bn: 'পেমেন্ট' },
  Settlements: { en: 'Settlements', bn: 'সেটেলমেন্ট' },
  Deposits: { en: 'Deposits', bn: 'ডিপোজিট' },
  Wallet: { en: 'Wallet', bn: 'ওয়ালেট' },
  Earnings: { en: 'Earnings', bn: 'আয়' },
  Stores: { en: 'Stores', bn: 'স্টোর' },
  Staff: { en: 'Staff', bn: 'স্টাফ' },
  Rates: { en: 'Rates', bn: 'রেট' },
  Manifests: { en: 'Manifests', bn: 'ম্যানিফেস্ট' },
  Inventory: { en: 'Inventory', bn: 'ইনভেন্টরি' },
  Transfers: { en: 'Transfers', bn: 'ট্রান্সফার' },
  Scan: { en: 'Scan', bn: 'স্ক্যান' },
  'Cash Ledger': { en: 'Cash Ledger', bn: 'ক্যাশ লেজার' },
  'Audit Log': { en: 'Audit Log', bn: 'অডিট লগ' },
  'Knowledge Base': { en: 'Knowledge Base', bn: 'নলেজ বেস' },
  'My Tickets': { en: 'My Tickets', bn: 'আমার টিকেট' },
  'Open Tickets': { en: 'Open Tickets', bn: 'ওপেন টিকেট' },
  'Escalated': { en: 'Escalated', bn: 'এস্কেলেটেড' },
  'Disputes': { en: 'Disputes', bn: 'ডিসপিউট' },
  'Pricing': { en: 'Pricing', bn: 'প্রাইসিং' },
  'Locations': { en: 'Locations', bn: 'লোকেশন' },
  'Lockers': { en: 'Lockers', bn: 'লকার' },
  'Withdrawals': { en: 'Withdrawals', bn: 'উইথড্র' },
  'Attendance': { en: 'Attendance', bn: 'অ্যাটেনডেন্স' },
  'Delivery History': { en: 'Delivery History', bn: 'ডেলিভারি হিস্টোরি' },
  'Available Deliveries': { en: 'Available Deliveries', bn: 'উপলব্ধ ডেলিভারি' },
  'Available Pickups': { en: 'Available Pickups', bn: 'উপলব্ধ পিকআপ' },
  'COD Deposit': { en: 'COD Deposit', bn: 'সিওডি ডিপোজিট' },
  'My Deliveries': { en: 'My Deliveries', bn: 'আমার ডেলিভারি' },
  'My Pickups': { en: 'My Pickups', bn: 'আমার পিকআপ' },
  'Today Earnings': { en: 'Today Earnings', bn: 'আজকের আয়' },
  'View All': { en: 'View All', bn: 'সব দেখুন' },
  'Log Out': { en: 'Log Out', bn: 'লগ আউট' },
  'Search': { en: 'Search', bn: 'খুঁজুন' },
  'Search parcels, merchants, riders, tickets…': {
    en: 'Search parcels, merchants, riders, tickets…',
    bn: 'পার্সেল, মার্চেন্ট, রাইডার, টিকেট খুঁজুন…',
  },
  'No results found': { en: 'No results found', bn: 'কিছু পাওয়া যায়নি' },
  'Loading…': { en: 'Loading…', bn: 'লোড হচ্ছে…' },
  'New Parcel': { en: 'New Parcel', bn: 'নতুন পার্সেল' },
  'Create Parcel': { en: 'Create Parcel', bn: 'পার্সেল তৈরি' },
  'Schedule Pickup': { en: 'Schedule Pickup', bn: 'পিকআপ শিডিউল' },
  'Track Parcel': { en: 'Track Parcel', bn: 'পার্সেল ট্র্যাক' },
  'Book Shipment': { en: 'Book Shipment', bn: 'শিপমেন্ট বুক' },
  'Bulk Upload': { en: 'Bulk Upload', bn: 'বাল্ক আপলোড' },
  'Print Labels': { en: 'Print Labels', bn: 'লেবেল প্রিন্ট' },
  'Download Invoice': { en: 'Download Invoice', bn: 'ইনভয়েস ডাউনলোড' },
  'Onboarding Checklist': { en: 'Onboarding Checklist', bn: 'অনবোর্ডিং চেকলিস্ট' },
  'COD & Settlement': { en: 'COD & Settlement', bn: 'সিওডি ও সেটেলমেন্ট' },
  'Cash Handover': { en: 'Cash Handover', bn: 'ক্যাশ হ্যান্ডওভার' },
  'SLA': { en: 'SLA', bn: 'এসএলএ' },
  'Customer 360': { en: 'Customer 360', bn: 'কাস্টমার ৩৬০' },
  'Canned Replies': { en: 'Canned Replies', bn: 'ক্যানড রিপ্লাই' },
  'Assign to me': { en: 'Assign to me', bn: 'আমাকে অ্যাসাইন করুন' },
  'Delivery Preferences': { en: 'Delivery Preferences', bn: 'ডেলিভারি পছন্দ' },
  'Live Tracking': { en: 'Live Tracking', bn: 'লাইভ ট্র্যাকিং' },
  'Estimated Arrival': { en: 'Estimated Arrival', bn: 'সম্ভাব্য আগমন' },
  'Out for Delivery': { en: 'Out for Delivery', bn: 'ডেলিভারির পথে' },
  'Skip to content': { en: 'Skip to content', bn: 'মূল কনটেন্টে যান' },
};

interface I18nContextValue {
  language: Language;
  setLanguage: (language: Language) => void;
  toggleLanguage: () => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>('en');

  useEffect(() => {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('crosscart-language') : null;
    if (stored === 'bn' || stored === 'en') setLanguageState(stored);
  }, []);

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    try {
      localStorage.setItem('crosscart-language', next);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguage(language === 'en' ? 'bn' : 'en');
  }, [language, setLanguage]);

  const t = useCallback(
    (key: string) => {
      const entry = DICT[key];
      return entry ? entry[language] : key;
    },
    [language],
  );

  const value = useMemo(
    () => ({ language, setLanguage, toggleLanguage, t }),
    [language, setLanguage, toggleLanguage, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <UIProvider>');
  return ctx;
}

export function LanguageToggle({ className }: { className?: string }) {
  const { language, toggleLanguage } = useI18n();
  return (
    <button
      type="button"
      onClick={toggleLanguage}
      aria-label={language === 'en' ? 'বাংলায় দেখুন' : 'Switch to English'}
      title={language === 'en' ? 'বাংলা' : 'English'}
      className={className ?? 'rounded-lg px-2 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground'}
    >
      {language === 'en' ? 'বাং' : 'EN'}
    </button>
  );
}
