import { describe, it, expect, beforeEach } from 'vitest';
import { metrics } from '../../../src/core/monitoring/metrics';

describe('Prometheus metrics registry', () => {
  beforeEach(() => {
    metrics.reset();
  });

  it('aggregates counters with labels', () => {
    metrics.increment('test_events_total');
    metrics.increment('test_events_total', { status: 'ok' });
    metrics.increment('test_events_total', { status: 'ok' }, 3);

    const text = metrics.render();
    expect(text).toContain('# TYPE test_events_total counter');
    expect(text).toContain('test_events_total 1');
    expect(text).toContain('test_events_total{status="ok"} 4');
  });

  it('tracks gauges as a single latest value', () => {
    metrics.gauge('queue_depth', 5, { queue: 'email' });
    metrics.gauge('queue_depth', 9, { queue: 'email' });
    metrics.addGauge('in_flight', 1);
    metrics.addGauge('in_flight', -1);

    const text = metrics.render();
    expect(text).toContain('queue_depth{queue="email"} 9');
    expect(text).toContain('in_flight 0');
  });

  it('renders cumulative histogram buckets and sums', () => {
    metrics.timing('db_query', 12);
    metrics.timing('db_query', 80);

    const text = metrics.render();
    expect(text).toContain('# TYPE db_query_ms histogram');
    expect(text).toContain('db_query_ms_bucket{le="10"} 0');
    expect(text).toContain('db_query_ms_bucket{le="25"} 1');
    expect(text).toContain('db_query_ms_bucket{le="100"} 2');
    expect(text).toContain('db_query_ms_bucket{le="+Inf"} 2');
    expect(text).toContain('db_query_ms_sum 92');
    expect(text).toContain('db_query_ms_count 2');
  });

  it('records HTTP requests against the route pattern', () => {
    metrics.recordHttpRequest('post', '/api/v1/parcels/:id', 201, 42);

    const text = metrics.render();
    expect(text).toContain('http_requests_total{method="POST",route="/api/v1/parcels/:id",status="201"} 1');
    expect(text).toContain('http_request_duration_ms_count{method="POST",route="/api/v1/parcels/:id"} 1');
  });

  it('escapes quotes and newlines in label values', () => {
    metrics.increment('escape_test_total', { route: 'a"b\nc' });
    const text = metrics.render();
    expect(text).toContain('route="a\\"b\\nc"');
  });

  it('exposes process gauges', () => {
    const text = metrics.render();
    expect(text).toContain('process_uptime_seconds');
    expect(text).toContain('process_resident_memory_bytes');
    expect(text).toContain('nodejs_heap_used_bytes');
  });
});
