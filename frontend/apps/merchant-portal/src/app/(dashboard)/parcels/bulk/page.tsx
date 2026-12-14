'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@crosscart/auth';
import { useBulkCreateParcel, useMerchantProfile } from '@crosscart/hooks';
import { toast, Button } from '@crosscart/ui';
import { exportToCsv, cn } from '@crosscart/utils';
import { locationsApi, parcelsApi } from '@crosscart/api-client';
import { Download, Upload, FileSpreadsheet, ArrowLeft, CheckCircle2, AlertCircle, X } from 'lucide-react';

type Row = Record<string, string>;

const HEADER_ALIASES: Record<string, string[]> = {
  senderName: ['sender name', 'sender_name', 'name', 'sender', 'store name', 'shop name'],
  senderPhone: ['sender phone', 'sender_phone', 'sender phone number', 'sender_phone_number', 'store phone', 'shop phone'],
  senderAddress: ['sender address', 'sender_address', 'store address', 'shop address', 'pickup address'],
  recipientName: ['recipient name', 'recipient_name', 'customer name', 'customer'],
  recipientPhone: ['recipient phone', 'recipient_phone', 'customer phone', 'recipient phone number'],
  recipientAltPhone: ['recipient alt phone', 'recipient_alt_phone', 'alternate phone', 'alt phone'],
  recipientAddress: ['recipient address', 'recipient_address', 'customer address', 'address'],
  recipientCity: ['recipient city', 'recipient_city', 'city', 'thana', 'city/thana'],
  recipientDistrict: ['recipient district', 'recipient_district', 'district'],
  recipientDivision: ['recipient division', 'recipient_division', 'division'],
  recipientPostalCode: ['recipient postal code', 'recipient_postal_code', 'postal code', 'postcode', 'zip code'],
  recipientAreaId: ['recipient area id', 'recipient_area_id', 'area id', 'area_id'],
  weight: ['weight', 'weight (kg)', 'weight(kg)', 'weight_kg'],
  packageType: ['package type', 'package_type'],
  contents: ['contents', 'product description', 'description'],
  declaredValue: ['declared value', 'declared_value', 'product value', 'item value'],
  codAmount: ['cod amount', 'cod_amount', 'cod', 'cash on delivery'],
  deliveryCharge: ['delivery charge', 'delivery_charge', 'delivery fee', 'shipping charge'],
  priority: ['priority', 'delivery priority', 'delivery_priority'],
  deliveryNote: ['delivery note', 'delivery_note', 'note', 'notes'],
};

const REQUIRED_FIELDS = ['recipientName', 'recipientPhone', 'recipientAddress', 'recipientDistrict'];

const TEMPLATE_COLUMNS = [
  { key: 'senderName', label: 'senderName' },
  { key: 'senderPhone', label: 'senderPhone' },
  { key: 'senderAddress', label: 'senderAddress' },
  { key: 'recipientName', label: 'recipientName' },
  { key: 'recipientPhone', label: 'recipientPhone' },
  { key: 'recipientAltPhone', label: 'recipientAltPhone' },
  { key: 'recipientAddress', label: 'recipientAddress' },
  { key: 'recipientCity', label: 'recipientCity' },
  { key: 'recipientDistrict', label: 'recipientDistrict' },
  { key: 'recipientDivision', label: 'recipientDivision' },
  { key: 'recipientPostalCode', label: 'recipientPostalCode' },
  { key: 'weight', label: 'weight' },
  { key: 'packageType', label: 'packageType' },
  { key: 'contents', label: 'contents' },
  { key: 'declaredValue', label: 'declaredValue' },
  { key: 'codAmount', label: 'codAmount' },
  { key: 'deliveryCharge', label: 'deliveryCharge' },
  { key: 'priority', label: 'priority' },
  { key: 'deliveryNote', label: 'deliveryNote' },
];

const SAMPLE_ROW = [
  'Demo Mart Ltd', '01710002201', 'Banani, Dhaka',
  'Karim Uddin', '01811111111', '', 'House 5, Road 7, Banani',
  'Banani', 'Dhaka', 'Dhaka', '1213',
  '0.5', 'SMALL_BOX', 'T-shirt', '500', '600', '0', 'STANDARD', 'Handle with care',
];

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  return rows;
}

function buildMapping(headers: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  const normalize = (value: string) => value.trim().toLowerCase().replace(/[\s._\-–—()/]+/g, '');
  headers.forEach((h, idx) => {
    const norm = normalize(h);
    for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
      if (map[key] === undefined && aliases.some((alias) => normalize(alias) === norm)) {
        map[key] = idx;
      }
    }
  });
  return map;
}

function rowToParcel(row: string[], mapping: Record<string, number>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, idx] of Object.entries(mapping)) {
    out[key] = (row[idx] || '').trim();
  }
  return out;
}

function validateRow(r: Row): string[] {
  const errors: string[] = [];
  for (const f of REQUIRED_FIELDS) {
    if (!r[f]) errors.push(`Missing ${f}`);
  }
  if (r.senderPhone && r.senderPhone.replace(/\D/g, '').length < 11) errors.push('Invalid sender phone');
  if (r.recipientPhone && r.recipientPhone.replace(/\D/g, '').length < 11) errors.push('Invalid recipient phone');
  if (r.weight && (isNaN(Number(r.weight)) || Number(r.weight) <= 0)) errors.push('Weight must be > 0');
  if (r.codAmount && (isNaN(Number(r.codAmount)) || Number(r.codAmount) < 0)) errors.push('COD amount must be >= 0');
  return errors;
}

type AreaResolution = {
  status: string;
  match?: any;
  candidates?: any[];
};

const BULK_RESOLVE_CHUNK = 50;

/** Address hints sent to the resolver so the row's own city/district wins ties. */
function resolutionHints(row: Row): Record<string, string> {
  const hints: Record<string, string> = {};
  if (row.recipientDivision) hints.divisionName = row.recipientDivision;
  if (row.recipientDistrict) hints.districtName = row.recipientDistrict;
  if (row.recipientCity) hints.thanaName = row.recipientCity;
  if (/^\d{4}$/.test(row.recipientPostalCode || '')) hints.postalCode = row.recipientPostalCode;
  return hints;
}

function AreaCell({ resolution, hasManualArea }: { resolution?: AreaResolution; hasManualArea: boolean }) {
  if (hasManualArea) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" /> Area ID supplied
      </span>
    );
  }
  if (!resolution) {
    return <span className="text-xs text-ink-400">—</span>;
  }
  if (resolution.status === 'confident' && resolution.match?.areaId) {
    const unavailable = resolution.match.deliveryAvailable === false;
    return (
      <span className="block max-w-[220px]">
        <span className={cn('flex items-center gap-1 text-xs font-medium', unavailable ? 'text-amber-700' : 'text-emerald-700')}>
          {unavailable ? <AlertCircle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
          {unavailable ? 'Not deliverable' : resolution.match.areaName || resolution.match.breadcrumb}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-ink-500">
          {resolution.match.breadcrumb}
          {resolution.match.postalCode ? ` · ${resolution.match.postalCode}` : ''}
        </span>
      </span>
    );
  }
  if (resolution.status === 'ambiguous') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
        <AlertCircle className="h-3.5 w-3.5" /> {resolution.candidates?.length || 2} matches
      </span>
    );
  }
  return <span className="text-xs text-ink-500">No match</span>;
}

export default function BulkImportPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useAuth((s) => s.user);
  const merchantId = user?.merchantId || '';
  const { data: profile } = useMerchantProfile();
  const bulkCreate = useBulkCreateParcel();
  const fileRef = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [resolutions, setResolutions] = useState<Record<number, AreaResolution>>({});
  const [resolvingRows, setResolvingRows] = useState(false);
  const [resolveError, setResolveError] = useState('');

  // Resolve every imported address into a verified delivery area, in bounded
  // chunks. Imported rows never charge from a display name: the verified area
  // id is what the backend uses for availability and pricing.
  useEffect(() => {
    if (rows.length === 0) {
      setResolutions({});
      setResolvingRows(false);
      setResolveError('');
      return;
    }

    let cancelled = false;
    const pending = rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => !row.recipientAreaId && (row.recipientAddress || '').trim().length >= 5);

    if (pending.length === 0) {
      setResolutions({});
      setResolvingRows(false);
      setResolveError('');
      return;
    }

    const timer = setTimeout(async () => {
      setResolvingRows(true);
      setResolveError('');
      const next: Record<number, AreaResolution> = {};

      try {
        for (let start = 0; start < pending.length; start += BULK_RESOLVE_CHUNK) {
          const chunk = pending.slice(start, start + BULK_RESOLVE_CHUNK);
          const data = await locationsApi.resolveAddressBulk(chunk.map(({ row }) => ({
            address: row.recipientAddress,
            hints: resolutionHints(row),
          })));
          if (cancelled) return;
          (Array.isArray(data) ? data : []).forEach((result: any, offset: number) => {
            const target = chunk[offset];
            if (!target) return;
            next[target.index] = {
              status: result?.status || 'not_found',
              match: result?.match || null,
              candidates: Array.isArray(result?.candidates) ? result.candidates : [],
            };
          });
        }
        if (!cancelled) setResolutions(next);
      } catch {
        if (!cancelled) {
          setResolveError('Could not verify delivery areas automatically. Rows will still be validated by the server.');
        }
      } finally {
        if (!cancelled) setResolvingRows(false);
      }
    }, 600);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [rows]);

  const parsed = useMemo(
    () => rows.map((r, index) => {
      const resolution = resolutions[index];
      const errors = validateRow(r);
      if (resolution?.match && resolution.match.deliveryAvailable === false) {
        errors.push('Delivery not available for detected area');
      }
      return { row: r, errors, resolution };
    }),
    [rows, resolutions],
  );
  const validCount = parsed.filter((p) => p.errors.length === 0).length;
  const verifiedCount = parsed.filter((p) => p.resolution?.status === 'confident' && p.resolution.match?.areaId).length;

  const handleFile = (file: File) => {
    setFileName(file.name);
    serverUpload.reset();
    setRows([]);
    setHeaders([]);
    setResolutions({});
    setResolveError('');
    if (/\.xls$/i.test(file.name)) {
      toast.error('Legacy .xls not supported', 'Open the file in Excel and save it as .xlsx, then upload again.');
      return;
    }
    // XLSX files are parsed server-side (the browser flow only reads CSV).
    // The backend endpoint handles headers, Bangla column names and per-row
    // reporting for both formats.
    if (/\.xlsx$/i.test(file.name)) {
      serverUpload.mutate(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const data = parseCsv(text);
      if (data.length < 2) {
        toast.error('CSV is empty', 'Upload a file with a header row and at least one data row.');
        return;
      }
      const [headerRow, ...body] = data;
      const mapping = buildMapping(headerRow);
      setHeaders(headerRow);
      setResolutions({});
      setResolveError('');
      setRows(body.map((r) => rowToParcel(r, mapping)));
    };
    reader.onerror = () => toast.error('Failed to read file');
    reader.readAsText(file);
  };

  // Server-side import: used for XLSX (and as a fallback for any CSV that
  // should be processed exactly as the server sees it).
  const serverUpload = useMutation({
    mutationFn: (file: File) => parcelsApi.bulkCreateFile(file),
    onSuccess: (result: any) => {
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
      queryClient.invalidateQueries({ queryKey: ['merchants'] });
      const created = Number(result?.created ?? 0);
      const failed = Number(result?.failed ?? 0);
      if (created > 0) {
        toast.success(`${created} parcels created!`, failed > 0 ? `${failed} row(s) were rejected — see details below.` : 'All rows imported.');
      } else {
        toast.error('No parcels created', 'Every row was rejected — see the details below.');
      }
    },
    onError: (err: any) => {
      toast.error('Import failed', err?.response?.data?.message || 'Please try again.');
    },
  });

  const downloadTemplate = async () => {
    try {
      const blob = await parcelsApi.bulkTemplate();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'crosscart-parcel-import-template.xlsx';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success('Excel template downloaded');
    } catch {
      // Older API builds do not have the XLSX template endpoint yet.
      exportToCsv(
        [Object.fromEntries(SAMPLE_ROW.map((v, i) => [TEMPLATE_COLUMNS[i].key, v]))],
        'crosscart-parcel-import-template',
        TEMPLATE_COLUMNS,
      );
      toast.info('CSV template downloaded', 'Your API does not expose the Excel template yet.');
    }
  };

  const handleSubmit = async () => {
    if (!merchantId) {
      toast.error('No merchant account linked', 'Please re-login to continue.');
      return;
    }
    if (validCount === 0) {
      toast.error('No valid rows', 'Fix the errors or upload a valid CSV.');
      return;
    }
    const parcels = parsed
      .filter((p) => p.errors.length === 0)
      .map((p) => {
        // Only a confident match is attached; the server re-verifies it anyway.
        const match = p.resolution?.status === 'confident' && p.resolution.match?.areaId
          ? p.resolution.match
          : null;
        return {
          merchantId,
          senderName: p.row.senderName || profile?.companyName || 'Merchant',
          senderPhone: p.row.senderPhone || profile?.phone || '',
          senderAddress: p.row.senderAddress || profile?.address || '',
          recipientName: p.row.recipientName,
          recipientPhone: p.row.recipientPhone,
          recipientAltPhone: p.row.recipientAltPhone || undefined,
          recipientAddress: p.row.recipientAddress,
          recipientCity: match?.thanaName || p.row.recipientCity,
          recipientDistrict: match?.districtName || p.row.recipientDistrict,
          recipientDivision: match?.divisionName || p.row.recipientDivision,
          recipientPostalCode: match?.postalCode || p.row.recipientPostalCode || undefined,
          recipientAreaId: p.row.recipientAreaId || match?.areaId || undefined,
          recipientThanaId: match?.thanaId || undefined,
          recipientUpazilaId: match?.upazilaId || undefined,
          recipientDistrictId: match?.districtId || undefined,
          recipientDivisionId: match?.divisionId || undefined,
          recipientThana: match?.thanaName || undefined,
          recipientUpazila: match?.upazilaName || undefined,
          recipientArea: match?.areaName || undefined,
          weight: Number(p.row.weight || 0.5),
          packageType: p.row.packageType || undefined,
          contents: p.row.contents || undefined,
          declaredValue: p.row.declaredValue ? Number(p.row.declaredValue) : undefined,
          deliveryCharge: p.row.deliveryCharge ? Number(p.row.deliveryCharge) : undefined,
          codAmount: p.row.codAmount ? Number(p.row.codAmount) : undefined,
          priority: p.row.priority || 'STANDARD',
          deliveryNote: p.row.deliveryNote || undefined,
        };
      });

    try {
      await bulkCreate.mutateAsync(parcels);
      toast.success(`${parcels.length} parcels created!`, 'All valid rows were imported.');
      router.push('/parcels');
    } catch (err: any) {
      toast.error('Import failed', err?.response?.data?.message || 'Please try again.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-brand-600">Parcels</p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Bulk Import Parcels</h1>
        <p className="mt-1 text-sm text-ink-500">Upload an Excel (.xlsx) or CSV file to create multiple parcels at once.</p>
      </div>

      <div className="mp-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink-900">CSV / XLSX File</p>
              <p className="text-xs text-ink-500">
                {fileName ? fileName : 'No file selected'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={downloadTemplate}>
              <Download className="h-4 w-4" /> Excel Template
            </Button>
            <Button size="sm" onClick={() => fileRef.current?.click()} disabled={serverUpload.isPending}>
              {serverUpload.isPending ? 'Uploading…' : <><Upload className="h-4 w-4" /> Choose File</>}
            </Button>
            {fileName && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setRows([]);
                  setHeaders([]);
                  setResolutions({});
                  setResolveError('');
                  setFileName('');
                  serverUpload.reset();
                  if (fileRef.current) fileRef.current.value = '';
                }}
              >
                <X className="h-4 w-4" /> Clear
              </Button>
            )}
          </div>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
        />

        <div className="mt-5 rounded-xl border border-ink-200 bg-ink-50 p-4">
          <p className="text-sm font-medium text-ink-800">How it works</p>
          <ol className="mt-2 list-inside list-decimal space-y-1 text-xs text-ink-600">
            <li>Download the Excel template and fill it with your parcel data (one parcel per row).</li>
            <li>Upload an <span className="font-medium">.xlsx</span> file for server-side import with a per-row report, or a <span className="font-medium">CSV</span> for a client-side preview with automatic delivery-area checks (English and Bangla column names both work, max 500 rows).</li>
            <li>Review the preview or the per-row server report, then finish the import.</li>
          </ol>
        </div>
      </div>

      {serverUpload.data && (
        <div className="mp-card p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-ink-900">Server Import Result</h3>
              <p className="text-xs text-ink-500">
                {Number(serverUpload.data?.created ?? 0)} created · {Number(serverUpload.data?.failed ?? 0)} rejected
              </p>
            </div>
            {Number(serverUpload.data?.created ?? 0) > 0 && (
              <Button size="sm" onClick={() => router.push('/parcels')}>
                View Parcels
              </Button>
            )}
          </div>
          <div className="max-h-64 overflow-y-auto rounded-lg border border-ink-100 divide-y divide-ink-50">
            {(serverUpload.data?.results ?? []).slice(0, 100).map((r: any, i: number) => (
              <div key={i} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                <span className="text-ink-500">Row {r.row ?? i + 2}</span>
                {r.ok ? (
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-600">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {r.trackingNumber ? <span className="font-mono">{r.trackingNumber}</span> : 'Created'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5" /> {r.message || r.reason || 'Rejected'}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {headers.length > 0 && (
        <div className="mp-card p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-ink-900">Preview</h3>
              <p className="text-xs text-ink-500">
                {rows.length} rows · {validCount} valid · {parsed.length - validCount} with errors
                {resolvingRows
                  ? ' · checking delivery areas…'
                  : ` · ${verifiedCount} area${verifiedCount === 1 ? '' : 's'} auto-detected`}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {validCount > 0 && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600">
                  <CheckCircle2 className="h-4 w-4" /> {validCount} ready to import
                </span>
              )}
              <Button size="sm" onClick={handleSubmit} disabled={bulkCreate.isPending || resolvingRows || validCount === 0}>
                {bulkCreate.isPending
                  ? 'Importing...'
                  : resolvingRows
                    ? 'Checking areas...'
                    : `Import ${validCount} Parcel${validCount === 1 ? '' : 's'}`}
              </Button>
            </div>
          </div>

          {resolveError && (
            <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{resolveError}</span>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-ink-200">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-ink-200 bg-ink-50 text-xs uppercase tracking-wider text-ink-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">#</th>
                  <th className="px-4 py-3 font-semibold">Recipient</th>
                  <th className="px-4 py-3 font-semibold">Phone</th>
                  <th className="px-4 py-3 font-semibold">Address</th>
                  <th className="px-4 py-3 font-semibold">District</th>
                  <th className="px-4 py-3 font-semibold">Detected area</th>
                  <th className="px-4 py-3 font-semibold">Weight</th>
                  <th className="px-4 py-3 font-semibold">COD</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {parsed.map((p, i) => (
                  <tr key={i} className={cn('bg-white', p.errors.length > 0 && 'bg-red-50/60')}>
                    <td className="px-4 py-2.5 text-xs text-ink-500">{i + 1}</td>
                    <td className="px-4 py-2.5 font-medium text-ink-900">{p.row.recipientName || '—'}</td>
                    <td className="px-4 py-2.5 text-ink-700">{p.row.recipientPhone || '—'}</td>
                    <td className="px-4 py-2.5 text-ink-700">{p.row.recipientAddress || '—'}</td>
                    <td className="px-4 py-2.5 text-ink-700">{p.row.recipientDistrict || '—'}</td>
                    <td className="px-4 py-2.5 text-ink-700">
                      <AreaCell resolution={p.resolution} hasManualArea={Boolean(p.row.recipientAreaId)} />
                    </td>
                    <td className="px-4 py-2.5 text-ink-700">{p.row.weight || '—'}</td>
                    <td className="px-4 py-2.5 text-ink-700">{p.row.codAmount ? `৳${p.row.codAmount}` : '—'}</td>
                    <td className="px-4 py-2.5">
                      {p.errors.length === 0 ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Ready
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600">
                          <AlertCircle className="h-3.5 w-3.5" />
                          {p.errors[0]}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex justify-end">
            <Button variant="outline" onClick={() => router.push('/parcels')}>
              <ArrowLeft className="h-4 w-4" /> Back to Parcels
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
