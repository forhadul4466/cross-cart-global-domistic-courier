import { config } from '@config/index.js';
import { AppError, ValidationError } from '@core/errors/index.js';
import { normalizeBdPhone, sanitizePhone } from '@core/utils/helpers.js';

/**
 * Manual payment rules shared by the payments, wallet and locker modules.
 * Money is never credited automatically: the payer pays outside the system,
 * submits a transaction id as proof, and finance approves or rejects it.
 */

export const PAYMENT_STATUS = {
  PENDING: 'PENDING',
  AWAITING_VERIFICATION: 'AWAITING_VERIFICATION',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  REJECTED: 'REJECTED',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
} as const;

/** Statuses that still accept proof and can be approved or rejected. */
export const OPEN_PAYMENT_STATUSES: string[] = [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.AWAITING_VERIFICATION];

/** A transaction id held by one of these payments cannot be claimed again. */
export const CLAIMED_TRANSACTION_STATUSES: string[] = [PAYMENT_STATUS.COMPLETED, PAYMENT_STATUS.AWAITING_VERIFICATION];

export const MANUAL_METHODS = ['BKASH', 'NAGAD', 'BANK', 'CASH', 'OTHER'] as const;
export type ManualMethod = (typeof MANUAL_METHODS)[number];

export function isManualMethod(value: string): value is ManualMethod {
  return (MANUAL_METHODS as readonly string[]).includes(value);
}

export interface ManualPaymentInstructions {
  title: string;
  steps: string[];
  method: ManualMethod;
  accountType: 'bKash' | 'Nagad' | 'Bank' | 'Other';
  accountNumber: string | null;
  accountName: string | null;
  reference: string;
}

export interface PaymentProofInput {
  transactionId?: string;
  senderNumber?: string | null;
  amount?: number | null;
  note?: string | null;
}

export interface NormalizedPaymentProof {
  transactionId: string;
  senderNumber: string | null;
  amount: number | null;
  note: string | null;
}

export interface PaymentLike {
  _id?: unknown;
  id?: unknown;
  proof?: {
    transactionId?: string;
    senderNumber?: string | null;
    amount?: number | null;
    note?: string | null;
    submittedAt?: Date;
  } | null;
  rejectionReason?: string | null;
}

const TRANSACTION_ID_PATTERN = /^[A-Z0-9_-]{4,64}$/;
const BD_MOBILE_PATTERN = /^01[3-9]\d{8}$/;

const round2 = (n: number) => Math.round(n * 100) / 100;

const formatAmount = (value: number): string => (Number.isInteger(value) ? String(value) : value.toFixed(2));

export function manualOnlyError(message: string): AppError {
  return new AppError(message, 403, 'MANUAL_PAYMENT_ONLY');
}

/** Only PAYMENT_SANDBOX=true lets a payment complete without finance approval. */
export function assertSandboxPayments(): void {
  if (!config.payment.sandbox) {
    throw manualOnlyError('Payments are completed manually. Submit proof of payment and wait for finance approval.');
  }
}

/** Validates a payer's proof and returns the stored form. Amount must equal the payment amount. */
export function normalizePaymentProof(input: PaymentProofInput, expectedAmount: number): NormalizedPaymentProof {
  const errors: Record<string, string[]> = {};

  const transactionId = typeof input.transactionId === 'string' ? input.transactionId.trim().toUpperCase() : '';
  if (!TRANSACTION_ID_PATTERN.test(transactionId)) {
    errors.transactionId = ['Transaction ID must be 4-64 characters: letters, digits, "-" or "_"'];
  }

  const sender = typeof input.senderNumber === 'string' ? input.senderNumber.trim() : '';
  if (sender && !BD_MOBILE_PATTERN.test(sanitizePhone(sender))) {
    errors.senderNumber = ['Enter a valid Bangladesh mobile number, for example 01XXXXXXXXX'];
  }

  let amount: number | null = null;
  if (input.amount !== undefined && input.amount !== null) {
    const value = Number(input.amount);
    if (!Number.isFinite(value) || value <= 0) {
      errors.amount = ['Amount must be greater than 0'];
    } else if (round2(value) !== round2(expectedAmount)) {
      errors.amount = [`Amount must match the payment amount of ৳${formatAmount(round2(expectedAmount))}`];
    } else {
      amount = round2(value);
    }
  }

  const note = typeof input.note === 'string' ? input.note.trim() : '';
  if (note.length > 500) errors.note = ['Note must be 500 characters or fewer'];

  if (Object.keys(errors).length > 0) throw new ValidationError(errors);

  return {
    transactionId,
    senderNumber: sender ? normalizeBdPhone(sender) : null,
    amount,
    note: note || null,
  };
}

const ACCOUNT_TYPES: Record<ManualMethod, ManualPaymentInstructions['accountType']> = {
  BKASH: 'bKash',
  NAGAD: 'Nagad',
  BANK: 'Bank',
  CASH: 'Other',
  OTHER: 'Other',
};

/** Locker fees (BANGLA_QR) and other unlisted methods show the first configured account. */
function resolveInstructionMethod(method: string): ManualMethod {
  const requested = method.toUpperCase();
  if (isManualMethod(requested)) return requested;
  const manual = config.manualPayment;
  if (manual.bkashNumber) return 'BKASH';
  if (manual.nagadNumber) return 'NAGAD';
  if (manual.bankAccountNo) return 'BANK';
  return 'OTHER';
}

export function buildManualInstructions(input: { method: string; amount: number; reference: string }): ManualPaymentInstructions {
  const method = resolveInstructionMethod(input.method);
  const manual = config.manualPayment;
  const amount = `৳${formatAmount(round2(input.amount))}`;
  const reference = input.reference;
  const note = manual.note ? [manual.note] : [];
  const contactSupport = [
    'Payment details are not configured yet. Contact Cross Cart support for the account to pay.',
    `Quote ${reference} when you contact support.`,
  ];

  if (method === 'BKASH' || method === 'NAGAD') {
    const isBkash = method === 'BKASH';
    const label = isBkash ? 'bKash' : 'Nagad';
    const number = isBkash ? manual.bkashNumber : manual.nagadNumber;
    const name = isBkash ? manual.bkashName : manual.nagadName;
    return {
      title: `Pay with ${label} Send Money`,
      method,
      accountType: ACCOUNT_TYPES[method],
      accountNumber: number || null,
      accountName: number && name ? name : null,
      reference,
      steps: number
        ? [
            `Open ${label} and choose Send Money.`,
            `Send ${amount} to ${number}${name ? ` (${name})` : ''}.`,
            `Use ${reference} as the reference.`,
            `Enter the ${label} transaction ID below after you pay.`,
            ...note,
          ]
        : contactSupport,
    };
  }

  if (method === 'BANK') {
    const number = manual.bankAccountNo || null;
    const name = number ? manual.bankAccountName || null : null;
    const branch = [manual.bankName, manual.bankBranch].filter(Boolean).join(', ');
    return {
      title: 'Pay by bank transfer',
      method,
      accountType: ACCOUNT_TYPES[method],
      accountNumber: number,
      accountName: name,
      reference,
      steps: number
        ? [
            `Transfer ${amount} to ${name ?? 'the account'}${branch ? ` at ${branch}` : ''}, account ${number}.`,
            `Use ${reference} as the transfer reference.`,
            'Enter the bank transaction reference below after you transfer.',
            ...note,
          ]
        : contactSupport,
    };
  }

  if (method === 'CASH') {
    return {
      title: 'Pay cash at a counter',
      method,
      accountType: ACCOUNT_TYPES[method],
      accountNumber: null,
      accountName: null,
      reference,
      steps: [
        `Pay ${amount} in cash at a Cross Cart counter.`,
        `Quote ${reference} at the counter.`,
        'Enter the receipt number below after you pay.',
        ...note,
      ],
    };
  }

  return {
    title: 'Arrange payment with support',
    method: 'OTHER',
    accountType: ACCOUNT_TYPES.OTHER,
    accountNumber: null,
    accountName: null,
    reference,
    steps: [
      `Contact Cross Cart support to arrange payment of ${amount}.`,
      `Quote ${reference} when you contact support.`,
      'Enter the transaction reference below after you pay.',
      ...note,
    ],
  };
}

/** Public payment shape: `proof` is null until the payer submits one. */
export function toPaymentView<T extends PaymentLike>(payment: T) {
  const proof = payment.proof?.transactionId
    ? {
        transactionId: payment.proof.transactionId,
        senderNumber: payment.proof.senderNumber ?? null,
        amount: payment.proof.amount ?? null,
        note: payment.proof.note ?? null,
        submittedAt: payment.proof.submittedAt,
      }
    : null;
  return {
    ...payment,
    id: String(payment._id ?? payment.id ?? ''),
    proof,
  };
}

/** Response of every initiate endpoint: the payment plus manual instructions. */
export function manualPaymentResponse(payment: PaymentLike & { amount: number; method: string; paymentNumber: string }) {
  return {
    payment: toPaymentView(payment),
    gateway: {
      name: 'MANUAL' as const,
      manual: true as const,
      sandboxMode: false as const,
      instructions: buildManualInstructions({
        method: payment.method,
        amount: payment.amount,
        reference: payment.paymentNumber,
      }),
    },
  };
}
