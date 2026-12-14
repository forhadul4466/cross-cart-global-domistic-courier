import type mongoose from 'mongoose';
import { User } from '@dbmodels/models/index.js';
import { escapeRegex } from '@core/utils/helpers.js';

/**
 * Resolve a receiver phone to a customer account. Matches by the last 11
 * digits so +880 / 880 / local formats all resolve to the same wallet.
 */
export async function findReceiverUserId(
  phone: string | null | undefined,
  session?: mongoose.ClientSession,
): Promise<string | null> {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 6) return null;
  const local = digits.length >= 11 ? digits.slice(-11) : digits;
  const query = User.findOne({
    deletedAt: null,
    phone: { $regex: `${escapeRegex(local)}$` },
  })
    .select('_id role')
    .lean();
  if (session) query.session(session);
  const user = await query;
  return user?._id ? String((user as any)._id) : null;
}
