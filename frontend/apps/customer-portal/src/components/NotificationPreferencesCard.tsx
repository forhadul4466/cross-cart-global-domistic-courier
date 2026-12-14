'use client';

import React, { useEffect, useState } from 'react';
import { Bell, Check, Globe, Mail, MessageCircle, Moon, Smartphone } from 'lucide-react';
import { Button, Card, CardContent, CardHeader, Input, toast } from '@crosscart/ui';
import { useNotificationPreferences, useUpdateNotificationPreferences } from '@crosscart/hooks';

const CHANNELS = [
  { id: 'sms', label: 'SMS', icon: Smartphone },
  { id: 'email', label: 'Email', icon: Mail },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { id: 'push', label: 'In-app / push', icon: Bell },
] as const;

export function NotificationPreferencesCard() {
  const { data, isLoading } = useNotificationPreferences();
  const update = useUpdateNotificationPreferences();
  const [form, setForm] = useState<any>({
    sms: true,
    email: true,
    whatsapp: false,
    push: true,
    language: 'en',
    quietHours: { enabled: false, start: '22:00', end: '07:00' },
  });

  useEffect(() => {
    if (data) setForm((current: any) => ({ ...current, ...data, quietHours: { ...current.quietHours, ...(data.quietHours || {}) } }));
  }, [data]);

  const save = async () => {
    try {
      await update.mutateAsync({
        sms: form.sms,
        email: form.email,
        whatsapp: form.whatsapp,
        push: form.push,
        language: form.language,
        quietHours: form.quietHours,
      });
      toast.success('Notification preferences saved');
    } catch (error: any) {
      toast.error('Could not save preferences', error?.response?.data?.message || 'Please try again');
    }
  };

  if (isLoading) return null;

  return (
    <Card>
      <CardHeader className="border-b border-border p-5">
        <div className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-primary" />
          <div>
            <h3 className="font-semibold">Delivery updates</h3>
            <p className="text-xs text-muted-foreground">Choose how we contact you about your parcels.</p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-5 p-5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {CHANNELS.map((channel) => {
            const Icon = channel.icon;
            const active = Boolean(form[channel.id]);
            return (
              <button
                key={channel.id}
                type="button"
                onClick={() => setForm((current: any) => ({ ...current, [channel.id]: !current[channel.id] }))}
                className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${active ? 'border-primary bg-primary/5' : 'border-border bg-background'}`}
              >
                <Icon className={`h-4 w-4 ${active ? 'text-primary' : 'text-muted-foreground'}`} />
                <span className="flex-1 text-sm font-medium">{channel.label}</span>
                <span className={`flex h-5 w-5 items-center justify-center rounded-full border ${active ? 'border-primary bg-primary text-primary-foreground' : 'border-input'}`}>
                  {active ? <Check className="h-3 w-3" /> : null}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          <Globe className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium">Language</span>
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant={form.language === 'en' ? 'primary' : 'outline'} onClick={() => setForm((current: any) => ({ ...current, language: 'en' }))}>English</Button>
            <Button size="sm" variant={form.language === 'bn' ? 'primary' : 'outline'} onClick={() => setForm((current: any) => ({ ...current, language: 'bn' }))}>বাংলা</Button>
          </div>
        </div>

        <div className="rounded-xl border border-border p-3">
          <div className="flex items-center gap-2">
            <Moon className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Quiet hours</span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(form.quietHours?.enabled)}
              onClick={() => setForm((current: any) => ({ ...current, quietHours: { ...current.quietHours, enabled: !current.quietHours?.enabled } }))}
              className={`ml-auto h-6 w-11 rounded-full p-0.5 transition-colors ${form.quietHours?.enabled ? 'bg-primary' : 'bg-muted'}`}
            >
              <span className={`block h-5 w-5 rounded-full bg-white transition-transform ${form.quietHours?.enabled ? 'translate-x-5' : ''}`} />
            </button>
          </div>
          {form.quietHours?.enabled ? (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Input type="time" label="From" value={form.quietHours?.start || ''} onChange={(e) => setForm((current: any) => ({ ...current, quietHours: { ...current.quietHours, start: e.target.value } }))} />
              <Input type="time" label="To" value={form.quietHours?.end || ''} onChange={(e) => setForm((current: any) => ({ ...current, quietHours: { ...current.quietHours, end: e.target.value } }))} />
            </div>
          ) : null}
        </div>

        <Button onClick={save} loading={update.isPending}>Save preferences</Button>
      </CardContent>
    </Card>
  );
}
