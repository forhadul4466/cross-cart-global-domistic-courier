import React, { useState } from 'react';
import { useNotifications, useMarkNotificationRead, useMarkAllNotificationsRead } from '@crosscart/hooks';
import { useQuery, useMutation } from '@tanstack/react-query';
import { notificationsApi } from '@crosscart/api-client';
import { Button, PageHeader, Card, CardHeader, CardContent, Badge, Tabs, TabList, Tab, TabPanel, EmptyState, Modal, Input, ConfirmDialog, toast, Spinner } from '@crosscart/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, Mail, MailOpen, Plus, Pencil, Trash2 } from 'lucide-react';
import { format } from 'date-fns';

const emptyForm = { code: '', name: '', type: '', subject: '', template: '', variables: '', isActive: true };

function TemplatesTab() {
  const qc = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [deleting, setDeleting] = useState<any | null>(null);
  const [form, setForm] = useState(emptyForm);

  const { data: templatesPayload, isLoading } = useQuery({
    queryKey: ['notifications', 'templates', 'all'],
    queryFn: () => notificationsApi.listTemplates(),
  });
  // `/notifications/templates/all` returns a bare array (older builds wrapped it
  // in `{ templates: [...] }`), so accept both shapes.
  const list: any[] = Array.isArray(templatesPayload)
    ? (templatesPayload as any[])
    : ((templatesPayload as any)?.templates ?? []);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['notifications', 'templates'] });
    qc.invalidateQueries({ queryKey: ['notifications', 'templates', 'all'] });
  };

  const openCreate = () => { setEditing(null); setForm(emptyForm); setShowModal(true); };
  const openEdit = (t: any) => {
    setEditing(t);
    setForm({
      code: t.code || '', name: t.name || '', type: t.type || '', subject: t.subject || '',
      template: t.template || '', variables: (t.variables || []).join(', '), isActive: t.isActive ?? true,
    });
    setShowModal(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = { ...form, variables: form.variables.split(',').map((v) => v.trim()).filter(Boolean) };
      return editing ? notificationsApi.updateTemplate(editing.id, payload) : notificationsApi.createTemplate(payload);
    },
    onSuccess: () => {
      toast({ title: editing ? 'Template updated' : 'Template created', type: 'success' });
      setShowModal(false); invalidate();
    },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to save template', type: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: () => notificationsApi.deleteTemplate(deleting.id),
    onSuccess: () => { toast({ title: 'Template deleted', type: 'success' }); setDeleting(null); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to delete template', type: 'error' }),
  });

  const toggleMutation = useMutation({
    mutationFn: (t: any) => notificationsApi.updateTemplate(t.id, { isActive: !t.isActive }),
    onSuccess: () => { toast({ title: 'Template status updated', type: 'success' }); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to update template', type: 'error' }),
  });

  const canSubmit = form.code.trim().length >= 1 && form.name.trim().length >= 1 && form.type.trim().length >= 1 && form.template.trim().length >= 1;

  return (
    <Card>
      <CardHeader>
        <h3 className="text-lg font-semibold">Notification Templates</h3>
        <Button variant="primary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
          Add Template
        </Button>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center py-8"><Spinner size="lg" /></div>
        ) : list.length === 0 ? (
          <EmptyState title="No templates" description="Create a notification template to get started." />
        ) : (
          <div className="space-y-3">
            {list.map((t: any) => (
              <div key={t.id} className="p-4 border border-border rounded-lg">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-medium text-foreground">{t.name}</h4>
                      <Badge variant={t.isActive ? 'green' : 'gray'}>{t.isActive ? 'Active' : 'Inactive'}</Badge>
                      <Badge variant="blue">{t.type}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">Code: {t.code}</p>
                    {t.subject && <p className="text-sm text-foreground mt-2"><span className="font-medium">Subject:</span> {t.subject}</p>}
                    <p className="text-xs text-muted-foreground mt-1 font-mono whitespace-pre-wrap bg-muted p-2 rounded">{t.template}</p>
                    {(t.variables || []).length > 0 && (
                      <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                        <span className="text-xs text-muted-foreground/70">Variables:</span>
                        {(t.variables || []).map((v: string) => <Badge key={v} variant="amber">{v}</Badge>)}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <Button variant="ghost" size="xs" icon={<Pencil className="h-4 w-4" />} title="Edit" onClick={() => openEdit(t)} />
                    <Button
                      variant={t.isActive ? 'ghost' : 'outline'}
                      size="xs"
                      isLoading={toggleMutation.isPending}
                      onClick={() => toggleMutation.mutate(t)}
                    >
                      {t.isActive ? 'Disable' : 'Enable'}
                    </Button>
                    <Button variant="ghost" size="xs" icon={<Trash2 className="h-4 w-4 text-destructive" />} title="Delete" onClick={() => setDeleting(t)} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Modal open={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Template' : 'Add Template'} size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Code *" value={form.code} onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))} placeholder="e.g. PARCEL_DELIVERED" />
            <Input label="Name *" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Parcel Delivered" />
            <Input label="Type *" value={form.type} onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))} placeholder="e.g. EMAIL / PUSH / SMS" />
            <Input label="Subject" value={form.subject} onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))} placeholder="Optional subject line" />
          </div>
          <Input label="Template Body *" value={form.template} onChange={(e) => setForm((p) => ({ ...p, template: e.target.value }))} placeholder="Your parcel {{trackingNumber}} has been delivered" />
          <Input label="Variables (comma separated)" value={form.variables} onChange={(e) => setForm((p) => ({ ...p, variables: e.target.value }))} placeholder="trackingNumber, recipientName" />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} isLoading={saveMutation.isPending} isDisabled={!canSubmit} onClick={() => saveMutation.mutate()}>
              {editing ? 'Update Template' : 'Create Template'}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleteMutation.mutate()}
        title="Delete Template"
        message={`Are you sure you want to delete template "${deleting?.name}"? This cannot be undone.`}
        variant="danger"
        confirmLabel="Delete"
        isLoading={deleteMutation.isPending}
      />
    </Card>
  );
}

export default function Notifications() {
  const qc = useQueryClient();
  const { data: queryResult, isLoading, isError, refetch } = useNotifications({ limit: 50 });
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const notifications: any[] = (queryResult as any)?.data ?? queryResult ?? [];
  const isUnread = (n: any) => !(n.isRead ?? n.read);
  const unread = notifications.filter(isUnread);

  const handleMarkAllRead = async () => {
    try { await markAllRead.mutateAsync(); toast({ title: 'All marked as read', type: "success" }); qc.invalidateQueries({ queryKey: ['notifications'] }); }
    catch { toast({ title: 'Failed', type: "error" }); }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Notifications" subtitle="View system notifications"
        actions={unread.length > 0 ? <Button variant="primary" icon={<CheckCheck className="h-4 w-4" />} onClick={handleMarkAllRead} isLoading={markAllRead.isPending}>Mark All Read</Button> : undefined}
      />

      <Tabs defaultValue="all">
        <TabList>
          <Tab value="all">All</Tab>
          <Tab value="unread">Unread</Tab>
          <Tab value="templates">Templates</Tab>
        </TabList>

        <TabPanel value="all">
          <Card>
            <CardContent>
              {isLoading ? <div className="flex justify-center py-8"><Spinner size="lg" /></div>
                : isError ? <EmptyState title="Failed to load notifications" description="Notifications could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />
                : notifications.length === 0 ? <EmptyState title="No notifications" description="No notifications yet." /> : (
                <div className="space-y-2">
                  {notifications.map((n: any) => (
                    <div key={n.id} className={`flex items-start gap-3 p-3 rounded-lg cursor-pointer hover:bg-accent ${isUnread(n) ? 'bg-muted' : ''}`} onClick={() => { if (isUnread(n)) markRead.mutateAsync(n.id).catch(() => {}); }}>
                      <div className="mt-1">{isUnread(n) ? <Mail className="h-5 w-5 text-primary" /> : <MailOpen className="h-5 w-5 text-muted-foreground/70" />}</div>
                      <div className="flex-1">
                        <p className="text-sm font-medium text-foreground">{n.title || n.subject || 'Notification'}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{n.message || n.body || ''}</p>
                        <p className="text-xs text-muted-foreground/70 mt-1">{n.createdAt ? format(new Date(n.createdAt), 'MMM d, yyyy HH:mm') : ''}</p>
                      </div>
                      {isUnread(n) && <div className="w-2 h-2 rounded-full bg-primary mt-2" />}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabPanel>

        <TabPanel value="unread">
          <Card>
            <CardContent>
              {isLoading ? <div className="flex justify-center py-8"><Spinner size="lg" /></div>
                : isError ? <EmptyState title="Failed to load notifications" description="Notifications could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />
                : unread.length === 0
                ? <EmptyState title="All caught up!" description="No unread notifications." />
                : (
                  <div className="space-y-2">
                    {unread.map((n: any) => (
                      <div key={n.id} className="flex items-start gap-3 p-3 rounded-lg bg-muted cursor-pointer hover:bg-accent" onClick={() => markRead.mutateAsync(n.id).catch(() => {})}>
                        <Mail className="h-5 w-5 text-primary mt-1" />
                        <div className="flex-1">
                          <p className="text-sm font-medium text-foreground">{n.title || n.subject || 'Notification'}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{n.message || n.body || ''}</p>
                          <p className="text-xs text-muted-foreground/70 mt-1">{n.createdAt ? format(new Date(n.createdAt), 'MMM d, yyyy HH:mm') : ''}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
            </CardContent>
          </Card>
        </TabPanel>

        <TabPanel value="templates">
          <TemplatesTab />
        </TabPanel>
      </Tabs>
    </div>
  );
}
