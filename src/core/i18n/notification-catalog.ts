/**
 * Bangla notification catalogue.
 *
 * English copy is produced by the callers (dispatchers, scheduler jobs) and
 * stored on the notification document. This catalogue supplies the Bangla
 * variant used for outbound SMS / email / WhatsApp / push when the recipient's
 * `language` preference is `bn`. Missing entries fall back to the English copy
 * so a new notification type is never lost.
 */
export type NotificationLanguage = 'en' | 'bn';

export interface LocalizedMessage {
  title: string;
  body: string;
}

type BanglaBuilder = (data: Record<string, any>) => LocalizedMessage;

const tracking = (data: Record<string, any>): string => String(data.trackingNumber || data.awb || '');

const BANGLA_CATALOG: Record<string, BanglaBuilder> = {
  'parcel.created': (d) => ({
    title: 'নতুন পার্সেল তৈরি হয়েছে',
    body: `পার্সেল ${tracking(d)} তৈরি হয়েছে এবং পিকআপের অপেক্ষায় আছে।`,
  }),
  'parcel.pickedup': (d) => ({
    title: 'পার্সেল পিকআপ হয়েছে',
    body: `পার্সেল ${tracking(d)} রাইডার পিকআপ করেছেন।`,
  }),
  'parcel.dispatched': (d) => ({
    title: 'পার্সেল পাঠানো হয়েছে',
    body: `পার্সেল ${tracking(d)} গন্তব্য হাবে পাঠানো হয়েছে।`,
  }),
  'parcel.hub_arrival': (d) => ({
    title: 'পার্সেল হাবে পৌঁছেছে',
    body: `পার্সেল ${tracking(d)} হাবে পৌঁছেছে এবং প্রক্রিয়াধীন আছে।`,
  }),
  'parcel.out_for_delivery': (d) => ({
    title: 'ডেলিভারির জন্য বের হয়েছে',
    body: `পার্সেল ${tracking(d)} ডেলিভারির জন্য বের হয়েছে। আপনার OTP প্রস্তুত রাখুন।`,
  }),
  'parcel.delivered': (d) => ({
    title: 'পার্সেল ডেলিভারি হয়েছে',
    body: `পার্সেল ${tracking(d)} সফলভাবে ডেলিভারি হয়েছে।`,
  }),
  'parcel.failed_delivery': (d) => ({
    title: 'ডেলিভারি ব্যর্থ হয়েছে',
    body: `পার্সেল ${tracking(d)} এর ডেলিভারি ব্যর্থ হয়েছে।`,
  }),
  'parcel.cancelled': (d) => ({
    title: 'পার্সেল বাতিল হয়েছে',
    body: `পার্সেল ${tracking(d)} বাতিল করা হয়েছে।`,
  }),
  'parcel.returned': (d) => ({
    title: 'পার্সেল ফেরত হয়েছে',
    body: `পার্সেল ${tracking(d)} মার্চেন্টের কাছে ফেরত দেওয়া হয়েছে।`,
  }),
  'pickup.assigned': () => ({
    title: 'নতুন পিকআপ অ্যাসাইন হয়েছে',
    body: 'আপনাকে একটি নতুন পিকআপ টাস্ক দেওয়া হয়েছে।',
  }),
  'pickup.accepted': () => ({
    title: 'পিকআপ গ্রহণ করা হয়েছে',
    body: 'আপনি পিকআপ টাস্কটি গ্রহণ করেছেন।',
  }),
  'delivery.assigned': () => ({
    title: 'নতুন ডেলিভারি অ্যাসাইন হয়েছে',
    body: 'আপনাকে একটি নতুন ডেলিভারি টাস্ক দেওয়া হয়েছে।',
  }),
  'delivery.accepted': () => ({
    title: 'ডেলিভারি গ্রহণ করা হয়েছে',
    body: 'আপনি ডেলিভারি টাস্কটি গ্রহণ করেছেন।',
  }),
  'return.assigned': () => ({
    title: 'রিটার্ন অ্যাসাইন হয়েছে',
    body: 'আপনাকে একটি রিটার্ন ডেলিভারি টাস্ক দেওয়া হয়েছে।',
  }),
  'return_created': () => ({
    title: 'রিটার্ন অনুরোধ তৈরি হয়েছে',
    body: 'পার্সেলের জন্য একটি রিটার্ন অনুরোধ তৈরি হয়েছে।',
  }),
  'return_approved': () => ({
    title: 'রিটার্ন অনুমোদিত হয়েছে',
    body: 'পার্সেলের রিটার্ন অনুরোধ অনুমোদিত হয়েছে।',
  }),
  'return_rejected': () => ({
    title: 'রিটার্ন প্রত্যাখ্যাত হয়েছে',
    body: 'পার্সেলের রিটার্ন অনুরোধ প্রত্যাখ্যান করা হয়েছে।',
  }),
  'exception.created': (d) => ({
    title: 'নতুন অপারেশনাল সমস্যা',
    body: d.description || 'একটি অপারেশনাল সমস্যা শনাক্ত হয়েছে।',
  }),
  'exception.assigned': (d) => ({
    title: 'সমস্যা আপনার কাছে অ্যাসাইন হয়েছে',
    body: d.description || 'একটি অপারেশনাল সমস্যা আপনাকে দেওয়া হয়েছে।',
  }),
  'cod.mismatch': () => ({
    title: 'COD পরিমাণে অসঙ্গতি',
    body: 'রাইডার জমা দেওয়া COD পরিমাণ প্রত্যাশিত পরিমাণের সাথে মিলছে না।',
  }),
  'settlement.created': (d) => ({
    title: 'সেটেলমেন্ট তৈরি হয়েছে',
    body: `সেটেলমেন্ট ${d.settlementNumber || ''} অনুমোদনের অপেক্ষায় আছে।`,
  }),
  'settlement.paid': (d) => ({
    title: 'সেটেলমেন্ট পরিশোধিত',
    body: `সেটেলমেন্ট ${d.settlementNumber || ''} পরিশোধ করা হয়েছে।`,
  }),
  'manifest.reconciled': () => ({
    title: 'ম্যানিফেস্ট মিলান হয়েছে',
    body: 'ম্যানিফেস্ট যাচাইয়ে পার্সেলের মিল-অমিল পাওয়া গেছে।',
  }),
  'sla.breached': (d) => ({
    title: 'SLA লঙ্ঘন শনাক্ত',
    body: `${d.count ?? 0}টি শিপমেন্ট SLA সময়সীমা অতিক্রম করেছে।`,
  }),
  'feedback.request': (d) => ({
    title: 'আপনার ডেলিভারি কেমন ছিল?',
    body: `পার্সেল ${tracking(d)} এর ডেলিভারি অভিজ্ঞতা রেট করুন।`,
  }),
};

/**
 * Return the message in the requested language. `fallback` (English copy
 * already stored on the notification) is used for `en` or unknown types.
 */
export function localizeNotification(
  type: string,
  language: NotificationLanguage | string | undefined,
  fallback: LocalizedMessage,
  data?: Record<string, any> | null,
): LocalizedMessage {
  if (language !== 'bn') return fallback;
  const builder = BANGLA_CATALOG[type];
  if (!builder) return fallback;
  try {
    return builder(data || {});
  } catch {
    return fallback;
  }
}

/** Types that currently have a Bangla translation (admin/diagnostics). */
export function localizedNotificationTypes(): string[] {
  return Object.keys(BANGLA_CATALOG);
}
