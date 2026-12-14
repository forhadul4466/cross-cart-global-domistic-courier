import React, { useMemo, useState } from 'react';
import {
  useIgnoreReconciliation,
  useImportReconciliation,
  useMatchReconciliation,
  usePagination,
  useReconciliation,
  useCurrentUser,
} from '@crosscart/hooks';
import { UserRole } from '@crosscart/types';
import {
  PageHeader, DataTable, Badge, Card, CardContent, Button, Modal, Input, Select, StatCard, toast,
} from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { CheckCircle, FileUp, Link2, RefreshCw, XCircle } from 'lucide-react';
import { money, safeDate } from '../lib/format';

interface Entry {
  id: string;
  source: string;
  direction: string;
  transactionDate: string;
  amount: number;
  reference: string;
  description?: string;
  status: string;
  matchedType?: string;
  matchedId?: string;
  ignoreReason?: string;
  importBatch: string;
}

function parseCsv(text: string) {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length === 0) return [];
  const split = (line: string) => line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)?.map((cell) => cell.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim()) ?? [];
  const headers = split(lines[0]).map((header) => header.toLowerCase());
  const hasHeader = headers.some((header) => /date|amount|reference/.test(header));
  const rows = (hasHeader ? lines.slice(1) : lines).map((line) => split(line));
  const value = (cells: string[], names: string[], fallback?: string) => {
    for (const name of names) {
      const index = headers.indexOf(name);
      if (index >= 0) return cells[index];
    }
    return fallback ? cells[Number(fallback)] : '';
  };
  return rows.map((cells) => {
    const direction = (hasHeader ? value(cells, ['direction', 'type', 'dr'], '3') : cells[3] || 'CREDIT').toUpperCase();
    return {
      transactionDate: hasHeader ? value(cells, ['date', 'transactiondate', 'transaction_date'], '0') : cells[0],
      amount: Number((hasHeader ? value(cells, ['amount', 'credit', 'debit'], '1') : cells[1] || '0').replace(/[^\d.-]/g, '')),
      reference: hasHeader ? value(cells, ['reference', 'ref', 'transactionid', 'transaction_id', 'trxid'], '2') : cells[2],
      direction: direction.includes('DEBIT') ? 'DEBIT' : 'CREDIT',
      source: (hasHeader ? value(cells, ['source', 'gateway', 'provider'], '4') : cells[4] || 'BANK').toUpperCase(),
      description: hasHeader ? value(cells, ['description', 'note', 'narration'], '5') : cells[5] || '',
    };
  }).filter((row) => row.amount > 0 && row.reference);
}

export default function Reconciliation() {
  const user = useCurrentUser();
  const canMatch =
    user?.role === UserRole.SUPER_ADMIN ||
    user?.role === UserRole.ADMIN ||
    user?.role === UserRole.FINANCE_MANAGER;
  const { page, setPage, limit } = usePagination(1, 20);
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [rows, setRows] = useState<any[]>([]);
  const [fileName, setFileName] = useState('');
  const [matchTarget, setMatchTarget] = useState<Entry | null>(null);
  const [matchType, setMatchType] = useState<'SETTLEMENT' | 'PAYMENT' | 'REFUND'>('SETTLEMENT');
  const [targetId, setTargetId] = useState('');
  const [ignoreTarget, setIgnoreTarget] = useState<Entry | null>(null);
  const [ignoreReason, setIgnoreReason] = useState('');

  const { data, isLoading, isError, refetch } = useReconciliation({
    page,
    limit,
    ...(status ? { status } : {}),
    ...(source ? { source } : {}),
  });
  const importMutation = useImportReconciliation();
  const matchMutation = useMatchReconciliation();
  const ignoreMutation = useIgnoreReconciliation();

  const entries: Entry[] = data?.data ?? [];
  const summary = (data as any)?.summary ?? {};
  const unmatched = summary.UNMATCHED ?? { count: 0, amount: 0 };
  const matched = summary.MATCHED ?? { count: 0, amount: 0 };

  const unmatchedOnPage = useMemo(
    () => entries.filter((entry) => entry.status === 'UNMATCHED').length,
    [entries],
  );

  const handleFile = async (file?: File) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseCsv(text);
      if (parsed.length === 0) {
        toast.error('No valid rows found. Expected date, amount, reference, direction, source columns.');
        return;
      }
      setRows(parsed);
      setFileName(file.name);
      toast.info(`${parsed.length} row(s) ready to import`);
    } catch {
      toast.error('Could not read the CSV file');
    }
  };

  const handleImport = async () => {
    if (rows.length === 0) {
      toast.error('Select a CSV file first');
      return;
    }
    try {
      const result = await importMutation.mutateAsync(rows);
      toast.success(`${result.imported} row(s) imported`, `${result.matched} auto-matched, ${result.unmatched} unmatched`);
      setImportOpen(false);
      setRows([]);
      setFileName('');
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Import failed');
    }
  };

  const handleMatch = async () => {
    if (!matchTarget || !targetId.trim()) return;
    try {
      await matchMutation.mutateAsync({ id: matchTarget.id, data: { type: matchType, targetId: targetId.trim() } });
      toast.success('Entry matched');
      setMatchTarget(null);
      setTargetId('');
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Match failed');
    }
  };

  const handleIgnore = async () => {
    if (!ignoreTarget || !ignoreReason.trim()) return;
    try {
      await ignoreMutation.mutateAsync({ id: ignoreTarget.id, reason: ignoreReason.trim() });
      toast.success('Entry ignored');
      setIgnoreTarget(null);
      setIgnoreReason('');
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to ignore entry');
    }
  };

  const columns: ColumnDef<Entry>[] = [
    { header: 'Date', accessorKey: 'transactionDate', cell: ({ row }) => safeDate(row.original.transactionDate) },
    { header: 'Source', accessorKey: 'source', cell: ({ row }) => <Badge variant="gray">{row.original.source}</Badge> },
    {
      header: 'Direction',
      accessorKey: 'direction',
      cell: ({ row }) => <Badge variant={row.original.direction === 'CREDIT' ? 'green' : 'red'}>{row.original.direction}</Badge>,
    },
    { header: 'Amount', accessorKey: 'amount', cell: ({ row }) => <span className="font-semibold">{money(row.original.amount)}</span> },
    { header: 'Reference', accessorKey: 'reference', cell: ({ row }) => <span className="font-mono text-xs">{row.original.reference}</span> },
    { header: 'Description', accessorKey: 'description', cell: ({ row }) => row.original.description || '—' },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => (
        <Badge variant={row.original.status === 'MATCHED' ? 'green' : row.original.status === 'IGNORED' ? 'gray' : 'yellow'}>
          {row.original.status}
        </Badge>
      ),
    },
    {
      header: 'Matched to',
      id: 'matched',
      cell: ({ row }) => row.original.matchedType
        ? <span className="text-xs text-muted-foreground">{row.original.matchedType}<br /><span className="font-mono">{row.original.matchedId?.slice(0, 10)}</span></span>
        : '—',
    },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) => {
        if (row.original.status !== 'UNMATCHED') return <span className="text-xs text-muted-foreground">—</span>;
        if (!canMatch) return <span className="text-xs text-muted-foreground">—</span>;
        return (
          <div className="flex items-center gap-1">
            <Button size="sm" variant="primary" icon={<Link2 className="h-4 w-4" />} onClick={() => { setMatchTarget(row.original); setTargetId(''); }}>
              Match
            </Button>
            <Button size="sm" variant="outline" icon={<XCircle className="h-4 w-4" />} onClick={() => { setIgnoreTarget(row.original); setIgnoreReason(''); }}>
              Ignore
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bank & Gateway Reconciliation"
        subtitle="Import bank/bKash/Nagad statements and match them to settlements, payments and refunds"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" icon={<RefreshCw className="h-4 w-4" />} onClick={() => refetch()}>Refresh</Button>
            <Button icon={<FileUp className="h-4 w-4" />} onClick={() => setImportOpen(true)}>Import CSV</Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Unmatched" value={unmatched.count ?? 0} icon={<XCircle className="h-5 w-5" />} />
        <StatCard label="Unmatched amount" value={money(unmatched.amount ?? 0)} icon={<FileUp className="h-5 w-5" />} />
        <StatCard label="Matched amount" value={money(matched.amount ?? 0)} icon={<CheckCircle className="h-5 w-5" />} />
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={entries}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            total={data?.meta?.total}
            page={page}
            onPageChange={setPage}
            pageSize={limit}
            emptyMessage="No statement rows imported yet"
            toolbar={
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="w-full sm:w-40">
                  <option value="">All statuses</option>
                  <option value="UNMATCHED">Unmatched ({unmatchedOnPage} on page)</option>
                  <option value="MATCHED">Matched</option>
                  <option value="IGNORED">Ignored</option>
                </Select>
                <Select value={source} onChange={(event) => { setSource(event.target.value); setPage(1); }} className="w-full sm:w-40">
                  <option value="">All sources</option>
                  <option value="BANK">Bank</option>
                  <option value="BKASH">bKash</option>
                  <option value="NAGAD">Nagad</option>
                  <option value="GATEWAY">Gateway</option>
                  <option value="OTHER">Other</option>
                </Select>
              </div>
            }
          />
        </CardContent>
      </Card>

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Statement CSV"
        footer={
          <>
            <Button variant="outline" onClick={() => setImportOpen(false)}>Cancel</Button>
            <Button variant="primary" isLoading={importMutation.isPending} onClick={handleImport} disabled={rows.length === 0}>
              Import {rows.length ? `(${rows.length})` : ''}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Supported columns: <code className="text-xs">date, amount, reference, direction (CREDIT/DEBIT), source, description</code>.
            Header names are case-insensitive; without a header the order above is assumed.
          </p>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => handleFile(event.target.files?.[0])}
            className="block w-full rounded-lg border border-border p-2 text-sm"
          />
          {fileName ? <p className="text-xs text-green-700">{fileName} · {rows.length} valid row(s)</p> : null}
          {rows.length > 0 ? (
            <div className="max-h-48 overflow-auto rounded-lg border border-border">
              <table className="min-w-full text-xs">
                <thead className="bg-muted/50"><tr><th className="p-2 text-left">Date</th><th className="p-2 text-left">Amount</th><th className="p-2 text-left">Reference</th><th className="p-2 text-left">Direction</th></tr></thead>
                <tbody>
                  {rows.slice(0, 10).map((row, index) => (
                    <tr key={index} className="border-t"><td className="p-2">{row.transactionDate}</td><td className="p-2">{row.amount}</td><td className="p-2 font-mono">{row.reference}</td><td className="p-2">{row.direction}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={!!matchTarget}
        onClose={() => setMatchTarget(null)}
        title="Match Statement Entry"
        description={matchTarget ? `${money(matchTarget.amount)} · ${matchTarget.reference}` : ''}
        footer={
          <>
            <Button variant="outline" onClick={() => setMatchTarget(null)}>Cancel</Button>
            <Button variant="primary" isLoading={matchMutation.isPending} onClick={handleMatch}>Match Entry</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">Match against</label>
            <Select value={matchType} onChange={(event) => setMatchType(event.target.value as any)}>
              <option value="SETTLEMENT">Settlement</option>
              <option value="PAYMENT">Payment</option>
              <option value="REFUND">Refund</option>
            </Select>
          </div>
          <Input
            label={`${matchType} ID`}
            value={targetId}
            onChange={(event) => setTargetId(event.target.value)}
            placeholder="Paste the record ID"
          />
        </div>
      </Modal>

      <Modal
        open={!!ignoreTarget}
        onClose={() => setIgnoreTarget(null)}
        title="Ignore Statement Entry"
        footer={
          <>
            <Button variant="outline" onClick={() => setIgnoreTarget(null)}>Cancel</Button>
            <Button variant="danger" isLoading={ignoreMutation.isPending} onClick={handleIgnore} disabled={!ignoreReason.trim()}>
              Ignore Entry
            </Button>
          </>
        }
      >
        <Input label="Reason *" value={ignoreReason} onChange={(event) => setIgnoreReason(event.target.value)} placeholder="e.g. bank charge, duplicate statement row" />
      </Modal>
    </div>
  );
}
