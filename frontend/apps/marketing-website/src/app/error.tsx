'use client';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-default-200 bg-white p-8 text-center shadow-card">
        <h2 className="text-lg font-semibold text-default-900">Something went wrong</h2>
        <p className="mt-1 text-sm text-default-500">
          An unexpected error occurred. Please try again.
        </p>
        {error?.message && (
          <p className="mt-3 rounded-lg bg-default-50 p-2 text-xs text-default-500 break-all">
            {error.message}
          </p>
        )}
        <button
          type="button"
          onClick={reset}
          className="mt-5 inline-flex items-center rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 transition-colors"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
