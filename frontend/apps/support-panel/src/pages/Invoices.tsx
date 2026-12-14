import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DataTable, PageHeader, Card, Badge, Modal, Select, Button, Spinner, toast } from '@crosscart/ui';
import { financeApi } from '@crosscart/api-client';
import { usePagination } from '@crosscart/hooks';
import { createColumnHelper } from '@tanstack/react-table';
import { format } from 'date-fns';
import { Download, Eye } from 'lucide-react';

const columnHelper = createColumnHelper<any>();

const statusVariants: Record<string, 'green' | 'yellow' | 'blue' | 'gray' | 'red' | 'purple'> = {
  PAID: 'green',
  ISSUED: 'green',
  UNPAID: 'yellow',
  PENDING: 'yellow',
  PARTIALLY_PAID: 'blue',
  OVERDUE: 'red',
  VOID: 'gray',
  CANCELLED: 'gray',
  REFUNDED: 'purple',
};

const invoiceStatusVariant = (status: string) => statusVariants[status] || 'gray';

const fmtAmount = (v: any) => (v == null || v === '' ? '-' : `৳${Number(v).toFixed(2)}`);

const fmtDate = (v: any) => (v ? format(new Date(v), 'MMM d, yyyy') : '-');

const STATUS_OPTIONS = [
  { value: 'ISSUED', label: 'Issued' },
  { value: 'UNPAID', label: 'Unpaid' },
  { value: 'PAID', label: 'Paid' },
  { value: 'PARTIALLY_PAID', label: 'Partially Paid' },
  { value: 'OVERDUE', label: 'Overdue' },
  { value: 'VOID', label: 'Void' },
];

type RowActionsProps = {
  invoice: any;
  onViewHtml: (invoice: any) => void;
};

function RowActions({ invoice, onViewHtml }: RowActionsProps) {
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await financeApi.downloadInvoicePdf(invoice.id, invoice.invoiceNumber);
      toast.success('Invoice PDF downloaded');
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Failed to download invoice PDF');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="flex gap-1">
      <Button
        size="xs"
        variant="outline"
        icon={<Download className="h-3.5 w-3.5" />}
        isLoading={downloading}
        onClick={(e) => {
          e.stopPropagation();
          handleDownload();
        }}
      >
        PDF
      </Button>
      <Button
        size="xs"
        variant="ghost"
        icon={<Eye className="h-3.5 w-3.5" />}
        onClick={(e) => {
          e.stopPropagation();
          onViewHtml(invoice);
        }}
      >
        HTML
      </Button>
    </div>
  );
}

function InvoiceHtmlPreview({ invoiceId }: { invoiceId: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['invoices', 'html', invoiceId],
    queryFn: () => financeApi.getInvoiceHtml(invoiceId),
    enabled: !!invoiceId,
  });

  useEffect(() => {
    if (error) {
      toast.error((error as any)?.response?.data?.message || (error as any)?.message || 'Failed to load invoice HTML');
    }
  }, [error]);

  if (isLoading) {
    return (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    );
  }

  if (!data) return <p className="text-sm text-muted-foreground text-center py-6">No HTML preview available.</p>;

  return (
    <iframe
      title="Invoice preview"
      srcDoc={data}
      className="w-full h-[60vh] rounded-lg border border-border bg-card"
      sandbox="allow-same-origin"
    />
  );
}

export default function Invoices() {
  const { page, setPage, queryParams } = usePagination(1, 20);
  const [status, setStatus] = useState('');
  const [preview, setPreview] = useState<any>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['invoices', 'list', { ...queryParams, status }],
    queryFn: () =>
      financeApi.listInvoices({
        ...queryParams,
        status: status || undefined,
      }),
  });

  const columns = [
    columnHelper.accessor((row: any) => row.invoiceNumber || row.number || row.id, {
      id: 'invoiceNumber',
      header: 'Invoice #',
      cell: (info) => <span className="font-medium text-primary">{info.getValue() || '-'}</span>,
    }),
    columnHelper.accessor('status', {
      header: 'Status',
      cell: (info) => (
        <Badge variant={invoiceStatusVariant(info.getValue())}>
          {String(info.getValue() || '-').replace(/_/g, ' ')}
        </Badge>
      ),
    }),
    columnHelper.accessor('issueDate', {
      header: 'Issued',
      cell: (info) => fmtDate(info.getValue() ?? undefined),
    }),
    columnHelper.accessor('dueDate', {
      header: 'Due',
      cell: (info) => fmtDate(info.getValue() ?? undefined),
    }),
    columnHelper.accessor('totalAmount', {
      header: 'Total',
      cell: (info) => <span className="text-foreground font-medium">{fmtAmount(info.getValue())}</span>,
    }),
    columnHelper.accessor('amountDue', {
      header: 'Due Amount',
      cell: (info) => <span className="text-foreground">{fmtAmount(info.getValue())}</span>,
    }),
    columnHelper.display({
      id: 'actions',
      header: 'Actions',
      cell: ({ row }: any) => (
        <RowActions invoice={row.original} onViewHtml={setPreview} />
      ),
    }),
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Invoices" subtitle="Merchant invoices with PDF download" />

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={data?.data ?? []}
          isLoading={isLoading}
          total={data?.meta?.total}
          page={page}
          onPageChange={setPage}
          emptyMessage="No invoices found"
          toolbar={
            <Select
              size="sm"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              options={STATUS_OPTIONS}
              placeholder="All statuses"
              className="w-full sm:w-44"
            />
          }
        />
      </Card>

      <Modal
        open={!!preview}
        onClose={() => setPreview(null)}
        title="Invoice Preview"
        description={preview ? preview.invoiceNumber || preview.id : undefined}
        size="xl"
      >
        {preview && <InvoiceHtmlPreview invoiceId={preview.id} />}
      </Modal>
    </div>
  );
}
