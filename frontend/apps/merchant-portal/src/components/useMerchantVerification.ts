'use client';

import { useMerchantProfile } from '@crosscart/hooks';

export function useMerchantVerification() {
  const { data: profile, isLoading } = useMerchantProfile();
  const status = profile?.verificationStatus as string | undefined;
  const isVerified = status === 'VERIFIED';
  const isActive = profile?.isActive !== false;
  return { profile, status, isVerified, isActive, isLoading };
}
