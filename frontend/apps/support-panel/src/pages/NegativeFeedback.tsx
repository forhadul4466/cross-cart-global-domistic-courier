import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { supportApi } from '@crosscart/api-client';
import { Badge, Card, CardContent, EmptyState, PageHeader, Spinner } from '@crosscart/ui';
import { MessageSquareWarning, Star } from 'lucide-react';
import { format } from 'date-fns';

export default function NegativeFeedback() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['support', 'negative-feedback'],
    queryFn: () => supportApi.negativeFeedback({ limit: 100 }),
  });

  if (isLoading) {
    return <div className="flex h-96 items-center justify-center"><Spinner size="lg" /></div>;
  }

  if (isError) {
    return (
      <div className="space-y-4">
        <PageHeader title="Negative Feedback" subtitle="1–2 star delivery experiences" />
        <EmptyState title="Could not load feedback" description="Please retry." action={<button className="text-sm font-semibold text-primary" onClick={() => refetch()}>Retry</button>} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Negative Feedback" subtitle="1–2 star delivery experiences that need a follow-up" />

      {(data ?? []).length === 0 ? (
        <EmptyState title="No negative feedback" description="Every recent rating is 3 stars or higher." />
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {(data ?? []).map((item: any) => (
            <Card key={item.id}>
              <CardContent className="space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 text-amber-500">
                    {Array.from({ length: 5 }).map((_, index) => (
                      <Star key={index} className={`h-4 w-4 ${index < item.rating ? 'fill-current' : 'text-muted-foreground/60'}`} />
                    ))}
                  </div>
                  <span className="text-xs text-muted-foreground">{item.createdAt ? format(new Date(item.createdAt), 'MMM d, HH:mm') : ''}</span>
                </div>
                <p className="text-sm text-foreground">{item.comment || 'No comment provided.'}</p>
                {item.ticket ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/50 p-3 text-xs">
                    <MessageSquareWarning className="h-4 w-4 text-red-500" />
                    <Link to={`/tickets/${item.ticket.id}`} className="font-semibold text-primary hover:underline">{item.ticket.ticketNumber}</Link>
                    <Badge variant="gray">{item.ticket.status}</Badge>
                    {item.ticket.parcel?.trackingNumber ? <span className="font-mono text-muted-foreground">{item.ticket.parcel.trackingNumber}</span> : null}
                    {item.ticket.parcel?.recipientName ? <span className="text-muted-foreground">{item.ticket.parcel.recipientName}</span> : null}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">No ticket linked to this rating.</p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
