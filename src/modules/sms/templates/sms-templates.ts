/**
 * Minimal SMS template registry. Common transactional messages for the
 * courier/bangladesh flows. Builders take a loose vars record and always
 * produce a usable string — callers only need to pass what they know.
 *
 * Every template ships in English and Bangla; `renderSmsTemplate` selects the
 * requested language and falls back to English for unknown languages.
 */

import type { NotificationLanguage } from '@core/i18n/notification-catalog.js';

export const SmsTemplate = {
  OTP: 'otp',
  DELIVERY_OTP: 'delivery_otp',
  BOOKING_UPDATE: 'booking_update',
  COD_SETTLEMENT: 'cod_settlement',
} as const;

export type SmsTemplateKey = (typeof SmsTemplate)[keyof typeof SmsTemplate];

type SmsTemplateBuilder = (vars: Record<string, string>) => string;

const builders: Record<SmsTemplateKey, Record<NotificationLanguage, SmsTemplateBuilder>> = {
  otp: {
    en: (v) =>
      `CrossCart: Your verification code is ${v.otp ?? '------'}. Valid for 5 minutes. Never share it with anyone.`,
    bn: (v) =>
      `ক্রসকার্ট: আপনার যাচাইকরণ কোড ${v.otp ?? '------'}। ৫ মিনিটের জন্য বৈধ। কারও সাথে শেয়ার করবেন না।`,
  },
  delivery_otp: {
    en: (v) =>
      `CrossCart: Delivery OTP for parcel ${v.trackingNumber ?? ''} is ${v.otp ?? '----'}. Show it to the rider only after receiving the parcel. Never share it before delivery.`,
    bn: (v) =>
      `ক্রসকার্ট: পার্সেল ${v.trackingNumber ?? ''} এর ডেলিভারি OTP ${v.otp ?? '----'}। পার্সেল হাতে পাওয়ার পর রাইডারকে কোডটি দেখাবেন। ডেলিভারির আগে কারও সাথে শেয়ার করবেন না।`,
  },
  booking_update: {
    en: (v) =>
      `CrossCart: Shipment ${v.trackingNumber ?? ''} status update — ${v.status ?? 'IN_TRANSIT'}. Track: crosscart.xyz/t/${v.trackingNumber ?? ''}`,
    bn: (v) =>
      `ক্রসকার্ট: শিপমেন্ট ${v.trackingNumber ?? ''} এর সর্বশেষ অবস্থা — ${v.status ?? 'IN_TRANSIT'}। ট্র্যাক করুন: crosscart.xyz/t/${v.trackingNumber ?? ''}`,
  },
  cod_settlement: {
    en: (v) =>
      `CrossCart: COD settlement ${v.settlementNumber ?? ''} of ৳${v.amount ?? '0'} (${v.period ?? ''}) is now ${v.state ?? 'PROCESSED'}.`,
    bn: (v) =>
      `ক্রসকার্ট: COD সেটেলমেন্ট ${v.settlementNumber ?? ''} — ৳${v.amount ?? '0'} (${v.period ?? ''}) এখন ${v.state ?? 'PROCESSED'}।`,
  },
};

const descriptions: Record<SmsTemplateKey, { description: string; variables: string[] }> = {
  otp: { description: 'One-time password delivery', variables: ['otp'] },
  delivery_otp: {
    description: 'Delivery OTP sent to the parcel recipient',
    variables: ['trackingNumber', 'otp'],
  },
  booking_update: { description: 'Parcel status updates to recipients', variables: ['trackingNumber', 'status'] },
  cod_settlement: {
    description: 'COD settlement confirmation to merchants/riders',
    variables: ['settlementNumber', 'amount', 'period', 'state'],
  },
};

export function isValidSmsTemplateKey(value: string): value is SmsTemplateKey {
  return Object.values(SmsTemplate).includes(value as SmsTemplateKey);
}

/**
 * Render a template to a plain message string. Unknown keys throw; unknown
 * languages fall back to English.
 */
export function renderSmsTemplate(
  template: SmsTemplateKey,
  vars: Record<string, string> = {},
  language: NotificationLanguage | string = 'en',
): string {
  const byLanguage = builders[template];
  if (!byLanguage) {
    throw new Error(`Unknown SMS template: ${template}`);
  }
  const builder = byLanguage[language === 'bn' ? 'bn' : 'en'];
  return builder(vars);
}

export function listSmsTemplates() {
  return (Object.keys(SmsTemplate) as (keyof typeof SmsTemplate)[]).map((key) => ({
    key: SmsTemplate[key],
    ...descriptions[SmsTemplate[key]],
    languages: ['en', 'bn'],
  }));
}
