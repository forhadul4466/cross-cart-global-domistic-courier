import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoutingService } from '@modules/maps/services/routing.service.js';

const OSRM_OK = {
  code: 'Ok',
  routes: [
    {
      distance: 5200.4,
      duration: 720.2,
      geometry: { type: 'LineString', coordinates: [[90.4125, 23.8103], [90.42, 23.82]] },
      legs: [
        {
          distance: 5200.4,
          duration: 720.2,
          steps: [
            {
              distance: 300,
              duration: 40,
              name: 'Mirpur Road',
              maneuver: { type: 'turn', modifier: 'right' },
            },
          ],
        },
      ],
    },
    {
      distance: 6100,
      duration: 800,
      geometry: { type: 'LineString', coordinates: [[90.4125, 23.8103], [90.43, 23.83]] },
      legs: [],
    },
  ],
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('RoutingService (OSRM)', () => {
  it('returns the primary road route with distance, duration, geometry, steps and alternatives', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(OSRM_OK), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const service = new RoutingService();

    const result = await service.getRoute(
      [
        { latitude: 23.8103, longitude: 90.4125 },
        { latitude: 23.82, longitude: 90.42 },
      ],
      'full',
      { alternatives: true, steps: true },
    );

    expect(result.distance).toBeCloseTo(5200.4);
    expect(result.duration).toBeCloseTo(720.2);
    expect(result.geometry.type).toBe('LineString');
    expect(result.legs[0].steps[0].instruction).toBe('Turn right onto Mirpur Road');
    expect(result.alternatives).toHaveLength(1);
    expect(result.alternatives[0].distance).toBe(6100);
    expect(result.code).toBe('Ok');

    const requestedUrl = String((fetchMock.mock.calls[0] as any[])[0]);
    expect(requestedUrl).toContain('/route/v1/driving/90.4125,23.8103;90.42,23.82');
    expect(requestedUrl).toContain('alternatives=true');
    expect(requestedUrl).toContain('geometries=geojson');
    expect(requestedUrl).toContain('overview=full');
  });

  it('never falls back to a straight-line distance when OSRM has no route', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: 'NoRoute', message: 'Impossible route' }), { status: 200 }),
      ),
    );
    const service = new RoutingService();
    await expect(
      service.getRoute([
        { latitude: 23.8, longitude: 90.4 },
        { latitude: 23.9, longitude: 90.5 },
      ]),
    ).rejects.toMatchObject({ statusCode: 422, code: 'ROUTE_NOT_FOUND' });
  });

  it('maps upstream HTTP errors to 502 and network failures to 503', async () => {
    const service = new RoutingService();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('upstream down', { status: 500 })),
    );
    await expect(
      service.getRoute([
        { latitude: 23.8, longitude: 90.4 },
        { latitude: 23.9, longitude: 90.5 },
      ]),
    ).rejects.toMatchObject({ statusCode: 502, code: 'MAP_UPSTREAM_ERROR' });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    await expect(
      service.getEta({ latitude: 23.8, longitude: 90.4 }, { latitude: 23.9, longitude: 90.5 }),
    ).rejects.toMatchObject({ statusCode: 503, code: 'MAP_SERVICE_UNAVAILABLE' });
  });

  it('validates waypoints before calling OSRM', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const service = new RoutingService();
    await expect(service.getRoute([{ latitude: 23.8, longitude: 90.4 }])).rejects.toMatchObject({
      statusCode: 400,
      code: 'ROUTE_WAYPOINTS_REQUIRED',
    });
    await expect(
      service.getRoute([
        { latitude: 120, longitude: 90.4 },
        { latitude: 23.9, longitude: 90.5 },
      ]),
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_COORDINATES' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('formats ETA and optimizes stop order with the OSRM table', async () => {
    const table = {
      code: 'Ok',
      distances: [
        [0, 1000, 500],
        [1000, 0, 700],
        [500, 700, 0],
      ],
      durations: [
        [0, 100, 50],
        [100, 0, 70],
        [50, 70, 0],
      ],
    };
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => Promise.resolve(jsonResponse(table)))
      .mockImplementation(() => Promise.resolve(jsonResponse(OSRM_OK)));
    vi.stubGlobal('fetch', fetchMock);
    const service = new RoutingService();

    const optimized = await service.optimizeRoute(
      { latitude: 23.8, longitude: 90.4 },
      [
        { id: 'far', latitude: 23.9, longitude: 90.5 },
        { id: 'near', latitude: 23.81, longitude: 90.41 },
      ],
    );
    expect(optimized.stopOrder).toEqual(['near', 'far']);
    expect(optimized.waypoints[1].latitude).toBeCloseTo(23.81);
    expect(String((fetchMock.mock.calls[0] as any[])[0])).toContain('/table/v1/driving/');

    const eta = await service.getEta(
      { latitude: 23.8103, longitude: 90.4125 },
      { latitude: 23.82, longitude: 90.42 },
    );
    expect(eta.distance).toBeGreaterThan(0);
    expect(eta.duration).toBeGreaterThan(0);
    expect(eta.distanceText).toMatch(/km$/);
    expect(eta.durationText).toMatch(/min$/);
    expect(Number.isNaN(Date.parse(eta.arrivalTime))).toBe(false);
  });
});
