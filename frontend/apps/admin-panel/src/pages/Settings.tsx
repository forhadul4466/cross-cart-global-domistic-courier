import React, { useEffect, useState } from 'react';
import { useForm, FormProvider, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { settingsApi } from '@crosscart/api-client';
import { PageHeader, Card, CardHeader, CardContent, Button, FormInput, Tabs, TabList, Tab, TabPanel, Spinner, EmptyState, Input, toast, RecipientAddressInput } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { Save, Plus, Trash2, Quote, Flag, Users } from 'lucide-react';

const generalSchema = z.object({
  appName: z.string().min(1, 'App name is required'),
  supportPhone: z.string().min(1, 'Support phone is required'),
  supportEmail: z.string().email('Invalid email'),
  address: z.string().min(1, 'Address is required'),
});

const deliverySchema = z.object({
  maxWeight: z.string().min(1),
  baseRadius: z.string().min(1),
  attemptLimit: z.string().min(1),
  returnWindow: z.string().min(1),
});

const notificationSchema = z.object({
  smsProvider: z.string().min(1),
  emailProvider: z.string().min(1),
  smsApiKey: z.string().min(1),
  emailApiKey: z.string().min(1),
});

type GeneralData = z.infer<typeof generalSchema>;
type DeliveryData = z.infer<typeof deliverySchema>;
type NotificationData = z.infer<typeof notificationSchema>;

// ---- Website content (rendered on the public marketing website) ----

type Testimonial = { name: string; role: string; quote: string; rating?: number };
type Milestone = { year: string; title: string; description: string };
type TeamMember = { name: string; role: string; bio: string };

const TESTIMONIALS_KEY = 'site_testimonials';
const MILESTONES_KEY = 'site_milestones';
const TEAM_KEY = 'site_team';

const emptyTestimonial: Testimonial = { name: '', role: '', quote: '', rating: 5 };
const emptyMilestone: Milestone = { year: '', title: '', description: '' };
const emptyTeamMember: TeamMember = { name: '', role: '', bio: '' };

function asString(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function normalizeList<T extends Record<string, any>>(raw: unknown, fields: (keyof T)[]): T[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item: any) => {
      const out: any = {};
      for (const f of fields) out[f] = asString(item?.[f]);
      return out as T;
    })
    .filter((item) => Object.values(item).some((v) => String(v).trim() !== ''));
}

/** Editor for a list of site-content rows saved as one settings key. */
function ContentListEditor<T extends Record<string, any>>({
  icon,
  title,
  description,
  settingsKey,
  rows,
  fields,
  emptyRow,
  onSave,
  saving,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  settingsKey: string;
  rows: T[];
  fields: { key: keyof T & string; label: string; type?: 'text' | 'number' | 'textarea' }[];
  emptyRow: T;
  onSave: (key: string, value: T[]) => void;
  saving: boolean;
}) {
  const [items, setItems] = useState<T[]>(rows);
  useEffect(() => setItems(rows), [rows]);

  const update = (index: number, field: keyof T, value: string) => {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  };

  const dirty = JSON.stringify(items) !== JSON.stringify(rows);

  return (
    <Card>
      <CardHeader>
        <div>
          <h3 className="text-lg font-semibold flex items-center gap-2">{icon}{title}</h3>
          <p className="text-sm text-muted-foreground mt-1">{description}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" icon={<Plus className="h-4 w-4" />} onClick={() => setItems((p) => [...p, { ...emptyRow }])}>Add</Button>
          <Button
            type="button"
            icon={<Save className="h-4 w-4" />}
            isLoading={saving}
            isDisabled={!dirty}
            onClick={() => onSave(settingsKey, items)}
          >
            Save
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {items.length === 0 && (
          <p className="text-sm text-muted-foreground">Nothing added yet. Use the Add button to create the first entry.</p>
        )}
        {items.map((item, i) => (
          <div key={i} className="rounded-xl border border-border bg-muted/30 p-4">
            <div className="flex items-start justify-between gap-3 mb-3">
              <span className="text-xs font-semibold text-muted-foreground uppercase">#{i + 1}</span>
              <Button
                type="button"
                variant="danger"
                size="sm"
                title={`Remove entry #${i + 1}`}
                aria-label={`Remove entry #${i + 1}`}
                icon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={() => setItems((p) => p.filter((_, idx) => idx !== i))}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {fields.map((f) =>
                f.type === 'textarea' ? (
                  <textarea
                    key={f.key}
                    aria-label={`${f.label} (entry #${i + 1})`}
                    rows={3}
                    value={String(item[f.key] ?? '')}
                    onChange={(e) => update(i, f.key, e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-ring"
                    placeholder={f.label}
                  />
                ) : (
                  <Input
                    key={f.key}
                    label={f.label}
                    type={f.type ?? 'text'}
                    value={String(item[f.key] ?? '')}
                    onChange={(e: any) => update(i, f.key, e.target.value)}
                  />
                ),
              )}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function WebsiteTab({ settings, onSave, saving }: {
  settings: Record<string, any>;
  onSave: (key: string, value: unknown) => void;
  saving: boolean;
}) {
  const testimonials = normalizeList<Testimonial>(settings?.[TESTIMONIALS_KEY], ['name', 'role', 'quote', 'rating']);
  const milestones = normalizeList<Milestone>(settings?.[MILESTONES_KEY], ['year', 'title', 'description']);
  const team = normalizeList<TeamMember>(settings?.[TEAM_KEY], ['name', 'role', 'bio']);

  return (
    <div className="space-y-6">
      <ContentListEditor<Testimonial>
        icon={<Quote className="h-5 w-5" />}
        title="Testimonials"
        description="Customer quotes shown on the public website. Leave empty to hide the section."
        settingsKey={TESTIMONIALS_KEY}
        rows={testimonials}
        fields={[
          { key: 'name', label: 'Name' },
          { key: 'role', label: 'Role / Company' },
          { key: 'quote', label: 'Quote', type: 'textarea' },
          { key: 'rating', label: 'Rating (1-5)', type: 'number' },
        ]}
        emptyRow={emptyTestimonial}
        onSave={onSave}
        saving={saving}
      />
      <ContentListEditor<Milestone>
        icon={<Flag className="h-5 w-5" />}
        title="Milestones"
        description="Company journey milestones shown on the About page."
        settingsKey={MILESTONES_KEY}
        rows={milestones}
        fields={[
          { key: 'year', label: 'Year' },
          { key: 'title', label: 'Title' },
          { key: 'description', label: 'Description', type: 'textarea' },
        ]}
        emptyRow={emptyMilestone}
        onSave={onSave}
        saving={saving}
      />
      <ContentListEditor<TeamMember>
        icon={<Users className="h-5 w-5" />}
        title="Leadership Team"
        description="Team members shown on the About page."
        settingsKey={TEAM_KEY}
        rows={team}
        fields={[
          { key: 'name', label: 'Name' },
          { key: 'role', label: 'Role' },
          { key: 'bio', label: 'Short Bio', type: 'textarea' },
        ]}
        emptyRow={emptyTeamMember}
        onSave={onSave}
        saving={saving}
      />
    </div>
  );
}

/** Border highlight applied to inputs whose value differs from the saved settings. */
const DIRTY_CLASS = 'ring-2 ring-warning/70';

export default function Settings() {
  const queryClient = useQueryClient();

  const { data: settings, isLoading, isError, refetch } = useQuery({
    queryKey: ['system-settings'],
    queryFn: () => settingsApi.getAll(),
    retry: 1,
  });

  const saveMutation = useMutation({
    mutationFn: (data: Record<string, any>) => settingsApi.updateMany(data),
    onSuccess: () => {
      toast({ title: 'Settings saved', type: "success" });
      queryClient.invalidateQueries({ queryKey: ['system-settings'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Failed to save settings';
      toast({ title: msg, type: "error" });
    },
  });

  const generalForm = useForm<GeneralData>({
    resolver: zodResolver(generalSchema),
    defaultValues: { appName: '', supportPhone: '', supportEmail: '', address: '' },
  });
  const [addressSelection, setAddressSelection] = useState<RecipientAddressSelection | null>(null);

  const deliveryForm = useForm<DeliveryData>({
    resolver: zodResolver(deliverySchema),
    defaultValues: { maxWeight: '', baseRadius: '', attemptLimit: '', returnWindow: '' },
  });

  const notificationForm = useForm<NotificationData>({
    resolver: zodResolver(notificationSchema),
    defaultValues: { smsProvider: '', emailProvider: '', smsApiKey: '', emailApiKey: '' },
  });

  useEffect(() => {
    if (settings) {
      generalForm.reset({
        appName: settings.appName || 'Cross Cart',
        supportPhone: settings.supportPhone || '+8801700000000',
        supportEmail: settings.supportEmail || 'support@crosscart.com',
        address: settings.address || 'Dhaka, Bangladesh',
      });
      deliveryForm.reset({
        maxWeight: settings.maxWeight || '30',
        baseRadius: settings.baseRadius || '50',
        attemptLimit: settings.attemptLimit || '3',
        returnWindow: settings.returnWindow || '7',
      });
      notificationForm.reset({
        smsProvider: settings.smsProvider || 'Twilio',
        emailProvider: settings.emailProvider || 'SendGrid',
        smsApiKey: settings.smsApiKey || '',
        emailApiKey: settings.emailApiKey || '',
      });
      setAddressSelection(settings.addressArea ?? null);
    }
  }, [settings]);

  const handleGeneralSave = async (data: GeneralData) => {
    await saveMutation.mutateAsync({ ...data, addressArea: addressSelection ?? null });
  };

  const handleDeliverySave = async (data: DeliveryData) => {
    await saveMutation.mutateAsync(data);
  };

  const handleNotificationSave = async (data: NotificationData) => {
    await saveMutation.mutateAsync(data);
  };

  if (isLoading) {
    return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  }

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="System Settings" subtitle="Configure system-wide settings and preferences" />
        <EmptyState
          title="Failed to load settings"
          description="System settings could not be loaded. Check the API connection and try again."
          action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>}
        />
      </div>
    );
  }

  // Reading formState here subscribes the component to dirty-field changes.
  const generalDirty = generalForm.formState.dirtyFields;
  const deliveryDirty = deliveryForm.formState.dirtyFields;
  const notificationDirty = notificationForm.formState.dirtyFields;

  return (
    <div className="space-y-6">
      <PageHeader title="System Settings" subtitle="Configure system-wide settings and preferences" />

      <Tabs defaultValue="general">
        <TabList>
          <Tab value="general">General</Tab>
          <Tab value="delivery">Delivery</Tab>
          <Tab value="notifications">Notifications</Tab>
          <Tab value="website">Website</Tab>
        </TabList>

        <TabPanel value="general">
          <FormProvider {...generalForm}>
            <form onSubmit={generalForm.handleSubmit(handleGeneralSave)}>
              <Card>
                <CardHeader><h3 className="text-lg font-semibold">General Settings</h3></CardHeader>
                <CardContent className="space-y-4 max-w-lg">
                  <FormInput name="appName" label="Application Name" required className={generalDirty.appName ? DIRTY_CLASS : undefined} />
                  <FormInput name="supportPhone" label="Support Phone" required className={generalDirty.supportPhone ? DIRTY_CLASS : undefined} />
                  <FormInput name="supportEmail" label="Support Email" required type="email" className={generalDirty.supportEmail ? DIRTY_CLASS : undefined} />
                  <Controller
                    control={generalForm.control}
                    name="address"
                    render={({ field, fieldState }) => (
                      <RecipientAddressInput
                        label="Address"
                        required
                        value={field.value || ''}
                        onValueChange={field.onChange}
                        selection={addressSelection}
                        onSelectionChange={setAddressSelection}
                        error={fieldState.error?.message}
                        helperText="Type the full address. We will detect the division, district, thana, area and postal code for you."
                      />
                    )}
                  />
                </CardContent>
                <div className="px-6 pb-6 flex justify-end">
                  <Button type="submit" icon={<Save className="h-4 w-4" />} isLoading={saveMutation.isPending}>Save Changes</Button>
                </div>
              </Card>
            </form>
          </FormProvider>
        </TabPanel>

        <TabPanel value="delivery">
          <FormProvider {...deliveryForm}>
            <form onSubmit={deliveryForm.handleSubmit(handleDeliverySave)}>
              <Card>
                <CardHeader><h3 className="text-lg font-semibold">Delivery Configuration</h3></CardHeader>
                <CardContent className="space-y-4 max-w-lg">
                  <FormInput name="maxWeight" label="Max Weight (kg)" required type="number" className={deliveryDirty.maxWeight ? DIRTY_CLASS : undefined} />
                  <FormInput name="baseRadius" label="Base Delivery Radius (km)" required type="number" className={deliveryDirty.baseRadius ? DIRTY_CLASS : undefined} />
                  <FormInput name="attemptLimit" label="Delivery Attempt Limit" required type="number" className={deliveryDirty.attemptLimit ? DIRTY_CLASS : undefined} />
                  <FormInput name="returnWindow" label="Return Window (days)" required type="number" className={deliveryDirty.returnWindow ? DIRTY_CLASS : undefined} />
                </CardContent>
                <div className="px-6 pb-6 flex justify-end">
                  <Button type="submit" icon={<Save className="h-4 w-4" />} isLoading={saveMutation.isPending}>Save Changes</Button>
                </div>
              </Card>
            </form>
          </FormProvider>
        </TabPanel>

        <TabPanel value="notifications">
          <FormProvider {...notificationForm}>
            <form onSubmit={notificationForm.handleSubmit(handleNotificationSave)}>
              <Card>
                <CardHeader><h3 className="text-lg font-semibold">Notification Settings</h3></CardHeader>
                <CardContent className="space-y-4 max-w-lg">
                  <FormInput name="smsProvider" label="SMS Provider" required className={notificationDirty.smsProvider ? DIRTY_CLASS : undefined} />
                  <FormInput name="smsApiKey" label="SMS API Key" required type="password" className={notificationDirty.smsApiKey ? DIRTY_CLASS : undefined} />
                  <FormInput name="emailProvider" label="Email Provider" required className={notificationDirty.emailProvider ? DIRTY_CLASS : undefined} />
                  <FormInput name="emailApiKey" label="Email API Key" required type="password" className={notificationDirty.emailApiKey ? DIRTY_CLASS : undefined} />
                </CardContent>
                <div className="px-6 pb-6 flex justify-end">
                  <Button type="submit" icon={<Save className="h-4 w-4" />} isLoading={saveMutation.isPending}>Save Changes</Button>
                </div>
              </Card>
            </form>
          </FormProvider>
        </TabPanel>

        <TabPanel value="website">
          <WebsiteTab
            settings={settings ?? {}}
            saving={saveMutation.isPending}
            onSave={(key, value) => saveMutation.mutate({ [key]: value })}
          />
        </TabPanel>
      </Tabs>
    </div>
  );
}
