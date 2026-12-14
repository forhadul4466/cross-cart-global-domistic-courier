import React, { useEffect, useState } from 'react';
import { PageHeader, Card, CardHeader, CardContent, Button, toast, useTheme, useI18n } from '@crosscart/ui';
import { useRiderMe, useUpdateRiderSettings } from '@crosscart/hooks';
import { Bell, Volume2, Vibrate, MapPin, Globe, Moon } from 'lucide-react';
import { playNotificationSound, unlockNotificationAudio } from '../lib/notification-sound';

interface ToggleSetting {
  id: string;
  label: string;
  description: string;
  icon: React.ReactNode;
  enabled: boolean;
}

const DEFAULT_SETTINGS: Record<string, boolean> = {
  push: true,
  sound: true,
  vibrate: false,
  navigation: true,
  language: false,
  darkMode: false,
};

const SETTING_ITEMS: Omit<ToggleSetting, 'enabled'>[] = [
  { id: 'push', label: 'Push Notifications', description: 'Receive new delivery alerts', icon: <Bell className="h-5 w-5" /> },
  { id: 'sound', label: 'Sound Alerts', description: 'Play sound for new tasks', icon: <Volume2 className="h-5 w-5" /> },
  { id: 'vibrate', label: 'Vibration', description: 'Vibrate on new assignments', icon: <Vibrate className="h-5 w-5" /> },
  { id: 'navigation', label: 'Auto Navigation', description: 'Open maps automatically', icon: <MapPin className="h-5 w-5" /> },
  { id: 'language', label: 'Language', description: 'English', icon: <Globe className="h-5 w-5" /> },
  { id: 'darkMode', label: 'Dark Mode', description: 'Use dark theme', icon: <Moon className="h-5 w-5" /> },
];

export default function Settings() {
  const { data: me, isLoading } = useRiderMe();
  const updateMutation = useUpdateRiderSettings();
  const { resolvedTheme, setTheme } = useTheme();
  const { language, setLanguage } = useI18n();

  const [settings, setSettings] = useState<Record<string, boolean>>(DEFAULT_SETTINGS);

  useEffect(() => {
    if (me?.settings && typeof me.settings === 'object') {
      setSettings({ ...DEFAULT_SETTINGS, ...me.settings });
    }
  }, [me]);

  const toggleSetting = (id: string) => {
    if (id === 'darkMode') {
      setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
      return;
    }
    if (id === 'language') {
      setLanguage(language === 'en' ? 'bn' : 'en');
      return;
    }
    if (id === 'sound') {
      const next = { ...settings, sound: !settings.sound };
      setSettings(next);
      // Persist immediately so the notification bridge starts (or stops)
      // using the new preference without waiting for the Save button.
      void updateMutation.mutateAsync(next).catch(() => toast.error('Failed to save the sound setting'));
      if (next.sound) {
        // Preview the chime and unlock browser audio on the same gesture.
        unlockNotificationAudio();
        playNotificationSound();
      }
      return;
    }
    setSettings((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSave = async () => {
    try {
      await updateMutation.mutateAsync(settings);
      toast.success('Settings saved successfully');
    } catch {
      toast.error('Failed to save settings');
    }
  };

  const items: ToggleSetting[] = SETTING_ITEMS.map((item) => ({
    ...item,
    description:
      item.id === 'language'
        ? language === 'en' ? 'English' : 'বাংলা'
        : item.id === 'darkMode'
          ? resolvedTheme === 'dark' ? 'Dark theme on' : 'Light theme on'
          : item.description,
    enabled:
      item.id === 'darkMode'
        ? resolvedTheme === 'dark'
        : item.id === 'language'
          ? language === 'bn'
          : !!settings[item.id],
  }));

  return (
    <div className="space-y-4">
      <PageHeader title="Settings" subtitle="Notification and app preferences" />

      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold text-foreground">Preferences</h3>
        </CardHeader>
        <CardContent className="space-y-1">
          {items.map((setting) => (
            <div
              key={setting.id}
              className="flex items-center justify-between py-3 cursor-pointer"
              onClick={() => toggleSetting(setting.id)}
            >
              <div className="flex items-center gap-3">
                <div className="text-muted-foreground">{setting.icon}</div>
                <div>
                  <p className="text-sm font-medium text-foreground">{setting.label}</p>
                  <p className="text-xs text-muted-foreground">{setting.description}</p>
                </div>
              </div>
              <div
                className={`relative w-11 h-6 rounded-full transition-colors ${
                  setting.enabled ? 'bg-primary' : 'bg-muted'
                }`}
              >
                <div
                  className={`absolute top-0.5 left-0.5 w-5 h-5 bg-card rounded-full shadow transition-transform ${
                    setting.enabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Button
        onClick={handleSave}
        className="w-full"
        loading={updateMutation.isPending}
        disabled={isLoading}
      >
        Save Settings
      </Button>

      <Button
        variant="outline"
        className="w-full"
        icon={<Volume2 className="h-4 w-4" />}
        onClick={() => {
          unlockNotificationAudio();
          playNotificationSound();
        }}
      >
        Test notification sound
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Sound plays when a new notification arrives while the rider panel is open.
      </p>
    </div>
  );
}
