import Link from 'next/link';
import { PackageSearch, ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="bg-slate-50 min-h-[60vh] flex flex-col items-center justify-center px-4 text-center py-20">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-50 border border-primary-100">
        <PackageSearch className="h-8 w-8 text-primary-600" />
      </div>
      <h1 className="mb-2 text-5xl font-bold text-navy-900 font-display">404</h1>
      <p className="mb-8 text-lg text-slate-600">The page you&apos;re looking for doesn&apos;t exist.</p>
      <Link href="/" className="btn-primary">
        <ArrowLeft className="w-4 h-4" />
        Back to Home
      </Link>
    </div>
  );
}
