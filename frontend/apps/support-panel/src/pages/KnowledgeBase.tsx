import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useKnowledgeArticles } from '@crosscart/hooks';
import { PageHeader, Card, CardContent, Input, Badge, Spinner } from '@crosscart/ui';
import { Search, FileText } from 'lucide-react';
import { useDebounce } from '@crosscart/hooks';

const CATEGORIES = ['All', 'DISPUTES', 'FINANCE', 'PROCESS', 'PAYMENTS', 'SECURITY', 'OPERATIONS'];

export default function KnowledgeBase() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [category, setCategory] = useState('All');
  const params = useMemo(
    () => ({
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(category !== 'All' ? { category } : {}),
      limit: 50,
    }),
    [debouncedSearch, category],
  );
  const { data, isLoading } = useKnowledgeArticles(params);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Knowledge Base"
        subtitle="Articles, guides, and reference materials"
      />

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search knowledge base..."
          className="pl-10"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="flex gap-2 flex-wrap">
        {CATEGORIES.map((cat) => (
          <button key={cat} onClick={() => setCategory(cat)} className="cursor-pointer">
            <Badge variant={cat === category ? 'blue' : 'gray'}>{cat}</Badge>
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-40">
          <Spinner size="lg" />
        </div>
      ) : data?.data?.length ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.data.map((article: any) => (
            <Card
              key={article.id}
              className="cursor-pointer hover:shadow-md transition-shadow"
              onClick={() => navigate(`/knowledge/articles/${article.id}`)}
            >
              <CardContent>
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center flex-shrink-0">
                    <FileText className="h-5 w-5 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-medium text-foreground text-sm mb-1 line-clamp-2">{article.title}</h3>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <Badge variant="gray">{article.category}</Badge>
                      <span>{article.views} views</span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent>
            <p className="text-muted-foreground text-center py-12">No articles found</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
