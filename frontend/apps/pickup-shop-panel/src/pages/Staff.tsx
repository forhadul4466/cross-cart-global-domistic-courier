import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { pickupShopsApi } from '@crosscart/api-client';
import { Badge, Button, Card, CardContent, CardHeader, PageHeader, Spinner } from '@crosscart/ui';
import { format } from 'date-fns';
import { UserRound } from 'lucide-react';

function fmt(value?: string | null) {
  if (!value) return '—';
  try {
    return format(new Date(value), 'dd MMM yyyy');
  } catch {
    return '—';
  }
}

export default function Staff() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['pickup-shop', 'staff'],
    queryFn: () => pickupShopsApi.staff(),
  });

  const rows = data || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shop Staff"
        subtitle="Accounts linked to this pickup shop. Account creation and role changes are handled by an administrator."
      />

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold text-foreground">Team members</h2>
        </CardHeader>
        <CardContent padding={false}>
          {isLoading ? (
            <div className="flex justify-center py-12"><Spinner size="lg" /></div>
          ) : isError ? (
            <div className="py-12 text-center">
              <p className="text-sm text-muted-foreground">Staff could not be loaded.</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => refetch()}>Retry</Button>
            </div>
          ) : rows.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">No staff linked to this shop yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3 font-semibold">Name</th>
                    <th className="px-4 py-3 font-semibold">Role</th>
                    <th className="px-4 py-3 font-semibold">Phone</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((member: any) => (
                    <tr key={member.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                            <UserRound className="h-4 w-4" />
                          </div>
                          <div>
                            <p className="font-medium text-foreground">{member.fullName}</p>
                            <p className="text-xs text-muted-foreground">{member.email || 'No email'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={member.role === 'PICKUP_SHOP_MANAGER' ? 'blue' : 'gray'}>
                          {member.role === 'PICKUP_SHOP_MANAGER' ? 'Manager' : 'Staff'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-foreground">{member.phone}</td>
                      <td className="px-4 py-3">
                        <Badge variant={member.isActive ? 'green' : 'red'}>
                          {member.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{fmt(member.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
