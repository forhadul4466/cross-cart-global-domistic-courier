import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-ink-50 px-4">
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50">
          <span className="text-3xl font-bold text-brand-600">404</span>
        </div>
        <h1 className="mt-6 text-2xl font-bold text-ink-900">Page not found</h1>
        <p className="mt-2 text-sm text-ink-500">The page you are looking for does not exist or has been moved.</p>
        <Link href="/" className="mp-btn-primary mt-8">
          Go to Dashboard
        </Link>
      </div>
    </div>
  );
}
