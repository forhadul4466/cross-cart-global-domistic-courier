import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSettlements, useProcessSettlement, usePagination, useCurrentUser, usePayoutBatches } from '@crosscart/hooks';
import { financeApi } from '@crosscart/api-client';
import { PageHeader, DataTable, Badge, Card, CardContent, Button, Modal, Select, FormField, toast } from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { Send } from 'lucide-react';
import { UserRole } from '@crosscart/types';
import { merchantLabel, money, safeDate, settlementAmount, settlementCod, settlementParcels } from '../lib/format';

interface PayoutRecord {
  id: string;
  settlementNumber: string;
  merchantId: string;
  merchant: { id: string; companyName?: string; phone?: string } | null;
  totalParcels: number;
  totalCodAmount: number;
  netAmount: number;
  status: string;
  paymentMethod: string;
  paymentReference: string;
  processedAt: string;
  createdAt: string;
}

const statusColors: Record<string, string> = {
  PENDING: 'bg-yellow-100 text-yellow-800',
  APPROVED: 'bg-muted text-foreground',
  PROCESSING: 'bg-purple-100 text-purple-800',
  PARTIALLY_PAID: 'bg-amber-100 text-amber-800',
  COMPLETED: 'bg-green-100 text-green-800',
  FAILED: 'bg-red-100 text-red-800',
};

const PAYMENT_METHODS = ['COD', 'ONLINE', 'WALLET', 'BANK_TRANSFER'];

export default function PayoutHistory() {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const canProcess = user?.role === UserRole.SUPER_ADMIN || user?.role === UserRole.FINANCE_MANAGER || user?.role === UserRole.ADMIN;
  const { page, setPage, limit } = usePagination(1, 20);
  const { data, isLoading, isError, refetch } = useSettlements({ status: 'APPROVED,PARTIALLY_PAID', page, limit });
  const { data: batchesData } = usePayoutBatches({ limit: 5 });
  const processMutation = useProcessSettlement();
  const [processTarget, setProcessTarget] = useState<PayoutRecord | null>(null);
  const [paymentMethod, setPaymentMethod] = useState('BANK_TRANSFER');
  const [paymentReference, setPaymentReference] = useState('');
  const [selectedSettlements, setSelectedSettlements] = useState<PayoutRecord[]>([]);
  const [generatingFile, setGeneratingFile] = useState(false);

  const downloadPayoutFile = async () => {
    const approved = selectedSettlements.filter((settlement) => settlement.status === 'APPROVED');
    if (approved.length === 0) {
      toast.error('Select at least one approved settlement (partially paid settlements continue from their detail page)');
      return;
    }
    setGeneratingFile(true);
    try {
      const result = await financeApi.generatePayoutBatch(approved.map((settlement) => settlement.id));
      const url = URL.createObjectURL(result.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = result.fileName;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`Payout file generated${result.batchNumber ? ` (${result.batchNumber})` : ''}`);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to generate payout file');
    } finally {
      setGeneratingFile(false);
    }
  };

  const payouts: PayoutRecord[] = data?.data ?? [];

  const handleProcess = async () => {
    if (!processTarget) return;
    try {
      await processMutation.mutateAsync({
        id: processTarget.id,
        paymentMethod,
        paymentReference: paymentReference || undefined,
      });
      toast.success('Settlement processed / paid');
      setProcessTarget(null);
      setPaymentReference('');
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to process settlement');
    }
  };

  const columns: ColumnDef<PayoutRecord>[] = [
    { header: 'Settlement #', accessorKey: 'settlementNumber', enableSorting: true },
    {
      header: 'Merchant',
      accessorKey: 'merchant.companyName',
      enableSorting: true,
      cell: ({ row }) => merchantLabel(row.original),
    },
    { header: 'Parcels', accessorKey: 'totalParcels', enableSorting: true, cell: ({ row }) => settlementParcels(row.original) },
    {
      header: 'COD Amount',
      accessorKey: 'totalCodAmount',
      enableSorting: true,
      cell: ({ row }) => money(settlementCod(row.original)),
    },
    {
      header: 'Net Amount',
      accessorKey: 'netAmount',
      enableSorting: true,
      cell: ({ row }) => <span className="font-medium">{money(settlementAmount(row.original))}</span>,
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => <Badge className={statusColors[row.original.status] ?? ''}>{row.original.status}</Badge>,
    },
    {
      header: 'Payment',
      id: 'payment',
      cell: ({ row }) => row.original.paymentMethod
        ? `${row.original.paymentMethod.replace('_', ' ')}${row.original.paymentReference ? ` · ${row.original.paymentReference}` : ''}`
        : '—',
    },
    {
      header: 'Processed',
      accessorKey: 'processedAt',
      cell: ({ row }) => safeDate(row.original.processedAt, 'MMM d, yyyy HH:mm'),
    },
    {
      header: 'Created',
      accessorKey: 'createdAt',
      cell: ({ row }) => safeDate(row.original.createdAt),
    },
    ...(canProcess
      ? [{
          header: 'Actions',
          id: 'actions',
          cell: ({ row }: any) => (
            row.original.status === 'PARTIALLY_PAID' ? (
              <Button size="sm" variant="outline" onClick={() => navigate(`/settlements/${row.original.id}`)}>
                Continue
              </Button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                icon={<Send className="h-4 w-4" />}
                onClick={() => setProcessTarget(row.original)}
                loading={processMutation.isPending}
              >
                Process
              </Button>
            )
          ),
        }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Process Settlements" subtitle="Approve and pay out approved merchant settlements" />

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={payouts}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            total={data?.meta?.total}
            page={page}
            onPageChange={setPage}
            pageSize={limit}
            selectable
            onSelectionChange={setSelectedSettlements}
            emptyMessage="No approved settlements awaiting processing"
            toolbar={
              canProcess && selectedSettlements.length > 0 ? (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">{selectedSettlements.length} selected</span>
                  <Button size="sm" variant="outline" isLoading={generatingFile} onClick={downloadPayoutFile}>
                    Download payout file
                  </Button>
                </div>
              ) : undefined
            }
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <h3 className="mb-3 font-semibold">Recent payout batches</h3>
          {(batchesData?.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No payout files generated yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {(batchesData?.data ?? []).map((batch: any) => (
                <div key={batch.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <div>
                    <p className="font-mono font-medium">{batch.batchNumber}</p>
                    <p className="text-xs text-muted-foreground">{batch.count} settlement(s) · {safeDate(batch.generatedAt, 'MMM d, yyyy HH:mm')}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold">{money(batch.totalAmount)}</span>
                    <Badge className={statusColors[batch.status] ?? 'bg-muted text-foreground'}>{batch.status}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        open={!!processTarget}
        onClose={() => setProcessTarget(null)}
        title="Process Settlement Payment"
        footer={
          <>
            <Button variant="outline" onClick={() => setProcessTarget(null)}>Cancel</Button>
            <Button variant="primary" onClick={handleProcess} loading={processMutation.isPending} icon={<Send className="h-4 w-4" />}>
              Mark as Paid
            </Button>
          </>
        }
      >
        {processTarget && (
          <div className="space-y-4">
            <div className="bg-muted/50 rounded-lg p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Settlement:</span>
                <span className="font-mono font-medium">{processTarget.settlementNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Merchant:</span>
                <span>{processTarget.merchant?.companyName || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Amount:</span>
                <span className="font-medium">{money(settlementAmount(processTarget))}</span>
              </div>
            </div>
            <FormField label="Payment Method" required>
              <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>{m.replace('_', ' ')}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="Payment Reference">
              <input
                className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                placeholder="Transaction reference (optional)"
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
              />
            </FormField>
          </div>
        )}
      </Modal>
    </div>
  );
}
