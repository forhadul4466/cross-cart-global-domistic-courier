import { bool, num, str } from '@core/utils/swagger.js';

const nullableStr = (description?: string) => ({
  type: ['string', 'null'],
  ...(description ? { description } : {}),
});

export const paymentProofSchema = {
  type: ['object', 'null'],
  description: 'Proof of payment submitted by the payer (null until submitted)',
  properties: {
    transactionId: str('Transaction ID from bKash, Nagad or the bank'),
    senderNumber: nullableStr('Sender mobile number (optional)'),
    amount: { type: ['number', 'null'], description: 'Amount the payer reports' },
    note: nullableStr('Optional note from the payer'),
    submittedAt: str(),
  },
};

export const paymentSchema = {
  type: 'object',
  properties: {
    id: str('Payment ID'),
    paymentNumber: str('Quote this reference when paying'),
    merchantId: str(),
    userId: str(),
    merchant: { type: 'object', additionalProperties: true },
    customer: { type: 'object', additionalProperties: true },
    amount: num(),
    method: str('BKASH | NAGAD | BANK | CASH | OTHER (locker fees: BANGLA_QR)'),
    purpose: { type: 'string', enum: ['WALLET_TOPUP', 'CUSTOMER_WALLET_TOPUP', 'LOCKER_FEE', 'COD_COLLECTION', 'OTHER'] },
    status: {
      type: 'string',
      enum: ['PENDING', 'AWAITING_VERIFICATION', 'PROCESSING', 'COMPLETED', 'REJECTED', 'FAILED', 'REFUNDED', 'CANCELLED'],
    },
    proof: paymentProofSchema,
    rejectionReason: str('Reason given when finance rejected the payment'),
    gateway: str('Payment gateway name'),
    gatewayTransactionId: str(),
    transactionId: str(),
    reference: str(),
    note: str('Staff note'),
    createdAt: str(),
    completedAt: str(),
  },
};

export const manualGatewaySchema = {
  type: 'object',
  properties: {
    name: str('Always MANUAL'),
    manual: bool('Always true: the payer pays outside the system'),
    sandboxMode: bool('Always false; the dev-only sandbox never changes this'),
    instructions: {
      type: 'object',
      properties: {
        title: str(),
        steps: { type: 'array', items: str() },
        method: str('BKASH | NAGAD | BANK | CASH | OTHER'),
        accountType: str('bKash | Nagad | Bank | Other'),
        accountNumber: nullableStr(),
        accountName: nullableStr(),
        reference: str('Payment number the payer must quote'),
      },
    },
  },
};
