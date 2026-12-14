import { ZodIssue } from 'zod';
import { ValidationError } from '@core/errors/index.js';

/**
 * User-friendly validation messages in Bengali (bn) and English (en).
 */
const ZOD_MESSAGE_MAP: Record<string, { bn: string; en: string }> = {
  invalid_type: { bn: 'আমলের ধরন ভুল', en: 'Invalid type' },
  too_small: { bn: 'খুব ছোট', en: 'Too small' },
  too_big: { bn: 'খুব বড়', en: 'Too big' },
  invalid_string: { bn: 'ভুল স্ট্রিং', en: 'Invalid string' },
  invalid_email: { bn: 'ভুল ইমেইল ঠিকানা', en: 'Invalid email address' },
  invalid_url: { bn: 'ভুল URL', en: 'Invalid URL' },
  invalid_date: { bn: 'ভুল তারিখ', en: 'Invalid date' },
  invalid_uuid: { bn: 'ভুল UUID', en: 'Invalid UUID' },
  invalid_enum_value: { bn: 'অনুমতিমূলক মান নেই', en: 'Invalid enum value' },
  invalid_arguments: { bn: 'ভুল আর্গুমেন্ট', en: 'Invalid arguments' },
  invalid_return_type: { bn: 'ভুল রিটার্ন ধরন', en: 'Invalid return type' },
  invalid_literal: { bn: 'ভুল লিটারাল', en: 'Invalid literal' },
  unrecognized_keys: { bn: 'অচেনা কী', en: 'Unrecognized keys' },
  custom: { bn: 'কাস্টম ভুল', en: 'Custom error' },
};

/**
 * Friendly field labels shown in error messages.
 */
const FIELD_LABELS: Record<string, { bn: string; en: string }> = {
  senderName: { bn: 'প্রেরকের নাম', en: 'Sender name' },
  senderPhone: { bn: 'প্রেরকের ফোন', en: 'Sender phone' },
  senderAddress: { bn: 'প্রেরকের ঠিকানা', en: 'Sender address' },
  recipientName: { bn: 'প্রাপকের নাম', en: 'Recipient name' },
  recipientPhone: { bn: 'প্রাপকের ফোন', en: 'Recipient phone' },
  recipientAddress: { bn: 'প্রাপকের ঠিকানা', en: 'Recipient address' },
  recipientCity: { bn: 'শহর', en: 'City' },
  recipientDistrict: { bn: 'জেলা', en: 'District' },
  recipientDivision: { bn: 'বিভাগ', en: 'Division' },
  recipientPostalCode: { bn: 'পোস্টাল কোড', en: 'Postal code' },
  weight: { bn: 'ওজন', en: 'Weight' },
  length: { bn: 'দৈর্ঘ্য', en: 'Length' },
  width: { bn: 'প্রস্থ', en: 'Width' },
  height: { bn: 'উচ্চতা', en: 'Height' },
  codAmount: { bn: 'ক্যাশ অন ডেলিভারি টাকা', en: 'COD amount' },
  declaredValue: { bn: ' ঘোষিতমূল্য', en: 'Declared value' },
  email: { bn: 'ইমেইল ঠিকানা', en: 'Email address' },
  password: { bn: 'পাসওয়ার্ড', en: 'Password' },
  phone: { bn: 'ফোন নম্বর', en: 'Phone number' },
  name: { bn: 'নাম', en: 'Name' },
  trackingNumber: { bn: 'ট্র্যাকিং নম্বর', en: 'Tracking number' },
  rating: { bn: 'রেটিং', en: 'Rating' },
  reason: { bn: 'কারণ', en: 'Reason' },
};

function pathToString(path: (string | number | symbol)[]): string {
  return path.map((p) => (typeof p === 'number' ? `[${p}]` : String(p))).join('.');
}

function fieldLabel(field: string): { bn: string; en: string } {
  const top = field.split('.')[0];
  return FIELD_LABELS[top] ?? { bn: top, en: top };
}

function formatIssue(issue: ZodIssue): { field: string; bn: string; en: string } {
  const field = pathToString(issue.path);
  const label = fieldLabel(field);
  const code = issue.code;
  const base = ZOD_MESSAGE_MAP[code] ?? ZOD_MESSAGE_MAP.custom;

  let bn: string;
  let en: string;

  switch (code) {
    case 'invalid_type': {
      const expected = (issue as any).expected ?? 'value';
      const received = (issue as any).received ?? 'value';
      bn = `${label.bn}: ভুল ধরন (প্রত্যাশিত ${String(expected)}, পেয়েছেন ${String(received)})`;
      en = `${label.en}: invalid type (expected ${String(expected)}, received ${String(received)})`;
      break;
    }
    case 'too_small': {
      const type = (issue as any).type ?? 'value';
      const minimum = (issue as any).minimum ?? '';
      bn = `${label.bn} খুব ছোট (${type}: ন্যূনতম ${minimum})`;
      en = `${label.en} is too small (${type}: minimum ${minimum})`;
      break;
    }
    case 'too_big': {
      const type = (issue as any).type ?? 'value';
      const maximum = (issue as any).maximum ?? '';
      bn = `${label.bn} খুব বড় (${type}: সর্বোচ্চ ${maximum})`;
      en = `${label.en} is too big (${type}: maximum ${maximum})`;
      break;
    }
    case 'invalid_format': {
      const format = (issue as any).format ?? '';
      bn = `${label.bn}: অবৈধ স্ট্রিং`;
      en = `${label.en} is not a valid string (${format})`;
      break;
    }
    case 'invalid_value': {
      const values = (issue as any).values ?? [];
      bn = `${label.bn}: এর মধ্যে একটি হতে হবে ${String(values.join(', '))}`;
      en = `${label.en}: must be one of ${String(values.join(', '))}`;
      break;
    }
    case 'custom': {
      const msg = (issue as any).message ?? 'ভুল';
      // Zod email/url/uuid/date refinements surface as custom issues with a message
      const msgLower = String(msg).toLowerCase();
      if (msgLower.includes('email') || msgLower.includes('ইমেইল')) {
        bn = `${label.bn} একটি বৈধ ইমেইল ঠিকানা হতে হবে`;
        en = `${label.en} must be a valid email address`;
      } else if (msgLower.includes('url')) {
        bn = `${label.bn} একটি বৈধ URL হতে হবে`;
        en = `${label.en} must be a valid URL`;
      } else if (msgLower.includes('uuid')) {
        bn = `${label.bn} একটি বৈধ UUID হতে হবে`;
        en = `${label.en} must be a valid UUID`;
      } else if (msgLower.includes('date') || msgLower.includes('তারিখ')) {
        bn = `${label.bn} একটি বৈধ তারিখ হতে হবে`;
        en = `${label.en} must be a valid date`;
      } else {
        bn = `${label.bn}: ${String(msg)}`;
        en = `${label.en}: ${String(msg)}`;
      }
      break;
    }
    default: {
      bn = `${label.bn}: ভুল মান`;
      en = `${label.en}: invalid value`;
    }
  }

  return { field, bn, en };
}

/**
 * Transform a ZodError into a user-friendly errors map:
 * { field: [bnMessage, enMessage] }
 */
export function zodErrorToUserMessages(error: { issues: ZodIssue[] }): Record<string, string[]> {
  const errors: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const { field, bn, en } = formatIssue(issue);
    const key = field || 'general';
    if (!errors[key]) errors[key] = [];
    errors[key].push(`${bn} / ${en}`);
  }

  return errors;
}

/**
 * Create a ValidationError from a ZodError with user-friendly messages.
 */
export function zodValidationError(error: { issues: ZodIssue[] }): ValidationError {
  return new ValidationError(zodErrorToUserMessages(error));
}
