import { FastifyInstance } from 'fastify';
import { authenticate } from '@core/middleware/auth.js';
import { RouteController } from '../controllers/route.controller.js';
import { ok, str, num, int, query, params } from '@core/utils/swagger.js';

const controller = new RouteController();

export async function routeRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/optimize', {
    schema: {
      tags: ['Routes'],
      summary: 'Optimize delivery route',
      description: 'Compute the optimal visiting order for a set of delivery stops using nearest-neighbour algorithm',
      body: {
        type: 'object',
        required: ['riderLatitude', 'riderLongitude', 'stops'],
        properties: {
          riderLatitude: num('Rider starting latitude'),
          riderLongitude: num('Rider starting longitude'),
          stops: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['latitude', 'longitude'],
              properties: {
                id: str('Stop identifier (e.g. parcelId)'),
                latitude: num(),
                longitude: num(),
                priority: int('Lower is higher priority'),
              },
            },
          },
        },
      },
      response: ok({
        optimizedStops: { type: 'array', items: { type: 'object', additionalProperties: true } },
        totalDistanceKm: num(),
      }),
    },
  }, controller.optimizeDeliveryRoute.bind(controller));

  app.get('/eta', {
    schema: {
      tags: ['Routes'],
      summary: 'Get ETA',
      description: 'Estimate travel time between two points (default 30 km/h average speed)',
      query: query({
        fromLat: num('Origin latitude (required)'),
        fromLng: num('Origin longitude (required)'),
        toLat: num('Destination latitude (required)'),
        toLng: num('Destination longitude (required)'),
      }),
      response: ok({
        distanceKm: num(),
        etaMinutes: num('Estimated travel time in minutes'),
        speedKmh: num('Assumed speed'),
      }),
    },
  }, controller.getEta.bind(controller));

  app.post('/distance-matrix', {
    schema: {
      tags: ['Routes'],
      summary: 'Distance matrix',
      description: 'Compute pairwise distances between a set of points',
      body: {
        type: 'object',
        required: ['points'],
        properties: {
          points: {
            type: 'array',
            minItems: 1,
            items: { type: 'object', required: ['latitude', 'longitude'], properties: { latitude: num(), longitude: num() } },
          },
        },
      },
      response: ok({
        matrix: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: '2D distance matrix in km' },
        size: int('Number of points'),
      }),
    },
  }, controller.getDistanceMatrix.bind(controller));

  app.post('/assign-zone', {
    schema: {
      tags: ['Routes'],
      summary: 'Assign rider to zone',
      description: 'Assign a rider to a delivery zone',
      body: {
        type: 'object',
        required: ['riderId', 'zoneId'],
        properties: {
          riderId: str(),
          zoneId: str('Delivery zone ID'),
        },
      },
      response: ok({ riderId: str(), zoneId: str(), assignedAt: str() }),
    },
  }, controller.assignRiderToZone.bind(controller));

  app.get('/hub-for-district/:district', {
    schema: {
      tags: ['Routes'],
      summary: 'Hub for district',
      description: 'Find the serving hub for a given district',
      params: params({ district: str('District name, e.g. Dhaka') }, ['district']),
      response: ok({ hub: { type: 'object', additionalProperties: true } }),
    },
  }, controller.getHubForDistrict.bind(controller));
}
