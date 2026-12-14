import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useKnowledgeArticles, useKnowledgeArticle, useCreateKnowledgeArticle, useUpdateKnowledgeArticle, useDeleteKnowledgeArticle } from '@crosscart/hooks';
import { PageHeader, Card, CardContent, Button, Input, Select, Badge, Tabs, TabList, Tab, TabPanel, Breadcrumbs, Spinner, ConfirmDialog } from '@crosscart/ui';
import { toast } from '@crosscart/ui';
import { Save, Eye, Edit3, Trash2, Plus } from 'lucide-react';

const categories = [
  { value: 'DISPUTES', label: 'Disputes' },
  { value: 'FINANCE', label: 'Finance' },
  { value: 'PROCESS', label: 'Process' },
  { value: 'PAYMENTS', label: 'Payments' },
  { value: 'SECURITY', label: 'Security' },
  { value: 'OPERATIONS', label: 'Operations' },
];

export default function Articles() {
  const navigate = useNavigate();
  const { id: editId } = useParams();
  const { data, isLoading } = useKnowledgeArticles({ limit: 50 });
  const { data: editArticle } = useKnowledgeArticle(editId || '');
  const createArticle = useCreateKnowledgeArticle();
  const updateArticle = useUpdateKnowledgeArticle();
  const deleteArticle = useDeleteKnowledgeArticle();
  const loadedRef = useRef<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('DISPUTES');
  const [content, setContent] = useState('');
  const [published, setPublished] = useState(true);
  const [tab, setTab] = useState('editor');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (editId && editArticle && loadedRef.current !== editId) {
      startEdit(editArticle);
      loadedRef.current = editId;
    }
  }, [editId, editArticle]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setCategory('DISPUTES');
    setContent('');
    setPublished(true);
    setTab('editor');
  };

  const startEdit = (article: any) => {
    setEditingId(article.id);
    setTitle(article.title);
    setCategory(article.category);
    setContent(article.content);
    setPublished(article.published);
    setTab('editor');
  };

  const handleSave = async () => {
    if (!title.trim() || !content.trim()) {
      toast.error('Title and content are required');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await updateArticle.mutateAsync({ id: editingId, title, category, content, published });
        toast.success('Article updated');
      } else {
        await createArticle.mutateAsync({ title, category, content, published });
        toast.success('Article created');
      }
      resetForm();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save article');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingId) return;
    try {
      await deleteArticle.mutateAsync(deletingId);
      toast.success('Article deleted');
      if (editingId === deletingId) resetForm();
      setDeletingId(null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to delete article');
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <Breadcrumbs
        items={[
          { label: 'Knowledge Base', to: '/knowledge' },
          { label: 'Articles', to: '/knowledge/articles' },
        ]}
      />

      <PageHeader
        title="Article Editor"
        subtitle="Create and manage knowledge base articles"
        actions={
          <div className="flex gap-2">
            {editingId && (
              <Button variant="ghost" onClick={resetForm} icon={<Plus className="h-4 w-4" />}>
                New
              </Button>
            )}
            <Button variant="primary" icon={<Save className="h-4 w-4" />} loading={saving} onClick={handleSave}>
              Save Article
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <CardContent className="p-0">
            <div className="p-4 border-b border-border">
              <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Articles</h3>
            </div>
            <div className="max-h-[600px] overflow-y-auto divide-y divide-border">
              {isLoading ? (
                <div className="flex items-center justify-center py-10">
                  <Spinner size="lg" />
                </div>
              ) : data?.data?.length ? (
                data.data.map((article: any) => (
                  <div key={article.id} className="p-3 hover:bg-accent/50 flex items-start justify-between gap-2">
                    <button className="text-left flex-1 min-w-0" onClick={() => startEdit(article)}>
                      <p className="text-sm font-medium text-foreground truncate">{article.title}</p>
                      <p className="text-xs text-muted-foreground">{article.category} • {article.views} views</p>
                    </button>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <Button variant="ghost" size="sm" icon={<Edit3 className="h-3.5 w-3.5" />} onClick={() => startEdit(article)} />
                      <Button variant="danger" size="sm" icon={<Trash2 className="h-3.5 w-3.5 text-red-500" />} onClick={() => setDeletingId(article.id)} />
                      <Button variant="ghost" size="sm" icon={<Eye className="h-3.5 w-3.5" />} onClick={() => navigate(`/knowledge/articles/${article.id}`)} />
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-muted-foreground text-center py-10 text-sm">No articles yet</p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                label="Article Title *"
                placeholder="Enter article title..."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <Select
                label="Category"
                options={categories}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </div>

            <Tabs value={tab} onValueChange={setTab}>
              <TabList>
                <Tab value="editor"><Edit3 className="h-4 w-4 mr-1" /> Editor</Tab>
                <Tab value="preview"><Eye className="h-4 w-4 mr-1" /> Preview</Tab>
              </TabList>

              <TabPanel value="editor">
                <textarea
                  className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring focus:border-primary min-h-[400px] font-mono"
                  placeholder="Write article content..."
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                />
              </TabPanel>

              <TabPanel value="preview">
                <div className="min-h-[400px] p-4 bg-muted/50 rounded-lg border border-border">
                  {content ? (
                    <div className="prose prose-sm max-w-none">
                      <h1 className="text-xl font-bold text-foreground">{title || 'Untitled Article'}</h1>
                      <p className="text-foreground whitespace-pre-wrap">{content}</p>
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-center py-12">No content to preview</p>
                  )}
                </div>
              </TabPanel>
            </Tabs>

            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
                className="h-4 w-4 text-primary"
              />
              Published
            </label>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={!!deletingId}
        onClose={() => setDeletingId(null)}
        onConfirm={handleDelete}
        title="Delete Article"
        message="Are you sure you want to delete this article?"
        confirmLabel="Delete"
        isLoading={deleteArticle.isPending}
      />
    </div>
  );
}
