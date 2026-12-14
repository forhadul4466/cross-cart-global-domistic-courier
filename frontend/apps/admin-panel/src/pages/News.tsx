import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { siteApi } from '@crosscart/api-client';
import { Button, PageHeader, Card, CardHeader, CardContent, Badge, Tabs, TabList, Tab, TabPanel, EmptyState, Modal, Input, Textarea, ConfirmDialog, toast, Spinner } from '@crosscart/ui';
import { Plus, Pencil, Trash2, Eye, EyeOff, Mail } from 'lucide-react';
import { format } from 'date-fns';

const emptyForm = { title: '', body: '', link: '', published: true, sortOrder: '0' };

function NewsTab() {
  const qc = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [deleting, setDeleting] = useState<any | null>(null);
  const [form, setForm] = useState(emptyForm);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['site', 'news', 'all'],
    queryFn: () => siteApi.listNews(),
  });
  const list: any[] = data?.news ?? [];

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['site', 'news'] });
    qc.invalidateQueries({ queryKey: ['site', 'news', 'all'] });
  };

  const openCreate = () => { setEditing(null); setForm(emptyForm); setShowModal(true); };
  const openEdit = (n: any) => {
    setEditing(n);
    setForm({
      title: n.title || '',
      body: n.body || '',
      link: n.link || '',
      published: n.published ?? true,
      sortOrder: String(n.sortOrder ?? 0),
    });
    setShowModal(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = { ...form, sortOrder: Number(form.sortOrder) || 0, link: form.link.trim() || undefined };
      return editing ? siteApi.updateNews(editing.id, payload) : siteApi.createNews(payload);
    },
    onSuccess: () => {
      toast({ title: editing ? 'News updated' : 'News created', type: 'success' });
      setShowModal(false); invalidate();
    },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to save news', type: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: () => siteApi.deleteNews(deleting.id),
    onSuccess: () => { toast({ title: 'News deleted', type: 'success' }); setDeleting(null); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to delete news', type: 'error' }),
  });

  const toggleMutation = useMutation({
    mutationFn: (n: any) => siteApi.updateNews(n.id, { published: !n.published }),
    onSuccess: () => { toast({ title: 'News status updated', type: 'success' }); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to update news', type: 'error' }),
  });

  const canSubmit = form.title.trim().length >= 1 && form.body.trim().length >= 1;

  return (
    <Card>
      <CardHeader>
        <h3 className="text-lg font-semibold">News & Announcements</h3>
        <Button variant="primary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
          Add News
        </Button>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center py-8"><Spinner size="lg" /></div>
        ) : isError ? (
          <EmptyState title="Failed to load news items" description="The news items could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />
        ) : list.length === 0 ? (
          <EmptyState title="No news items" description="Create an announcement to show on the public website." />
        ) : (
          <div className="space-y-3">
            {list.map((n: any) => (
              <div key={n.id} className="p-4 border border-border rounded-lg">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-medium text-foreground">{n.title}</h4>
                      <Badge variant={n.published ? 'green' : 'gray'}>{n.published ? 'Published' : 'Draft'}</Badge>
                      <Badge variant="blue">Order {n.sortOrder ?? 0}</Badge>
                    </div>
                    <p className="text-sm text-foreground mt-2 whitespace-pre-wrap">{n.body}</p>
                    {n.link && <p className="text-xs text-primary mt-1">Link: {n.link}</p>}
                    <p className="text-xs text-muted-foreground/70 mt-2">{n.createdAt ? format(new Date(n.createdAt), 'MMM d, yyyy HH:mm') : ''}</p>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <Button
                      variant={n.published ? 'outline' : 'ghost'}
                      size="xs"
                      icon={n.published ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      isLoading={toggleMutation.isPending}
                      title={n.published ? 'Unpublish' : 'Publish'}
                      onClick={() => toggleMutation.mutate(n)}
                    >
                      {n.published ? 'Unpublish' : 'Publish'}
                    </Button>
                    <Button variant="ghost" size="xs" icon={<Pencil className="h-4 w-4" />} title="Edit" onClick={() => openEdit(n)} />
                    <Button variant="ghost" size="xs" icon={<Trash2 className="h-4 w-4" />} title="Delete" onClick={() => setDeleting(n)} className="text-destructive hover:text-destructive" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Modal open={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit News' : 'Add News'} size="lg">
        <div className="space-y-4">
          <Input label="Title *" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} placeholder="e.g. New Dhaka Express Zone" />
          <Textarea label="Body *" value={form.body} onChange={(e) => setForm((p) => ({ ...p, body: e.target.value }))} placeholder="Announcement text shown on the public site" rows={6} />
          <Input label="Link" value={form.link} onChange={(e) => setForm((p) => ({ ...p, link: e.target.value }))} placeholder="Optional external link" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Sort Order" type="number" value={form.sortOrder} onChange={(e) => setForm((p) => ({ ...p, sortOrder: e.target.value }))} placeholder="0" />
            <label className="flex items-center gap-2 pt-6 text-sm font-medium text-foreground">
              <input type="checkbox" className="h-4 w-4 rounded border-input accent-primary" checked={form.published} onChange={(e) => setForm((p) => ({ ...p, published: e.target.checked }))} />
              Publish immediately
            </label>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} isLoading={saveMutation.isPending} isDisabled={!canSubmit} onClick={() => saveMutation.mutate()}>
              {editing ? 'Update News' : 'Create News'}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleteMutation.mutate()}
        title="Delete News"
        message={`Are you sure you want to delete "${deleting?.title}"? This cannot be undone.`}
        variant="danger"
        confirmLabel="Delete"
        isLoading={deleteMutation.isPending}
      />
    </Card>
  );
}

function SubscribersTab() {
  const { data, isLoading } = useQuery({
    queryKey: ['site', 'subscribers'],
    queryFn: () => siteApi.listSubscribers(),
  });
  const list: any[] = data?.subscribers ?? [];

  return (
    <Card>
      <CardHeader>
        <h3 className="text-lg font-semibold">Newsletter Subscribers</h3>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center py-8"><Spinner size="lg" /></div>
        ) : list.length === 0 ? (
          <EmptyState title="No subscribers" description="Website visitors who sign up for the newsletter will appear here." />
        ) : (
          <div className="space-y-2">
            {list.map((s: any) => (
              <div key={s.id} className="flex items-center justify-between p-3 rounded-lg border border-border">
                <div className="flex items-center gap-3 min-w-0">
                  <Mail className="h-4 w-4 text-muted-foreground/70 flex-shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{s.email}</p>
                    {s.name && <p className="text-xs text-muted-foreground">{s.name}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {s.source && <Badge variant="blue">{s.source}</Badge>}
                  <Badge variant={s.status === 'SUBSCRIBED' ? 'green' : 'amber'}>{s.status}</Badge>
                  <span className="text-xs text-muted-foreground/70">{s.createdAt ? format(new Date(s.createdAt), 'MMM d, yyyy') : ''}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function News() {
  return (
    <div className="space-y-6">
      <PageHeader title="Site Content" subtitle="Manage public website news and newsletter subscribers" />
      <Tabs defaultValue="news">
        <TabList>
          <Tab value="news">News</Tab>
          <Tab value="subscribers">Subscribers</Tab>
        </TabList>
        <TabPanel value="news">
          <NewsTab />
        </TabPanel>
        <TabPanel value="subscribers">
          <SubscribersTab />
        </TabPanel>
      </Tabs>
    </div>
  );
}
