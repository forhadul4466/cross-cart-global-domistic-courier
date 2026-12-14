import Link from 'next/link';
import { fetchKbArticles } from '@/lib/api';
import { Calendar, Tag, ArrowRight, BookOpen } from 'lucide-react';
import { formatDate } from '@crosscart/utils';

export const metadata = {
  title: 'Blog',
  description: 'Delivery guides, e-commerce tips and logistics insights for merchants in Bangladesh.',
};

export const dynamic = 'force-dynamic';

// Blog posts are knowledge-base articles with the "Blog" category, managed from the admin panel.
const BLOG_CATEGORY = 'Blog';

export default async function BlogPage() {
  const posts = await fetchKbArticles({ category: BLOG_CATEGORY });

  return (
    <>
      <section className="bg-navy-900 py-20">
        <div className="container-custom text-center">
          <h1 className="text-4xl sm:text-5xl font-bold text-white mb-4">Blog</h1>
          <p className="text-lg text-white/70 max-w-2xl mx-auto">
            Insights, guides, and tips for e-commerce and delivery in Bangladesh.
          </p>
        </div>
      </section>

      <section className="py-20 bg-gray-50">
        <div className="container-custom">
          {posts.length === 0 ? (
            <div className="text-center py-16">
              <BookOpen className="w-12 h-12 text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500">No posts published yet. Check back soon.</p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
              {posts.map((post) => (
                <Link key={post.id} href={`/blog/${post.id}`} className="group bg-white rounded-2xl border border-gray-100 overflow-hidden hover:shadow-lg hover:border-primary-100 transition-all">
                  <div className="aspect-[16/9] bg-gradient-to-br from-primary-100 to-primary-50 flex items-center justify-center">
                    <div className="text-center p-6">
                      <Tag className="w-10 h-10 text-primary-300 mx-auto mb-2" />
                      <span className="text-xs text-primary-400 font-medium">{post.category}</span>
                    </div>
                  </div>
                  <div className="p-6">
                    <div className="flex items-center gap-4 text-xs text-gray-500 mb-3">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {post.createdAt ? formatDate(post.createdAt, 'dd MMM yyyy') : ''}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold text-gray-900 mb-2 group-hover:text-primary-600 transition-colors">
                      {post.title}
                    </h3>
                    <p className="text-sm text-gray-600 mb-4 line-clamp-3">
                      {post.content}
                    </p>
                    <div className="flex items-center gap-1 text-sm font-medium text-primary-600 group-hover:gap-2 transition-all">
                      Read More <ArrowRight className="w-4 h-4" />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
