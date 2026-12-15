import { FinancialLedger } from '@dbmodels/enterprise.models.js';
import { newNumber } from '@core/utils/scope.js';

export interface LedgerInput {
  organizationId?: string;
  franchiseId?: string;
  branchId?: string;
  hubId?: string;
  merchantId?: string;
  riderId?: string;
  customerId?: string;
  type: string;
  direction: 'CREDIT' | 'DEBIT';
  amount: number;
  referenceType?: string;
  referenceId?: string;
  description?: string;
  metadata?: Record<string, any>;
  reversalOf?: string;
}

/** Append one immutable entry to the company financial ledger. */
export async function postLedgerEntry(input: LedgerInput, actorId: string) {
  if (!Number.isFinite(Number(input.amount)) || Number(input.amount) < 0) {
    throw new Error('Ledger amount must be a non-negative number');
  }
  return FinancialLedger.create({
    entryNumber: newNumber('LED'),
    ...input,
    amount: Math.round(Number(input.amount) * 100) / 100,
    createdBy: actorId,
  });
}
