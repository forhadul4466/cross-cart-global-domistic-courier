import { Suspense } from 'react';
import TrackContent from './TrackContent';

export const metadata = {
  title: 'Track Your Parcel',
  description: 'Track your Cross Cart parcel in real time. Enter your tracking number to see live delivery status.',
};

export default function TrackPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50 pt-32" />}>
      <TrackContent />
    </Suspense>
  );
}
