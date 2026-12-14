import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { knowledgeApi } from '@crosscart/api-client';
import { PageHeader, Card, CardHeader, CardContent, Button, Badge, Modal, Input, Textarea, EmptyState, Spinner, Pagination, ConfirmDialog, toast } from '@crosscart/ui';
import { Plus, Edit, Trash2, BookOpen, Eye } from 'lucide-react';
import { format } from 'date-fns';

const emptyForm = { title: '', category: '', content: '', tags: '', published: true };

export default function KnowledgeBase() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<any>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>(emptyForm);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [viewing, setViewing] = useState<any>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['knowledge-articles', page, search],
    queryFn: () => knowledgeApi.listArticles({ page, limit: 20, search: search || undefined }),
  });
  const articles = data?.data ?? [];
  const total = data?.meta?.total ?? 0;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['knowledge-articles'] });

  const createMutation = useMutation({
    mutationFn: (payload: any) => knowledgeApi.createArticle(payload),
    onSuccess: () => { toast({ title: 'Article created', type: 'success' }); setShowForm(false); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to create article', type: 'error' }),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; data: any }) => knowledgeApi.updateArticle(payload.id, payload.data),
    onSuccess: () => { toast({ title: 'Article updated', type: 'success' }); setShowForm(false); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to update article', type: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => knowledgeApi.deleteArticle(id),
    onSuccess: () => { toast({ title: 'Article deleted', type: 'success' }); setDeleteId(null); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to delete article', type: 'error' }),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setShowForm(true);
  };

  const openEdit = (article: any) => {
    setEditing(article);
    setForm({
      title: article.title || '',
      category: article.category || '',
      content: article.content || '',
      tags: (article.tags || []).join(', '),
      published: article.published ?? true,
    });
    setShowForm(true);
  };

  const set = (key: string) => (e: React.ChangeEvent<any>) => setForm({ ...form, [key]: e.target.value });

  const handleSave = () => {
    if (!form.title.trim() || !form.category.trim() || !form.content.trim()) {
      toast({ title: 'Title, category and content are required', type: 'error' });
      return;
    }
    const payload = {
      title: form.title.trim(),
      category: form.category.trim(),
      content: form.content.trim(),
      tags: form.tags.split(',').map((t: string) => t.trim()).filter(Boolean),
      published: form.published,
    };
    if (editing?.id) updateMutation.mutate({ id: editing.id, data: payload });
    else createMutation.mutate(payload);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Knowledge Base"
        subtitle="Manage support articles and documentation"
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
            New Article
          </Button>
        }
      />

      <Card padding={false}>
        <CardHeader className="flex items-center justify-between">
          <div className="w-full sm:w-80">
            <Input
              aria-label="Search articles"
              placeholder="Search articles..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex justify-center py-16"><Spinner size="lg" /></div>
          ) : isError ? (
            <EmptyState title="Failed to load articles" description="The articles could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />
          ) : articles.length === 0 ? (
            <EmptyState title="No articles" description="Create a knowledge base article to get started."
              action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openCreate}>New Article</Button>} />
          ) : (
            <ul className="divide-y divide-border">
              {articles.map((article: any) => (
                <li key={article.id} className="px-4 py-3 hover:bg-accent transition-colors">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1 cursor-pointer" onClick={() => setViewing(article)}>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-medium text-foreground truncate">{article.title}</h3>
                        <Badge variant="blue">{article.category}</Badge>
                        <Badge variant={article.published ? 'green' : 'gray'}>{article.published ? 'Published' : 'Draft'}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        <span className="flex items-center gap-1"><Eye className="h-3 w-3" />{article.views ?? 0} views</span>
                        {article.createdAt && <span> · {format(new Date(article.createdAt), 'MMM d, yyyy')}</span>}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <Button variant="ghost" size="xs" icon={<Edit className="h-4 w-4" />} title="Edit" onClick={() => openEdit(article)} />
                      <Button variant="ghost" size="xs" icon={<Trash2 className="h-4 w-4 text-destructive" />} title="Delete" onClick={() => setDeleteId(article.id)} />
                      <Button
                        variant={article.published ? 'outline' : 'primary'}
                        size="xs"
                        onClick={() => updateMutation.mutate({ id: article.id, data: { title: article.title, category: article.category, content: article.content, tags: article.tags, published: !article.published } })}
                      >
                        {article.published ? 'Unpublish' : 'Publish'}
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {total > 20 && (
        <div className="flex justify-center">
          <Pagination page={page} totalPages={Math.ceil(total / 20)} onPageChange={setPage} />
        </div>
      )}

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.title || 'Article'} size="lg">
        {viewing && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="blue">{viewing.category}</Badge>
              {(viewing.tags || []).map((t: string) => <Badge key={t} variant="purple">{t}</Badge>)}
              <span className="text-xs text-muted-foreground/70 flex items-center gap-1"><Eye className="h-3 w-3" />{viewing.views ?? 0}</span>
            </div>
            <div className="prose prose-sm max-w-none whitespace-pre-wrap text-sm text-foreground/90">{viewing.content}</div>
          </div>
        )}
      </Modal>

      <Modal open={showForm} onClose={() => setShowForm(false)} title={editing ? 'Edit Article' : 'New Article'} size="lg">
        <div className="space-y-4">
          <Input label="Title *" value={form.title} onChange={set('title')} placeholder="Article title" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Category *" value={form.category} onChange={set('category')} placeholder="e.g. FAQ, Shipping, Returns" />
            <Input label="Tags (comma separated)" value={form.tags} onChange={set('tags')} placeholder="e.g. cod, returns" />
          </div>
          <Textarea label="Content *" value={form.content} onChange={set('content')} placeholder="Article content" rows={10} />
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm font-medium text-foreground">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(e) => setForm({ ...form, published: e.target.checked })}
                className="rounded border-input accent-primary"
              />
              Publish immediately
            </label>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button variant="primary" icon={<BookOpen className="h-4 w-4" />} onClick={handleSave} isLoading={createMutation.isPending || updateMutation.isPending}>
              {editing ? 'Save Changes' : 'Create Article'}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={() => deleteId && deleteMutation.mutate(deleteId)}
        title="Delete Article"
        message="Are you sure you want to delete this article? This action cannot be undone."
        variant="danger"
        confirmLabel="Delete"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
