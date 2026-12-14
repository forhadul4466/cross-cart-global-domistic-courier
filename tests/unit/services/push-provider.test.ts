/**
 * Unit tests for the Firebase Cloud Messaging push provider.
 *
 * Covers the three delivery modes:
 *  - HTTP v1 with a service account (OAuth2 JWT exchange)
 *  - legacy server-key endpoint (fallback)
 *  - sandbox outbox when nothing is configured
 */

import { generateKeyPairSync } from 'crypto';
import { config } from '../../../src/config/index';
import { SandboxMessage } from '../../../src/core/infrastructure/sandbox/sandbox-message.model';
import { FcmPushProvider } from '../../../src/modules/notification/providers/notification-providers';

const push = config.push as unknown as Record<string, string>;
const originalPush = { ...push };

function configurePush(values: Partial<Record<
  'serverKey' | 'projectId' | 'clientEmail' | 'privateKey' | 'vapidPublicKey',
  string
>>): void {
  push.serverKey = '';
  push.projectId = '';
  push.clientEmail = '';
  push.privateKey = '';
  push.vapidPublicKey = '';
  Object.assign(push, values);
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

const { privateKey: TEST_PRIVATE_KEY } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

describe('FcmPushProvider', () => {
  afterEach(() => {
    Object.assign(push, originalPush);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('captures the push in the sandbox outbox when no credentials are configured', async () => {
    configurePush({});
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const create = vi.spyOn(SandboxMessage, 'create').mockResolvedValue({ _id: 'push-doc-1' } as any);

    const result = await new FcmPushProvider().send('device-token', 'Title', 'Body', { awb: 'CC1' });

    expect(result).toMatchObject({ success: true, provider: 'sandbox-push', messageId: 'sandbox-push-doc-1' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ channel: 'push', subject: 'Title', body: 'Body', meta: { awb: 'CC1' } }),
    );
  });

  it('sends through the FCM HTTP v1 API using a service-account JWT', async () => {
    configurePush({
      projectId: 'test-project-v1',
      clientEmail: 'firebase@test-project.iam.gserviceaccount.com',
      privateKey: TEST_PRIVATE_KEY,
    });

    const fetchMock = vi
      .fn()
      // 1. OAuth2 token exchange
      .mockResolvedValueOnce(jsonResponse({ access_token: 'ya29.token', expires_in: 3600 }))
      // 2. messages:send
      .mockResolvedValueOnce(jsonResponse({ name: 'projects/test-project-v1/messages/42' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await new FcmPushProvider().send('device-token', 'Title', 'Body', {
      awb: 'CC123',
      attempt: 2,
    });

    expect(result).toMatchObject({
      success: true,
      provider: 'fcm-v1',
      messageId: 'projects/test-project-v1/messages/42',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0];
    expect(tokenUrl).toBe('https://oauth2.googleapis.com/token');
    expect(tokenInit.method).toBe('POST');
    expect(String(tokenInit.body)).toContain(
      'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer',
    );
    expect(String(tokenInit.body)).toContain('assertion=');

    const [sendUrl, sendInit] = fetchMock.mock.calls[1];
    expect(sendUrl).toBe(
      'https://fcm.googleapis.com/v1/projects/test-project-v1/messages:send',
    );
    expect(sendInit.headers.Authorization).toBe('Bearer ya29.token');
    const payload = JSON.parse(sendInit.body);
    expect(payload.message.token).toBe('device-token');
    expect(payload.message.notification).toEqual({ title: 'Title', body: 'Body' });
    // FCM v1 requires string data values.
    expect(payload.message.data).toEqual({ awb: 'CC123', attempt: '2' });
  });

  it('reuses the cached OAuth token across sends for the same service account', async () => {
    configurePush({
      projectId: 'test-project-cache',
      clientEmail: 'firebase@test-project-cache.iam.gserviceaccount.com',
      privateKey: TEST_PRIVATE_KEY,
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'cached-token', expires_in: 3600 }))
      .mockResolvedValue(jsonResponse({ name: 'projects/test-project-cache/messages/1' }));
    vi.stubGlobal('fetch', fetchMock);

    const provider = new FcmPushProvider();
    await provider.send('device-a', 'T', 'B');
    await provider.send('device-b', 'T', 'B');

    // 1 token exchange + 2 sends (the second send reuses the cached token).
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer cached-token');
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer cached-token');
  });

  it('prefers HTTP v1 over the legacy server key when both are configured', async () => {
    configurePush({
      serverKey: 'legacy-key',
      projectId: 'test-project-priority',
      clientEmail: 'firebase@test-project-priority.iam.gserviceaccount.com',
      privateKey: TEST_PRIVATE_KEY,
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'priority-token', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({ name: 'projects/test-project-priority/messages/9' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await new FcmPushProvider().send('device-token', 'Title', 'Body');

    expect(result.provider).toBe('fcm-v1');
    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://fcm.googleapis.com/v1/projects/test-project-priority/messages:send',
    );
  });

  it('uses the legacy server-key endpoint when only FCM_SERVER_KEY is set', async () => {
    configurePush({ serverKey: 'legacy-server-key' });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ success: 1, results: [{ message_id: 'm-1' }] }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await new FcmPushProvider().send('device-token', 'Title', 'Body', {
      awb: 'CC9',
    });

    expect(result).toMatchObject({ success: true, provider: 'fcm-legacy', messageId: 'm-1' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://fcm.googleapis.com/fcm/send');
    expect(init.headers.Authorization).toBe('key=legacy-server-key');
    const payload = JSON.parse(init.body);
    expect(payload.to).toBe('device-token');
    expect(payload.notification).toEqual({ title: 'Title', body: 'Body' });
    expect(payload.data).toEqual({ awb: 'CC9' });
  });

  it('reports a failed v1 send instead of throwing', async () => {
    configurePush({
      projectId: 'test-project-failure',
      clientEmail: 'firebase@test-project-failure.iam.gserviceaccount.com',
      privateKey: TEST_PRIVATE_KEY,
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'token', expires_in: 3600 }))
      .mockResolvedValueOnce(
        jsonResponse({ error: { status: 'INVALID_ARGUMENT', message: 'Invalid registration token' } }, 400),
      );
    vi.stubGlobal('fetch', fetchMock);

    const result = await new FcmPushProvider().send('bad-token', 'Title', 'Body');

    expect(result.success).toBe(false);
    expect(result.provider).toBe('fcm-v1');
    expect(result.error).toContain('400');
    expect(result.error).toContain('Invalid registration token');
  });

  it('reports a failed OAuth exchange instead of throwing', async () => {
    configurePush({
      projectId: 'test-project-oauth-failure',
      clientEmail: 'firebase@test-project-oauth-failure.iam.gserviceaccount.com',
      privateKey: TEST_PRIVATE_KEY,
    });

    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse({ error: 'invalid_grant', error_description: 'Invalid JWT Signature.' }, 400),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await new FcmPushProvider().send('device-token', 'Title', 'Body');

    expect(result.success).toBe(false);
    expect(result.provider).toBe('fcm-v1');
    expect(result.error).toContain('Invalid JWT Signature');
  });
});
