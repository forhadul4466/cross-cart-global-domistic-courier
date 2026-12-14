'use client';

import { useState } from 'react';
import { Star, Loader2 } from 'lucide-react';
import { parcelsApi } from '@crosscart/api-client';
import { toast } from '@crosscart/ui';

export function DeliveryReviewClient({ trackingNumber, existingReview }: { trackingNumber: string; existingReview?: any }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(!!existingReview);

  if (existingReview || submitted) {
    return (
      <div className="card p-6">
        <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-400">Delivery Review</h3>
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((star) => (
            <Star
              key={star}
              className={`h-5 w-5 ${(existingReview?.rating || rating) >= star ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`}
            />
          ))}
          <span className="ml-2 text-sm text-slate-600">{existingReview?.rating || rating}/5</span>
        </div>
        {existingReview?.comment || comment ? (
          <p className="mt-3 text-sm text-slate-700">{existingReview?.comment || comment}</p>
        ) : null}
        <p className="mt-2 text-xs text-green-600">Thank you for your review!</p>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating < 1) {
      toast.error('Please select a rating');
      return;
    }
    try {
      setSubmitting(true);
      await parcelsApi.submitReview(trackingNumber, { rating, comment, customerName: name, customerPhone: phone });
      setSubmitted(true);
      toast.success('Review submitted successfully');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to submit review');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="card p-6">
      <h3 className="mb-1 text-sm font-bold uppercase tracking-wider text-slate-400">Rate Your Delivery</h3>
      <p className="mb-4 text-xs text-slate-500">Share your experience with the rider/delivery.</p>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <p className="mb-2 text-sm text-slate-700">Rating</p>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                type="button"
                key={star}
                onMouseEnter={() => setHover(star)}
                onMouseLeave={() => setHover(0)}
                onClick={() => setRating(star)}
                className="p-0.5"
              >
                <Star
                  className={`h-7 w-7 transition-colors ${
                    (hover || rating) >= star ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                  }`}
                />
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name (optional)"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone (optional)"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Write your review (optional)"
          rows={3}
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
        />
        <button
          type="submit"
          disabled={submitting || rating < 1}
          className="btn-primary !py-2.5 !text-sm disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Submit Review
        </button>
      </form>
    </div>
  );
}
