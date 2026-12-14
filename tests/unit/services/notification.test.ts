/**
 * Unit Tests for Notification Providers (sandbox fallbacks)
 */

import {
  SandboxEmailProvider,
  SandboxPushProvider,
  SandboxSmsProvider,
  SandboxWhatsAppProvider,
} from '../../../src/modules/notification/providers/notification-providers';
import { SandboxMessage } from '../../../src/core/infrastructure/sandbox/sandbox-message.model';

describe('Notification Providers', () => {
  let create: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    create = vi.spyOn(SandboxMessage, 'create').mockResolvedValue({ _id: 'msg-1' } as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('SandboxSmsProvider', () => {
    it('captures the SMS as one sandbox document and returns a sandbox provider id', async () => {
      const provider = new SandboxSmsProvider();
      const result = await provider.send('+8801710000001', 'Test message');
      expect(result).toMatchObject({ success: true, provider: 'sandbox-sms', messageId: 'sandbox-msg-1' });
      expect(create).toHaveBeenCalledTimes(1);
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ channel: 'sms', to: '+8801710000001', body: 'Test message' }),
      );
    });
  });

  describe('SandboxEmailProvider', () => {
    it('captures the email as one sandbox document', async () => {
      const provider = new SandboxEmailProvider();
      const result = await provider.send('test@crosscart.com.bd', 'Test Subject', '<p>Test body</p>');
      expect(result).toMatchObject({ success: true, provider: 'sandbox-email', messageId: 'sandbox-msg-1' });
      expect(create).toHaveBeenCalledTimes(1);
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'email',
          to: 'test@crosscart.com.bd',
          subject: 'Test Subject',
          body: '<p>Test body</p>',
        }),
      );
    });
  });

  describe('SandboxWhatsAppProvider', () => {
    it('captures the WhatsApp template message as one sandbox document', async () => {
      const provider = new SandboxWhatsAppProvider();
      const result = await provider.send('+8801710000001', 'template_id', { name: 'Test' });
      expect(result).toMatchObject({ success: true, provider: 'sandbox-whatsapp', messageId: 'sandbox-msg-1' });
      expect(create).toHaveBeenCalledTimes(1);
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ channel: 'whatsapp', body: 'name: Test', meta: { template: 'template_id' } }),
      );
    });
  });

  describe('SandboxPushProvider', () => {
    it('captures the push as one sandbox document', async () => {
      const provider = new SandboxPushProvider();
      const result = await provider.send('user_123', 'Test Title', 'Test Body', { awb: 'CC123' });
      expect(result).toMatchObject({ success: true, provider: 'sandbox-push', messageId: 'sandbox-msg-1' });
      expect(create).toHaveBeenCalledTimes(1);
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ channel: 'push', subject: 'Test Title', body: 'Test Body', meta: { awb: 'CC123' } }),
      );
    });

    it('masks long device tokens in the outbox', async () => {
      const token = `fcm-${'x'.repeat(120)}-tail`;
      await new SandboxPushProvider().send(token, 'T', 'B');
      const row = create.mock.calls[0][0] as { to: string };
      expect(row.to).toBe(`${token.slice(0, 6)}...${token.slice(-4)}`);
      expect(row.to).not.toContain(token);
    });
  });
});
