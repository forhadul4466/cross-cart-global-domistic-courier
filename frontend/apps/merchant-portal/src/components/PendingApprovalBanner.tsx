'use client';

import { ShieldCheck, Clock, XCircle } from 'lucide-react';

export function PendingApprovalBanner({ status }: { status?: string }) {
  if (status === 'VERIFIED') return null;

  if (status === 'REJECTED' || status === 'SUSPENDED') {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4">
        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
        <div>
          <p className="text-sm font-semibold text-red-800">
            Your merchant account is {status === 'REJECTED' ? 'not approved' : 'suspended'}
          </p>
          <p className="mt-0.5 text-sm text-red-700">
            You can only view your data. Contact support to resolve this.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
      <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
      <div>
        <p className="text-sm font-semibold text-amber-800">Account pending admin approval</p>
        <p className="mt-0.5 text-sm text-amber-700">
          Once approved, you&apos;ll be able to create parcels, schedule pickups and start shipping.
          You can view all your data in the meantime.
        </p>
      </div>
      <ShieldCheck className="ml-auto hidden h-5 w-5 shrink-0 text-amber-400 sm:block" />
    </div>
  );
}
