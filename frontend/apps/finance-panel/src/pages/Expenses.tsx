import React, { useMemo, useState } from 'react';
import { useCreateExpense, useExpenses, usePagination, useReviewExpense, useCurrentUser } from '@crosscart/hooks';
import {
  PageHeader, DataTable, Badge, Card, CardContent, Button, Modal, Input, Select, StatCard, toast,
} from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { CheckCircle, PlusCircle, Receipt, XCircle } from 'lucide-react';
import { UserRole } from '@crosscart/types';
import { money, safeDate } from '../lib/format';

interface ExpenseRow {
  id: string;
  expenseNumber: string;
  category: string;
  amount: number;
  expenseDate: string;
  paymentMethod?: string;
  reference?: string;
  note?: string;
  status: string;
  rejectionNote?: string;
  createdAt: string;
}

const CATEGORIES = ['OPERATIONS', 'SALARY', 'RENT', 'UTILITIES', 'MARKETING', 'FUEL', 'PACKAGING', 'TECHNOLOGY', 'TAX', 'OTHER'];
const METHODS = ['CASH', 'BKASH', 'NAGAD', 'BANK_TRANSFER', 'CARD', 'OTHER'];

export default function Expenses() {
  const user = useCurrentUser();
  const canReview =
    user?.role === UserRole.SUPER_ADMIN ||
    user?.role === UserRole.ADMIN ||
    user?.role === UserRole.FINANCE_MANAGER;
  const { page, setPage, limit } = usePagination(1, 20);
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<ExpenseRow | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [form, setForm] = useState({
    category: 'OPERATIONS',
    amount: '',
    expenseDate: new Date().toISOString().slice(0, 10),
    paymentMethod: 'CASH',
    reference: '',
    note: '',
  });

  const { data, isLoading, isError, refetch } = useExpenses({
    page,
    limit,
    ...(status ? { status } : {}),
    ...(category ? { category } : {}),
  });
  const createExpense = useCreateExpense();
  const reviewExpense = useReviewExpense();

  const expenses: ExpenseRow[] = data?.data ?? [];
  const summary = (data as any)?.summary ?? {};
  const pageTotal = useMemo(
    () => expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0),
    [expenses],
  );

  const resetForm = () => {
    setForm({
      category: 'OPERATIONS',
      amount: '',
      expenseDate: new Date().toISOString().slice(0, 10),
      paymentMethod: 'CASH',
      reference: '',
      note: '',
    });
  };

  const handleCreate = async () => {
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid expense amount');
      return;
    }
    try {
      await createExpense.mutateAsync({ ...form, amount });
      toast.success('Expense recorded for approval');
      setCreateOpen(false);
      resetForm();
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to create expense');
    }
  };

  const handleReview = async (expense: ExpenseRow, decision: 'APPROVED' | 'REJECTED', note?: string) => {
    try {
      await reviewExpense.mutateAsync({ id: expense.id, data: { decision, note } });
      toast.success(decision === 'APPROVED' ? 'Expense approved' : 'Expense rejected');
      setRejectTarget(null);
      setRejectNote('');
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to review expense');
    }
  };

  const columns: ColumnDef<ExpenseRow>[] = [
    { header: 'Expense #', accessorKey: 'expenseNumber', cell: ({ row }) => <span className="font-mono text-sm text-primary">{row.original.expenseNumber}</span> },
    { header: 'Category', accessorKey: 'category', cell: ({ row }) => <Badge variant="gray">{String(row.original.category).replace(/_/g, ' ')}</Badge> },
    { header: 'Amount', accessorKey: 'amount', cell: ({ row }) => <span className="font-semibold">{money(row.original.amount)}</span> },
    { header: 'Date', accessorKey: 'expenseDate', cell: ({ row }) => safeDate(row.original.expenseDate) },
    { header: 'Method', accessorKey: 'paymentMethod', cell: ({ row }) => row.original.paymentMethod || '—' },
    { header: 'Reference', accessorKey: 'reference', cell: ({ row }) => row.original.reference || '—' },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => (
        <Badge variant={row.original.status === 'APPROVED' ? 'green' : row.original.status === 'REJECTED' ? 'red' : 'yellow'}>
          {row.original.status}
        </Badge>
      ),
    },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) => {
        if (!canReview || row.original.status !== 'PENDING') return <span className="text-xs text-muted-foreground">—</span>;
        return (
          <div className="flex items-center gap-1">
            <Button size="sm" variant="success" icon={<CheckCircle className="h-4 w-4" />} onClick={() => handleReview(row.original, 'APPROVED')}>
              Approve
            </Button>
            <Button size="sm" variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => { setRejectTarget(row.original); setRejectNote(''); }}>
              Reject
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operating Expenses"
        subtitle="Track costs so profit and margin reflect the real business, not just settled revenue"
        actions={<Button icon={<PlusCircle className="h-4 w-4" />} onClick={() => setCreateOpen(true)}>Add Expense</Button>}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Approved (filtered)" value={money(summary.approvedAmount ?? 0)} icon={<Receipt className="h-5 w-5" />} />
        <StatCard label="Approved entries" value={summary.approvedCount ?? 0} icon={<CheckCircle className="h-5 w-5" />} />
        <StatCard label="On this page" value={money(pageTotal)} icon={<Receipt className="h-5 w-5" />} />
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={expenses}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            total={data?.meta?.total}
            page={page}
            onPageChange={setPage}
            pageSize={limit}
            emptyMessage="No expenses recorded"
            toolbar={
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }} className="w-full sm:w-48">
                  <option value="">All categories</option>
                  {CATEGORIES.map((value) => <option key={value} value={value}>{value.replace(/_/g, ' ')}</option>)}
                </Select>
                <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="w-full sm:w-40">
                  <option value="">All statuses</option>
                  <option value="PENDING">Pending</option>
                  <option value="APPROVED">Approved</option>
                  <option value="REJECTED">Rejected</option>
                </Select>
              </div>
            }
          />
        </CardContent>
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Operating Expense"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button variant="primary" isLoading={createExpense.isPending} onClick={handleCreate}>Save Expense</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">Category *</label>
              <Select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
                {CATEGORIES.map((value) => <option key={value} value={value}>{value.replace(/_/g, ' ')}</option>)}
              </Select>
            </div>
            <Input label="Amount (৳) *" type="number" min={0} step="0.01" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Expense date *" type="date" value={form.expenseDate} onChange={(event) => setForm({ ...form, expenseDate: event.target.value })} />
            <div>
              <label className="mb-1 block text-sm font-medium">Payment method</label>
              <Select value={form.paymentMethod} onChange={(event) => setForm({ ...form, paymentMethod: event.target.value })}>
                {METHODS.map((value) => <option key={value} value={value}>{value.replace(/_/g, ' ')}</option>)}
              </Select>
            </div>
          </div>
          <Input label="Reference" value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} placeholder="Invoice / voucher / transaction ref" />
          <div>
            <label className="mb-1 block text-sm font-medium">Note</label>
            <textarea
              value={form.note}
              onChange={(event) => setForm({ ...form, note: event.target.value })}
              rows={3}
              className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        title="Reject Expense"
        description={rejectTarget ? `${rejectTarget.expenseNumber} · ${money(rejectTarget.amount)}` : ''}
        footer={
          <>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button variant="danger" isLoading={reviewExpense.isPending} icon={<XCircle className="h-4 w-4" />} onClick={() => rejectTarget && handleReview(rejectTarget, 'REJECTED', rejectNote)}>
              Reject Expense
            </Button>
          </>
        }
      >
        <Input label="Rejection reason" value={rejectNote} onChange={(event) => setRejectNote(event.target.value)} />
      </Modal>
    </div>
  );
}
