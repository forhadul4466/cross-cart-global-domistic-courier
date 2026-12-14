import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { fetchKbArticles, fetchKbArticle, type KbArticle } from '@/lib/api';
import { siteConfig } from '@/lib/constants';
import { formatDate } from '@crosscart/utils';
import { Calendar, Tag, ArrowLeft, BookOpen } from 'lucide-react';

// Blog posts are knowledge-base articles with the "Blog" category; the URL param is the article id.
const BLOG_CATEGORY = 'Blog';

export const dynamic = 'force-dynamic';

async function getPost(id: string): Promise<KbArticle | null> {
  const article = await fetchKbArticle(id);
  if (article && article.category === BLOG_CATEGORY) return article;
  return null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) return { title: 'Post not found' };
  const excerpt = post.content.split('\n').find((l) => l.trim()) ?? '';
  return {
    title: post.title,
    description: excerpt.slice(0, 160),
    alternates: { canonical: `${siteConfig.url}/blog/${post.id}` },
    openGraph: {
      type: 'article',
      url: `${siteConfig.url}/blog/${post.id}`,
      title: post.title,
      description: excerpt.slice(0, 160),
      publishedTime: post.createdAt,
      tags: [post.category, ...(post.tags ?? [])],
    },
  };
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) notFound();
  const related = (await fetchKbArticles({ category: BLOG_CATEGORY }))
    .filter((p) => p.id !== post.id)
    .slice(0, 3);
  const excerpt = post.content.split('\n').find((l) => l.trim()) ?? '';

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'BlogPosting',
            headline: post.title,
            description: excerpt,
            datePublished: post.createdAt,
            author: { '@type': 'Organization', name: siteConfig.name },
            publisher: { '@type': 'Organization', name: siteConfig.name, url: siteConfig.url },
            mainEntityOfPage: `${siteConfig.url}/blog/${post.id}`,
            inLanguage: 'en',
          }),
        }}
      />
      <section className="bg-navy-900 py-16">
        <div className="container-custom">
          <Link href="/blog" className="inline-flex items-center gap-2 text-sm text-white/60 hover:text-white mb-8 transition-colors">
            <ArrowLeft className="w-4 h-4" />
            Back to Blog
          </Link>
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <span className="px-3 py-1 bg-white/10 text-white/80 text-xs font-semibold rounded-full">{post.category}</span>
              {post.createdAt && (
                <span className="flex items-center gap-1 text-white/50 text-xs">
                  <Calendar className="w-3.5 h-3.5" />
                  {formatDate(post.createdAt, 'dd MMM yyyy')}
                </span>
              )}
              {(post.tags?.length ?? 0) > 0 && (
                <span className="flex items-center gap-1 text-white/50 text-xs">
                  <Tag className="w-3.5 h-3.5" />
                  {(post.tags ?? []).join(', ')}
                </span>
              )}
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white leading-tight">
              {post.title}
            </h1>
            <p className="text-lg text-white/60 mt-4 max-w-2xl">
              {excerpt}
            </p>
          </div>
        </div>
      </section>

      <article className="py-16 bg-white">
        <div className="container-custom max-w-3xl">
          <div className="aspect-[16/7] bg-gradient-to-br from-primary-50 to-primary-100 rounded-2xl flex items-center justify-center mb-12">
            <BookOpen className="w-12 h-12 text-primary-300" />
          </div>

          <div className="prose prose-gray max-w-none">
            {post.content.split('\n').map((line, i) => {
              if (!line.trim()) return <br key={i} />;
              if (line.startsWith('## ')) {
                return <h2 key={i} className="text-2xl font-bold text-gray-900 mt-10 mb-4">{line.replace('## ', '')}</h2>;
              }
              if (line.startsWith('### ')) {
                return <h3 key={i} className="text-xl font-semibold text-gray-900 mt-8 mb-3">{line.replace('### ', '')}</h3>;
              }
              return <p key={i} className="text-gray-700 leading-relaxed mb-4">{line}</p>;
            })}
          </div>

          <div className="mt-12 pt-8 border-t border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img src="/logo-mark.png" alt="Cross Cart" className="h-10 w-10 rounded-full object-contain" />
              <div>
                <p className="text-sm font-semibold text-gray-900">{siteConfig.name}</p>
                <p className="text-xs text-gray-500">Cross Cart Bangladesh</p>
              </div>
            </div>
          </div>
        </div>
      </article>

      {related.length > 0 && (
        <section className="py-16 bg-gray-50">
          <div className="container-custom">
            <h2 className="text-2xl font-bold text-gray-900 mb-8">Related Articles</h2>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {related.map((relatedPost) => (
                <Link key={relatedPost.id} href={`/blog/${relatedPost.id}`} className="group bg-white rounded-xl border border-gray-100 p-6 hover:shadow-md transition-all">
                  <span className="text-xs text-primary-600 font-semibold">{relatedPost.category}</span>
                  <h3 className="text-base font-semibold text-gray-900 mt-2 mb-2 group-hover:text-primary-600 transition-colors">
                    {relatedPost.title}
                  </h3>
                  <p className="text-sm text-gray-500 line-clamp-2">{relatedPost.content}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
