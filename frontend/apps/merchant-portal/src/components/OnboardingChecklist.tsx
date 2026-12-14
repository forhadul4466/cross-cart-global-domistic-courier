'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Circle, Rocket, X } from 'lucide-react';

export interface OnboardingStep {
  id: string;
  label: string;
  description: string;
  href: string;
  done: boolean;
}

export function OnboardingChecklist({ steps }: { steps: OnboardingStep[] }) {
  const [dismissed, setDismissed] = React.useState(false);

  React.useEffect(() => {
    try {
      setDismissed(localStorage.getItem('crosscart:merchant-onboarding-dismissed') === '1');
    } catch {
      /* storage unavailable */
    }
  }, []);

  if (dismissed) return null;

  const completed = steps.filter((s) => s.done).length;
  const percent = Math.round((completed / Math.max(steps.length, 1)) * 100);
  const next = steps.find((s) => !s.done);

  if (completed === steps.length) return null;

  return (
    <div className="rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 to-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-brand-600 p-2 text-white"><Rocket className="h-5 w-5" /></span>
          <div>
            <h3 className="text-base font-semibold text-ink-900">Get set up in a few minutes</h3>
            <p className="text-sm text-ink-500">{completed} of {steps.length} steps complete — finish setup to unlock faster booking.</p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Dismiss onboarding checklist"
          onClick={() => {
            setDismissed(true);
            try { localStorage.setItem('crosscart:merchant-onboarding-dismissed', '1'); } catch { /* storage unavailable */ }
          }}
          className="rounded-lg p-1 text-ink-400 hover:bg-white hover:text-ink-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 h-2 overflow-hidden rounded-full bg-white">
        <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${percent}%` }} />
      </div>

      <div className="mt-4 grid gap-2 md:grid-cols-2">
        {steps.map((step) => (
          <Link
            key={step.id}
            href={step.href}
            className="flex items-start gap-2 rounded-xl border border-white bg-white/80 p-3 transition-colors hover:border-brand-300"
          >
            {step.done ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
            ) : (
              <Circle className="mt-0.5 h-4 w-4 shrink-0 text-ink-300" />
            )}
            <span className="min-w-0">
              <span className={`block text-sm font-medium ${step.done ? 'text-ink-400 line-through' : 'text-ink-900'}`}>{step.label}</span>
              <span className="block text-xs text-ink-500">{step.description}</span>
            </span>
          </Link>
        ))}
      </div>

      {next ? (
        <Link href={next.href} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
          Continue: {next.label} <ArrowRight className="h-4 w-4" />
        </Link>
      ) : null}
    </div>
  );
}
