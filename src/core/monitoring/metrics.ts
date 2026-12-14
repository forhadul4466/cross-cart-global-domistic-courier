import { config } from '@config/index.js';
import { logger } from '@infra/logger/logger.js';
import crypto from 'node:crypto';

type Labels = Record<string, string | number | undefined>;

/**
 * Constant-time string comparison for shared secrets (bearer tokens, header
 * keys). `crypto.timingSafeEqual` requires equal-length buffers, so the
 * length is checked first — the short-circuit there leaks only the token
 * length, not its content.
 *
 * Intended for the /metrics scrape-token check (and any other
 * secret-vs-secret comparison); a plain `===` lets an attacker recover the
 * expected value byte-by-byte via response timing.
 */
export function timingSafeTokenCompare(provided: string, expected: string): boolean {
  const a = Buffer.from(String(provided), 'utf8');
  const b = Buffer.from(String(expected), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

interface CounterEntry {
  name: string;
  help: string;
  labels: Record<string, string>;
  value: number;
}

interface GaugeEntry {
  name: string;
  help: string;
  labels: Record<string, string>;
  value: number;
}

interface HistogramEntry {
  name: string;
  help: string;
  labels: Record<string, string>;
  buckets: number[];
  counts: number[];
  sum: number;
  count: number;
}

/** Latency buckets in milliseconds (Prometheus expects cumulative buckets). */
export const DEFAULT_DURATION_BUCKETS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];

function normalizeLabels(labels?: Labels): Record<string, string> {
  const out: Record<string, string> = {};
  if (!labels) return out;
  for (const [key, value] of Object.entries(labels)) {
    if (value === undefined) continue;
    out[key] = String(value);
  }
  return out;
}

function labelKey(labels: Record<string, string>): string {
  return Object.keys(labels)
    .sort()
    .map((key) => `${key}=${labels[key]}`)
    .join('|');
}

function escapeLabel(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function formatLabels(labels: Record<string, string>): string {
  const keys = Object.keys(labels).sort();
  if (keys.length === 0) return '';
  return `{${keys.map((key) => `${key}="${escapeLabel(labels[key])}"`).join(',')}}`;
}

function sanitizeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_:]/g, '_');
}

/**
 * Minimal Prometheus-compatible metrics registry.
 *
 * Counters/gauges/histograms are aggregated in memory (no per-request log
 * spam) and rendered at /metrics. This keeps the dependency surface small and
 * works identically with or without Redis.
 */
class MetricsCollector {
  private counters = new Map<string, CounterEntry>();
  private gauges = new Map<string, GaugeEntry>();
  private histograms = new Map<string, HistogramEntry>();
  private flushInterval: NodeJS.Timeout | null = null;
  private startedAt = Date.now();

  constructor() {
    if (config.isProd) {
      this.flushInterval = setInterval(() => this.flush(), 60000);
    }
  }

  increment(name: string, tags?: Labels, value = 1): void {
    const metric = sanitizeName(name);
    const labels = normalizeLabels(tags);
    const key = `${metric}|${labelKey(labels)}`;
    const existing = this.counters.get(key);
    if (existing) {
      existing.value += value;
      return;
    }
    this.counters.set(key, {
      name: metric,
      help: `${metric} counter`,
      labels,
      value,
    });
  }

  gauge(name: string, value: number, tags?: Labels): void {
    const metric = sanitizeName(name);
    const labels = normalizeLabels(tags);
    const key = `${metric}|${labelKey(labels)}`;
    this.gauges.set(key, {
      name: metric,
      help: `${metric} gauge`,
      labels,
      value,
    });
  }

  /** Increment or decrement a gauge (e.g. in-flight requests). */
  addGauge(name: string, delta: number, tags?: Labels): void {
    const metric = sanitizeName(name);
    const labels = normalizeLabels(tags);
    const key = `${metric}|${labelKey(labels)}`;
    const existing = this.gauges.get(key);
    if (existing) {
      existing.value += delta;
      return;
    }
    this.gauges.set(key, {
      name: metric,
      help: `${metric} gauge`,
      labels,
      value: delta,
    });
  }

  timing(name: string, durationMs: number, tags?: Labels): void {
    const metric = sanitizeName(name.endsWith('_ms') ? name : `${name}_ms`);
    const labels = normalizeLabels(tags);
    const key = `${metric}|${labelKey(labels)}`;
    let entry = this.histograms.get(key);
    if (!entry) {
      entry = {
        name: metric,
        help: `${metric} histogram`,
        labels,
        buckets: [...DEFAULT_DURATION_BUCKETS],
        counts: DEFAULT_DURATION_BUCKETS.map(() => 0),
        sum: 0,
        count: 0,
      };
      this.histograms.set(key, entry);
    }
    entry.sum += durationMs;
    entry.count += 1;
    for (let i = 0; i < entry.buckets.length; i++) {
      if (durationMs <= entry.buckets[i]) entry.counts[i] += 1;
    }
  }

  /** Record one HTTP request. `route` must be the route pattern, not the URL. */
  recordHttpRequest(method: string, route: string, statusCode: number, durationMs: number): void {
    this.increment('http_requests_total', {
      method: method.toUpperCase(),
      route,
      status: statusCode,
    });
    this.timing('http_request_duration_ms', durationMs, {
      method: method.toUpperCase(),
      route,
    });
  }

  /** Prometheus text exposition format (version 0.0.4). */
  render(): string {
    const lines: string[] = [];
    const seenTypes = new Set<string>();

    const describe = (name: string, type: 'counter' | 'gauge' | 'histogram', help: string) => {
      const key = `${name}:${type}`;
      if (seenTypes.has(key)) return;
      seenTypes.add(key);
      lines.push(`# HELP ${name} ${help}`);
      lines.push(`# TYPE ${name} ${type}`);
    };

    for (const entry of this.counters.values()) {
      describe(entry.name, 'counter', entry.help);
      lines.push(`${entry.name}${formatLabels(entry.labels)} ${entry.value}`);
    }

    for (const entry of this.gauges.values()) {
      describe(entry.name, 'gauge', entry.help);
      lines.push(`${entry.name}${formatLabels(entry.labels)} ${entry.value}`);
    }

    for (const entry of this.histograms.values()) {
      describe(entry.name, 'histogram', entry.help);
      const keys = Object.keys(entry.labels).sort();
      const base = keys.map((key) => `${key}="${escapeLabel(entry.labels[key])}"`);
      for (let i = 0; i < entry.buckets.length; i++) {
        const labels = [...base, `le="${entry.buckets[i]}"`].join(',');
        lines.push(`${entry.name}_bucket{${labels}} ${entry.counts[i]}`);
      }
      const infLabels = [...base, 'le="+Inf"'].join(',');
      lines.push(`${entry.name}_bucket{${infLabels}} ${entry.count}`);
      lines.push(`${entry.name}_sum${formatLabels(entry.labels)} ${entry.sum}`);
      lines.push(`${entry.name}_count${formatLabels(entry.labels)} ${entry.count}`);
    }

    // Process/runtime metrics are cheap and always useful for capacity alerts.
    const mem = process.memoryUsage();
    lines.push('# HELP process_uptime_seconds Process uptime in seconds');
    lines.push('# TYPE process_uptime_seconds gauge');
    lines.push(`process_uptime_seconds ${Math.round((Date.now() - this.startedAt) / 1000)}`);
    lines.push('# HELP process_resident_memory_bytes Resident memory size in bytes');
    lines.push('# TYPE process_resident_memory_bytes gauge');
    lines.push(`process_resident_memory_bytes ${mem.rss}`);
    lines.push('# HELP nodejs_heap_used_bytes Node.js heap used in bytes');
    lines.push('# TYPE nodejs_heap_used_bytes gauge');
    lines.push(`nodejs_heap_used_bytes ${mem.heapUsed}`);

    return `${lines.join('\n')}\n`;
  }

  private flush(): void {
    // Metrics stay in memory; the periodic hook exists so future exporters
    // (StatsD/OTLP) can be attached without changing call sites.
    logger.debug(
      {
        counters: this.counters.size,
        gauges: this.gauges.size,
        histograms: this.histograms.size,
      },
      'Metrics snapshot',
    );
  }

  reset(): void {
    this.counters.clear();
    this.gauges.clear();
    this.histograms.clear();
  }

  destroy(): void {
    if (this.flushInterval) {
      clearInterval(this.flushInterval);
      this.flushInterval = null;
    }
  }
}

export const metrics = new MetricsCollector();

export function trackAsync<T>(name: string, fn: () => Promise<T>, tags?: Labels): Promise<T> {
  const start = Date.now();
  return fn()
    .then((result) => {
      metrics.timing(name, Date.now() - start, { ...tags, status: 'success' });
      return result;
    })
    .catch((error) => {
      metrics.timing(name, Date.now() - start, { ...tags, status: 'error' });
      throw error;
    });
}
