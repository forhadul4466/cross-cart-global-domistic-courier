import Link from 'next/link';
import { Package } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="flex items-center justify-center min-h-[70vh] px-4">
      <div className="text-center max-w-md">
        <div className="w-20 h-20 rounded-2xl bg-warm-100 flex items-center justify-center mx-auto mb-6">
          <Package className="h-10 w-10 text-warm-300" />
        </div>
        <h1 className="text-6xl font-bold text-warm-900 mb-4">404</h1>
        <p className="text-xl text-warm-600 mb-2">Page Not Found</p>
        <p className="text-sm text-warm-400 mb-8">
          The page you are looking for does not exist or has been moved.
        </p>
        <Link
          href="/"
          className="pn-btn-primary"
        >
          Back to Home
        </Link>
      </div>
    </div>
  );
}
