import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useKnowledgeArticle } from '@crosscart/hooks';
import { PageHeader, Card, CardContent, Badge, Spinner, Breadcrumbs, Button } from '@crosscart/ui';
import { Pencil } from 'lucide-react';
import { format } from 'date-fns';

export default function ArticleDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: article, isLoading } = useKnowledgeArticle(id!);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!article) {
    return (
      <div className="flex items-center justify-center h-96">
        <p className="text-muted-foreground">Article not found</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <Breadcrumbs
        items={[
          { label: 'Knowledge Base', to: '/knowledge' },
          { label: article.title, to: `/knowledge/articles/${id}` },
        ]}
      />

      <PageHeader
        title={article.title}
        subtitle={`${article.category} • ${article.views} views • Updated ${format(new Date(article.updatedAt), 'MMM d, yyyy')}`}
        actions={
          <Button variant="outline" icon={<Pencil className="h-4 w-4" />} onClick={() => navigate(`/knowledge/articles/${id}/edit`)}>
            Edit
          </Button>
        }
      />

      <Card>
        <CardContent>
          <div className="flex gap-2 mb-4">
            <Badge variant="blue">{article.category}</Badge>
            {(article.tags || []).map((tag: string) => (
              <Badge key={tag} variant="gray">{tag}</Badge>
            ))}
          </div>
          <div className="prose prose-sm max-w-none whitespace-pre-wrap text-foreground leading-relaxed">
            {article.content}
          </div>
          <div className="mt-8 pt-4 border-t border-border text-sm text-muted-foreground">
            Written by {article.author?.fullName || 'Support Team'}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
