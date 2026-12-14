// The scanner lives in the shared UI package so every panel uses the same
// capture → spinner → backend-response flow. Kept as a thin re-export so
// existing imports in this app keep working.
export { CodeScanner as default, extractTrackingNumber } from '@crosscart/ui';
