import React, { useEffect, useState, useRef } from 'react';
import { Button, Input, Select, Modal, Card, PageHeader, ConfirmDialog, EmptyState, toast, DataTable } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';

const locationColumnHelper = createColumnHelper<any>();
import { locationsApi } from '@crosscart/api-client';
import { exportToCsv } from '@crosscart/utils';
import { Plus, Edit, Trash2, ChevronDown } from 'lucide-react';

const TABS = [
  { value: 'divisions', label: 'Divisions' },
  { value: 'districts', label: 'Districts' },
  { value: 'upazilas', label: 'Upazilas' },
  { value: 'thanas', label: 'Thanas' },
  { value: 'areas', label: 'Areas' },
  { value: 'postalcodes', label: 'Postal Codes' },
];

const PAGE_SIZE_OPTIONS = [20, 50, 100, 250, 500, 1000, 2000, 5000];
const DEFAULT_PAGE_SIZE = 1000;

const th = 'px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide';
const td = 'px-4 py-3 text-sm text-foreground';

function singular(type: string) {
  const map: Record<string, string> = {
    divisions: 'Division',
    districts: 'District',
    upazilas: 'Upazila',
    thanas: 'Thana',
    areas: 'Area',
    postalcodes: 'Postal Code',
  };
  return map[type] || 'Item';
}

function Actions({ onEdit, onDelete, label }: { onEdit: () => void; onDelete: () => void; label: string }) {
  return (
    <div className="flex gap-2">
      <Button size="sm" variant="outline" onClick={onEdit} title={`Edit ${label}`} aria-label={`Edit ${label}`}><Edit className="h-4 w-4" /></Button>
      <Button size="sm" variant="danger" onClick={onDelete} title={`Delete ${label}`} aria-label={`Delete ${label}`}><Trash2 className="h-4 w-4" /></Button>
    </div>
  );
}

const DEFAULT_DIVISION = { name: '', nameBn: '', code: '' };
const DEFAULT_DISTRICT = { divisionId: '', name: '', nameBn: '', code: '' };
const DEFAULT_UPAZILA = { districtId: '', name: '', nameBn: '', code: '' };
const DEFAULT_THANA = { divisionId: '', districtId: '', upazilaId: '', name: '', nameBn: '', code: '' };
const DEFAULT_AREA = { divisionId: '', districtId: '', upazilaId: '', thanaId: '', name: '', nameBn: '', code: '', postalCodes: '' };
const DEFAULT_POSTAL = { code: '', areaId: '', districtId: '', divisionId: '', officeName: '', officeNameBn: '', deliveryType: 'DELIVERY' };

export default function Locations() {
  const [activeTab, setActiveTab] = useState('divisions');
  const [loading, setLoading] = useState(false);

  const [divisions, setDivisions] = useState<any[]>([]);
  const [districts, setDistricts] = useState<any[]>([]);
  const [upazilas, setUpazilas] = useState<any[]>([]);
  const [thanas, setThanas] = useState<any[]>([]);
  const [areas, setAreas] = useState<any[]>([]);
  const [postalCodes, setPostalCodes] = useState<any[]>([]);

  const [menuOpen, setMenuOpen] = useState(false);
  const [dialogType, setDialogType] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ type: string; id: string; label: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [divisionForm, setDivisionForm] = useState(DEFAULT_DIVISION);
  const [districtForm, setDistrictForm] = useState(DEFAULT_DISTRICT);
  const [upazilaForm, setUpazilaForm] = useState({ divisionId: '', ...DEFAULT_UPAZILA });
  const [thanaForm, setThanaForm] = useState(DEFAULT_THANA);
  const [areaForm, setAreaForm] = useState(DEFAULT_AREA);
  const [postalForm, setPostalForm] = useState(DEFAULT_POSTAL);

  const menuRef = useRef<HTMLDivElement>(null);

  const fetchAll = async () => {
    setLoading(true);
    try {
      // One admin endpoint returns the complete hierarchy. The regular list
      // endpoints are capped at 100 rows and were the reason the table stopped
      // at the first page.
      const data = await locationsApi.getAdminHierarchy();
      setDivisions(data?.divisions || []);
      setDistricts(data?.districts || []);
      setUpazilas(data?.upazilas || []);
      setThanas(data?.thanas || []);
      setAreas(data?.areas || []);
      setPostalCodes(data?.postalCodes || []);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load locations');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  // close the plus dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const save = async () => {
    const type = dialogType;
    const id = editItem ? (editItem._id || editItem.id) : null;
    try {
      if (type === 'divisions') {
        if (id) await locationsApi.updateDivision(id, divisionForm);
        else await locationsApi.createDivision(divisionForm);
      } else if (type === 'districts') {
        if (!districtForm.divisionId) { toast.error('Please select a Division first'); return; }
        if (id) await locationsApi.updateDistrict(id, districtForm);
        else await locationsApi.createDistrict(districtForm);
      } else if (type === 'upazilas') {
        if (!upazilaForm.districtId) { toast.error('Please select Division and District first'); return; }
        const payload = { districtId: upazilaForm.districtId, name: upazilaForm.name, nameBn: upazilaForm.nameBn, code: upazilaForm.code };
        if (id) await locationsApi.updateUpazila(id, payload);
        else await locationsApi.createUpazila(payload);
      } else if (type === 'thanas') {
        if (!thanaForm.upazilaId) { toast.error('Please select Division, District and Upazila first'); return; }
        const payload = { upazilaId: thanaForm.upazilaId, name: thanaForm.name, nameBn: thanaForm.nameBn, code: thanaForm.code };
        if (id) await locationsApi.updateThana(id, payload);
        else await locationsApi.createThana(payload);
      } else if (type === 'areas') {
        if (!areaForm.thanaId) { toast.error('Please select Division, District, Upazila and Thana first'); return; }
        const payload = {
          thanaId: areaForm.thanaId,
          name: areaForm.name,
          nameBn: areaForm.nameBn,
          code: areaForm.code,
          postalCodes: areaForm.postalCodes ? areaForm.postalCodes.split(',').map((s: string) => s.trim()).filter(Boolean) : [],
        };
        if (id) await locationsApi.updateArea(id, payload);
        else await locationsApi.createArea(payload);
      } else if (type === 'postalcodes') {
        if (id) await locationsApi.updatePostalCode(id, postalForm);
        else await locationsApi.createPostalCode(postalForm);
      } else {
        return;
      }
      toast.success(id ? 'Updated' : 'Created');
      setDialogOpen(false);
      setDialogType(null);
      setEditItem(null);
      fetchAll();
    } catch (e: any) {
      toast.error(e?.message || 'Failed');
    }
  };

  const resetForms = () => {
    setDivisionForm(DEFAULT_DIVISION);
    setDistrictForm(DEFAULT_DISTRICT);
    setUpazilaForm({ divisionId: '', ...DEFAULT_UPAZILA });
    setThanaForm(DEFAULT_THANA);
    setAreaForm(DEFAULT_AREA);
    setPostalForm(DEFAULT_POSTAL);
  };

  const openAddForType = (type: string) => {
    setEditItem(null);
    resetForms();
    setDialogType(type);
    setActiveTab(type);
    setDialogOpen(true);
    setMenuOpen(false);
  };

  const openEdit = (item: any) => {
    setEditItem(item);
    setDialogType(activeTab);
    if (activeTab === 'divisions') setDivisionForm({ name: item.name || '', nameBn: item.nameBn || '', code: item.code || '' });
    if (activeTab === 'districts') setDistrictForm({ divisionId: item.divisionId || '', name: item.name || '', nameBn: item.nameBn || '', code: item.code || '' });
    if (activeTab === 'upazilas') {
      const parent = districts.find((d: any) => (d._id || d.id) === item.districtId);
      setUpazilaForm({ divisionId: parent?.divisionId || '', districtId: item.districtId || '', name: item.name || '', nameBn: item.nameBn || '', code: item.code || '' });
    }
    if (activeTab === 'thanas') {
      const parent = upazilas.find((u: any) => (u._id || u.id) === item.upazilaId);
      const parentDist = parent ? districts.find((d: any) => (d._id || d.id) === parent.districtId) : null;
      setThanaForm({
        divisionId: parentDist?.divisionId || '',
        districtId: parent?.districtId || '',
        upazilaId: item.upazilaId || '',
        name: item.name || '',
        nameBn: item.nameBn || '',
        code: item.code || '',
      });
    }
    if (activeTab === 'areas') {
      const parent = thanas.find((t: any) => (t._id || t.id) === item.thanaId);
      const parentUpa = parent ? upazilas.find((u: any) => (u._id || u.id) === parent.upazilaId) : null;
      const parentDist = parentUpa ? districts.find((d: any) => (d._id || d.id) === parentUpa.districtId) : null;
      setAreaForm({
        divisionId: parentDist?.divisionId || '',
        districtId: parentUpa?.districtId || '',
        upazilaId: parent?.upazilaId || '',
        thanaId: item.thanaId || '',
        name: item.name || '',
        nameBn: item.nameBn || '',
        code: item.code || '',
        postalCodes: Array.isArray(item.postalCodes) ? item.postalCodes.join(', ') : '',
      });
    }
    if (activeTab === 'postalcodes') setPostalForm({
      code: item.code || '',
      areaId: item.areaId || '',
      districtId: item.districtId || '',
      divisionId: item.divisionId || '',
      officeName: item.officeName || '',
      officeNameBn: item.officeNameBn || '',
      deliveryType: item.deliveryType || 'DELIVERY',
    });
    setDialogOpen(true);
  };

  const handleDelete = (type: string, id: string, label: string) => {
    setDeleteTarget({ type, id, label });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const { type, id } = deleteTarget;
    setDeleting(true);
    try {
      if (type === 'division') await locationsApi.deleteDivision(id);
      if (type === 'district') await locationsApi.deleteDistrict(id);
      if (type === 'upazila') await locationsApi.deleteUpazila(id);
      if (type === 'thana') await locationsApi.deleteThana(id);
      if (type === 'area') await locationsApi.deleteArea(id);
      if (type === 'postal') await locationsApi.deletePostalCode(id);
      toast.success('Deleted');
      setDeleteTarget(null);
      fetchAll();
    } catch (e: any) {
      toast.error(e?.message || 'Failed');
    } finally {
      setDeleting(false);
    }
  };

  // cascading option lists
  const districtOptsForUpazila = districts.filter((d: any) => d.divisionId === (upazilaForm as any).divisionId);
  const distOptsForThana = districts.filter((d: any) => d.divisionId === thanaForm.divisionId);
  const upaOptsForThana = upazilas.filter((u: any) => u.districtId === thanaForm.districtId);
  const distOptsForArea = districts.filter((d: any) => d.divisionId === (areaForm as any).divisionId);
  const upaOptsForArea = upazilas.filter((u: any) => u.districtId === (areaForm as any).districtId);
  const thanaOptsForArea = thanas.filter((t: any) => t.upazilaId === (areaForm as any).upazilaId);
  const areaOptsForPostal = areas.filter((a: any) => {
    if (!postalForm.districtId) return false;
    const t = thanas.find((x: any) => (x._id || x.id) === a.thanaId);
    const u = t ? upazilas.find((y: any) => (y._id || y.id) === t.upazilaId) : null;
    return u ? u.districtId === postalForm.districtId : false;
  });

  const renderForm = () => {
    if (dialogType === 'divisions') {
      return (
        <div className="space-y-4">
          <div>
            <Input label="Name (English)" value={divisionForm.name} onChange={(e) => setDivisionForm({ ...divisionForm, name: e.target.value })} />
          </div>
          <div>
            <Input label="Name (Bangla)" value={divisionForm.nameBn} onChange={(e) => setDivisionForm({ ...divisionForm, nameBn: e.target.value })} />
          </div>
          <div>
            <Input label="Code" value={divisionForm.code} onChange={(e) => setDivisionForm({ ...divisionForm, code: e.target.value })} />
          </div>
        </div>
      );
    }
    if (dialogType === 'districts') {
      return (
        <div className="space-y-4">
          <Select
            label="Division (required)"
            value={districtForm.divisionId}
            onChange={(e) => setDistrictForm({ ...districtForm, divisionId: e.target.value })}
            options={divisions.map((d: any) => ({ value: d._id || d.id, label: d.name }))}
            placeholder="Select division"
          />
          <div>
            <Input label="Name (English)" value={districtForm.name} onChange={(e) => setDistrictForm({ ...districtForm, name: e.target.value })} />
          </div>
          <div>
            <Input label="Name (Bangla)" value={districtForm.nameBn} onChange={(e) => setDistrictForm({ ...districtForm, nameBn: e.target.value })} />
          </div>
          <div>
            <Input label="Code" value={districtForm.code} onChange={(e) => setDistrictForm({ ...districtForm, code: e.target.value })} />
          </div>
        </div>
      );
    }
    if (dialogType === 'upazilas') {
      return (
        <div className="space-y-4">
          <Select
            label="1. Division (required)"
            value={(upazilaForm as any).divisionId}
            onChange={(e) => { const div = e.target.value; setUpazilaForm({ ...upazilaForm, divisionId: div, districtId: '' }); }}
            options={divisions.map((d: any) => ({ value: d._id || d.id, label: d.name }))}
            placeholder="Select division"
          />
          <Select
            label="2. District (required)"
            value={upazilaForm.districtId}
            onChange={(e) => setUpazilaForm({ ...upazilaForm, districtId: e.target.value })}
            options={districtOptsForUpazila.map((d: any) => ({ value: d._id || d.id, label: d.name }))}
            placeholder={(upazilaForm as any).divisionId ? 'Select district' : 'Select division first'}
            disabled={!(upazilaForm as any).divisionId}
          />
          <div>
            <Input label="3. Upazila Name (English)" value={upazilaForm.name} onChange={(e) => setUpazilaForm({ ...upazilaForm, name: e.target.value })} />
          </div>
          <div>
            <Input label="Name (Bangla)" value={upazilaForm.nameBn} onChange={(e) => setUpazilaForm({ ...upazilaForm, nameBn: e.target.value })} />
          </div>
          <div>
            <Input label="Code" value={upazilaForm.code} onChange={(e) => setUpazilaForm({ ...upazilaForm, code: e.target.value })} />
          </div>
        </div>
      );
    }
    if (dialogType === 'thanas') {
      return (
        <div className="space-y-4">
          <Select
            label="1. Division (required)"
            value={thanaForm.divisionId}
            onChange={(e) => { const div = e.target.value; setThanaForm({ ...thanaForm, divisionId: div, districtId: '', upazilaId: '' }); }}
            options={divisions.map((d: any) => ({ value: d._id || d.id, label: d.name }))}
            placeholder="Select division"
          />
          <Select
            label="2. District (required)"
            value={thanaForm.districtId}
            onChange={(e) => { const dist = e.target.value; setThanaForm({ ...thanaForm, districtId: dist, upazilaId: '' }); }}
            options={distOptsForThana.map((d: any) => ({ value: d._id || d.id, label: d.name }))}
            placeholder={thanaForm.divisionId ? 'Select district' : 'Select division first'}
            disabled={!thanaForm.divisionId}
          />
          <Select
            label="3. Upazila (required)"
            value={thanaForm.upazilaId}
            onChange={(e) => setThanaForm({ ...thanaForm, upazilaId: e.target.value })}
            options={upaOptsForThana.map((u: any) => ({ value: u._id || u.id, label: u.name }))}
            placeholder={thanaForm.districtId ? 'Select upazila' : 'Select district first'}
            disabled={!thanaForm.districtId}
          />
          <div>
            <Input label="4. Thana Name (English)" value={thanaForm.name} onChange={(e) => setThanaForm({ ...thanaForm, name: e.target.value })} />
          </div>
          <div>
            <Input label="Name (Bangla)" value={thanaForm.nameBn} onChange={(e) => setThanaForm({ ...thanaForm, nameBn: e.target.value })} />
          </div>
          <div>
            <Input label="Code" value={thanaForm.code} onChange={(e) => setThanaForm({ ...thanaForm, code: e.target.value })} />
          </div>
        </div>
      );
    }
    if (dialogType === 'areas') {
      return (
        <div className="space-y-4">
          <Select
            label="1. Division (required)"
            value={(areaForm as any).divisionId}
            onChange={(e) => { const div = e.target.value; setAreaForm({ ...areaForm, divisionId: div, districtId: '', upazilaId: '', thanaId: '' }); }}
            options={divisions.map((d: any) => ({ value: d._id || d.id, label: d.name }))}
            placeholder="Select division"
          />
          <Select
            label="2. District (required)"
            value={(areaForm as any).districtId}
            onChange={(e) => { const dist = e.target.value; setAreaForm({ ...areaForm, districtId: dist, upazilaId: '', thanaId: '' }); }}
            options={distOptsForArea.map((d: any) => ({ value: d._id || d.id, label: d.name }))}
            placeholder={(areaForm as any).divisionId ? 'Select district' : 'Select division first'}
            disabled={!(areaForm as any).divisionId}
          />
          <Select
            label="3. Upazila (required)"
            value={(areaForm as any).upazilaId}
            onChange={(e) => { const upa = e.target.value; setAreaForm({ ...areaForm, upazilaId: upa, thanaId: '' }); }}
            options={upaOptsForArea.map((u: any) => ({ value: u._id || u.id, label: u.name }))}
            placeholder={(areaForm as any).districtId ? 'Select upazila' : 'Select district first'}
            disabled={!(areaForm as any).districtId}
          />
          <Select
            label="4. Thana (required)"
            value={areaForm.thanaId}
            onChange={(e) => setAreaForm({ ...areaForm, thanaId: e.target.value })}
            options={thanaOptsForArea.map((t: any) => ({ value: t._id || t.id, label: t.name }))}
            placeholder={(areaForm as any).upazilaId ? 'Select thana' : 'Select upazila first'}
            disabled={!(areaForm as any).upazilaId}
          />
          <div>
            <Input label="5. Area Name (English)" value={areaForm.name} onChange={(e) => setAreaForm({ ...areaForm, name: e.target.value })} />
          </div>
          <div>
            <Input label="Name (Bangla)" value={areaForm.nameBn} onChange={(e) => setAreaForm({ ...areaForm, nameBn: e.target.value })} />
          </div>
          <div>
            <Input label="Code" value={areaForm.code} onChange={(e) => setAreaForm({ ...areaForm, code: e.target.value })} />
          </div>
          <div>
            <Input label="Postal Codes (comma separated)" value={areaForm.postalCodes} onChange={(e) => setAreaForm({ ...areaForm, postalCodes: e.target.value })} />
          </div>
        </div>
      );
    }
    if (dialogType === 'postalcodes') {
      return (
        <div className="space-y-4">
          <div>
            <Input label="Postal Code" value={postalForm.code} onChange={(e) => setPostalForm({ ...postalForm, code: e.target.value })} />
          </div>
          <div>
            <Input label="Office Name (English)" value={postalForm.officeName} onChange={(e) => setPostalForm({ ...postalForm, officeName: e.target.value })} />
          </div>
          <div>
            <Input label="Office Name (Bangla)" value={postalForm.officeNameBn} onChange={(e) => setPostalForm({ ...postalForm, officeNameBn: e.target.value })} />
          </div>
          <Select
            label="Division"
            value={postalForm.divisionId}
            onChange={(e) => { const div = e.target.value; setPostalForm({ ...postalForm, divisionId: div, districtId: '', areaId: '' }); }}
            options={divisions.map((d: any) => ({ value: d._id || d.id, label: d.name }))}
            placeholder="Select division"
          />
          <Select
            label="District"
            value={postalForm.districtId}
            onChange={(e) => { const dist = e.target.value; setPostalForm({ ...postalForm, districtId: dist, areaId: '' }); }}
            options={districts.filter((d: any) => d.divisionId === postalForm.divisionId).map((d: any) => ({ value: d._id || d.id, label: d.name }))}
            placeholder={postalForm.divisionId ? 'Select district' : 'Select division first'}
            disabled={!postalForm.divisionId}
          />
          <Select
            label="Area"
            value={postalForm.areaId}
            onChange={(e) => setPostalForm({ ...postalForm, areaId: e.target.value })}
            options={areaOptsForPostal.map((a: any) => ({ value: a._id || a.id, label: a.name }))}
            placeholder={postalForm.districtId ? 'Select area' : 'Select district first'}
            disabled={!postalForm.districtId}
          />
          <Select
            label="Delivery Type"
            value={postalForm.deliveryType}
            onChange={(e) => setPostalForm({ ...postalForm, deliveryType: e.target.value })}
            options={[
              { value: 'DELIVERY', label: 'DELIVERY' },
              { value: 'NON_DELIVERY', label: 'NON_DELIVERY' },
            ]}
          />
        </div>
      );
    }
    return null;
  };

  const tableDef = (): { rows: any[]; headers: string[]; cells: (item: any) => React.ReactNode[]; deleteType: string } => {
    const divisionName = (id: string) => divisions.find((x: any) => (x._id || x.id) === id)?.name || '-';
    const districtName = (id: string) => districts.find((d: any) => (d._id || d.id) === id)?.name || '-';
    const upazilaName = (id: string) => upazilas.find((u: any) => (u._id || u.id) === id)?.name || '-';

    switch (activeTab) {
      case 'divisions':
        return {
          rows: divisions,
          headers: ['Name', 'Name (Bn)', 'Code', 'Actions'],
          cells: (d) => [d.name, d.nameBn, d.code],
          deleteType: 'division',
        };
      case 'districts':
        return {
          rows: districts,
          headers: ['Name', 'Name (Bn)', 'Code', 'Division', 'Actions'],
          cells: (d) => [d.name, d.nameBn, d.code, divisionName(d.divisionId)],
          deleteType: 'district',
        };
      case 'upazilas':
        return {
          rows: upazilas,
          headers: ['Name', 'Name (Bn)', 'Code', 'District', 'Actions'],
          cells: (u) => [u.name, u.nameBn, u.code, districtName(u.districtId)],
          deleteType: 'upazila',
        };
      case 'thanas':
        return {
          rows: thanas,
          headers: ['Name', 'Name (Bn)', 'Code', 'Upazila', 'Actions'],
          cells: (t) => [t.name, t.nameBn, t.code, upazilaName(t.upazilaId)],
          deleteType: 'thana',
        };
      case 'areas':
        return {
          rows: areas,
          headers: ['Name', 'Name (Bn)', 'Code', 'Postal Codes', 'Actions'],
          cells: (a) => [a.name, a.nameBn, a.code, Array.isArray(a.postalCodes) ? a.postalCodes.join(', ') : '-'],
          deleteType: 'area',
        };
      default:
        return {
          rows: postalCodes,
          headers: ['Code', 'Office Name', 'Type', 'Actions'],
          cells: (p) => [p.code, p.officeName, p.deliveryType],
          deleteType: 'postal',
        };
    }
  };

  const renderTable = () => {
    const { rows, headers, cells, deleteType } = tableDef();
    if (rows.length === 0) {
      return (
        <EmptyState
          title={`No ${singular(activeTab).toLowerCase()}s yet`}
          description={`Add your first ${singular(activeTab).toLowerCase()} using the New button above.`}
        />
      );
    }
    const dataColumns = headers.map((h, i) =>
      locationColumnHelper.accessor(() => null, {
        id: `col-${i}`,
        header: h,
        cell: ({ row }) => cells(row.original)[i] || '—',
      }),
    );
    const actionColumn = locationColumnHelper.display({
      id: 'actions',
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => {
        const item: any = row.original;
        const id = item._id || item.id;
        const label = item.name || item.code || item.officeName || singular(activeTab);
        return (
          <Actions
            label={String(label)}
            onEdit={() => openEdit(item)}
            onDelete={() => handleDelete(deleteType, id, String(label))}
          />
        );
      },
    });

    const exportColumns = headers.map((header, index) => ({
      key: `col${index}` as const,
      label: header,
    }));
    const exportData = rows.map((row) => {
      const values = cells(row);
      const record: Record<string, any> = {};
      headers.forEach((_, index) => {
        record[`col${index}`] = values[index] ?? '';
      });
      return record;
    });

    return (
      <DataTable
        columns={[...dataColumns, actionColumn]}
        data={rows}
        pageSize={Math.max(20, Math.min(rows.length || DEFAULT_PAGE_SIZE, 2000))}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        itemLabel={`${singular(activeTab).toLowerCase()}s`}
        searchable
        searchPlaceholder={`Search ${singular(activeTab).toLowerCase()}s…`}
        exportable
        onExport={() => exportToCsv(exportData, `${activeTab}-locations`, exportColumns)}
      />
    );
  };

  const tabCounts: Record<string, number> = {
    divisions: divisions.length,
    districts: districts.length,
    upazilas: upazilas.length,
    thanas: thanas.length,
    areas: areas.length,
    postalcodes: postalCodes.length,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Location Management"
        subtitle="Manage divisions, districts, upazilas, areas and postal codes"
        actions={
          <div className="relative" ref={menuRef}>
            <Button onClick={() => setMenuOpen(!menuOpen)}>
              <Plus className="h-4 w-4" />
              New
              <ChevronDown className="h-4 w-4 ml-1" />
            </Button>

            {menuOpen && (
              <div className="absolute right-0 z-50 mt-2 w-52 rounded-xl border border-border bg-card shadow-card-hover py-1">
                {TABS.map((t) => (
                  <button
                    key={t.value}
                    onClick={() => openAddForType(t.value)}
                    className="w-full text-left px-4 py-2.5 text-sm text-foreground hover:bg-accent flex items-center gap-2"
                  >
                    <Plus className="h-4 w-4 text-primary" />
                    Add {t.label.replace(/s$/, '')}
                  </button>
                ))}
              </div>
            )}
          </div>
        }
      />

      {/* List tabs (view only) */}
      <Card padding={false}>
        <div className="flex flex-wrap gap-1 border-b border-border p-2">
          {TABS.map((t) => (
            <button
              key={t.value}
              onClick={() => setActiveTab(t.value)}
              className={`px-3 py-2 text-sm font-medium rounded-lg transition-colors ${activeTab === t.value ? 'bg-soft-green text-primary' : 'text-muted-foreground hover:text-foreground hover:bg-accent'}`}
            >
              {t.label}
              <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] ${
                activeTab === t.value ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
              }`}>
                {tabCounts[t.value] ?? 0}
              </span>
            </button>
          ))}
        </div>
        <div className="p-4">
          <div className="overflow-x-auto">
            {loading ? <p className="text-sm text-muted-foreground py-6 text-center">Loading…</p> : renderTable()}
          </div>
        </div>
      </Card>

      {/* Add / Edit modal with cascading selects */}
      <Modal
        open={dialogOpen}
        onClose={() => { setDialogOpen(false); setDialogType(null); setEditItem(null); }}
        title={`${editItem ? 'Edit' : 'Add'} ${singular(dialogType || '')}`}
      >
        {renderForm()}
        {dialogType && (
          <Button onClick={save} className="mt-4 w-full">{editItem ? 'Update' : `Add ${singular(dialogType)}`}</Button>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete location"
        message={`Are you sure you want to delete "${deleteTarget?.label || ''}"? This action cannot be undone.`}
        variant="danger"
        confirmLabel="Delete"
        isLoading={deleting}
      />
    </div>
  );
}
