'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  branchesApi,
  employeesApi,
  organizationsApi,
  payrollApi,
} from '@crosscart/api-client';
import { PageHeader } from '../components/page-header';
import { Tabs, TabList, Tab, TabPanel } from '../primitives/tabs';
import { Card } from '../primitives/card';
import { Button } from '../primitives/button';
import { Input } from '../primitives/input';
import { Select } from '../primitives/select';
import { Modal } from '../primitives/modal';
import { toast } from '../feedback/toast';
import { errMsg, fmtDate, FormRow, IdSelect, Kpi, money, SimpleTable, StatusPill } from './helpers';

const EMPLOYEE_TYPES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'];
const EMPLOYEE_STATUSES = ['ACTIVE', 'ON_LEAVE', 'SUSPENDED', 'TERMINATED', 'ARCHIVED'];

function EmployeeDetail({ employee, branches, onClose }: { employee: any; branches: any[]; onClose: () => void }) {
  const qc = useQueryClient();
  const id = employee.id;
  const [doc, setDoc] = useState({ title: '', type: 'NID', url: '' });
  const [branchId, setBranchId] = useState('');
  const docsQuery = useQuery({ queryKey: ['enterprise', 'employee-docs', id], queryFn: () => employeesApi.documents(id) });
  const branchesQuery = useQuery({ queryKey: ['enterprise', 'employee-branches', id], queryFn: () => employeesApi.branches(id) });
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'employee-docs', id] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'employee-branches', id] }),
  ]);
  const addDoc = async () => {
    if (!doc.title || !doc.url) return toast.error('Title and URL are required');
    try { await employeesApi.addDocument(id, doc); toast.success('Document added'); setDoc({ title: '', type: 'NID', url: '' }); await refresh(); } catch (e) { toast.error(errMsg(e)); }
  };
  const assignBranch = async () => {
    if (!branchId) return toast.error('Select a branch');
    try { await employeesApi.assignBranch(id, branchId); toast.success('Branch assigned'); setBranchId(''); await refresh(); } catch (e) { toast.error(errMsg(e)); }
  };
  const removeBranch = async (bid: string) => {
    try { await employeesApi.removeBranch(id, bid); toast.success('Branch removed'); await refresh(); } catch (e) { toast.error(errMsg(e)); }
  };
  const assignedIds = new Set((branchesQuery.data?.branchIds || []).map(String));
  const available = branches.filter((b) => !assignedIds.has(String(b.id)));
  return (
    <Modal open onClose={onClose} title={employee.fullName} description={`${employee.employeeCode} · ${employee.designation}`} size="lg">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Kpi label="Status" value={<StatusPill status={employee.status} />} />
          <Kpi label="Department" value={employee.department || '—'} />
          <Kpi label="Salary" value={money(employee.salary)} />
          <Kpi label="Joined" value={fmtDate(employee.joiningDate)} />
        </div>
        <Card>
          <h3 className="mb-2 text-sm font-semibold">Documents</h3>
          <div className="space-y-1.5 text-sm">
            {(docsQuery.data?.documents || []).map((d: any, idx: number) => (
              <div key={idx} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-2.5 py-1.5">
                <div><p className="text-xs font-medium">{d.title}</p><p className="text-[11px] text-muted-foreground">{d.type} · {fmtDate(d.uploadedAt)}</p></div>
                <a className="text-xs text-primary underline" href={d.url} target="_blank" rel="noreferrer">Open</a>
              </div>
            ))}
            {!docsQuery.data?.documents?.length && <p className="text-muted-foreground">No documents.</p>}
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Input label="Title" value={doc.title} onChange={(e) => setDoc({ ...doc, title: e.target.value })} />
            <Select label="Type" value={doc.type} options={['NID', 'LICENSE', 'CONTRACT', 'CERTIFICATE', 'OTHER'].map((t) => ({ value: t, label: t }))} onChange={(e) => setDoc({ ...doc, type: e.target.value })} />
            <Input label="URL" value={doc.url} onChange={(e) => setDoc({ ...doc, url: e.target.value })} placeholder="https://..." />
          </div>
          <div className="mt-2 flex justify-end"><Button size="sm" onClick={addDoc}>Add document</Button></div>
        </Card>
        <Card>
          <h3 className="mb-2 text-sm font-semibold">Assigned branches</h3>
          <div className="flex flex-wrap gap-1.5">
            {(branchesQuery.data?.branches || []).map((b: any) => (
              <span key={b.id} className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs">
                {b.name} ({b.code})
                <button className="text-destructive" onClick={() => removeBranch(b.id)} aria-label="Remove branch">×</button>
              </span>
            ))}
            {!branchesQuery.data?.branches?.length && <p className="text-sm text-muted-foreground">No branches assigned.</p>}
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="min-w-[200px] flex-1"><IdSelect label="Assign branch" value={branchId} onChange={setBranchId} options={available.map((b) => ({ value: String(b.id), label: `${b.name} (${b.code})` }))} placeholder="Select branch" /></div>
            <Button size="sm" onClick={assignBranch}>Assign</Button>
          </div>
        </Card>
      </div>
    </Modal>
  );
}

function EmployeesTab() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const [form, setForm] = useState<any>({ employeeCode: '', fullName: '', phone: '', email: '', designation: '', department: 'Operations', employmentType: 'FULL_TIME', organizationId: '', franchiseId: '', branchId: '', hubId: '', salary: '', joiningDate: new Date().toISOString().slice(0, 10), address: '' });

  const listQuery = useQuery({ queryKey: ['enterprise', 'employees', search], queryFn: () => employeesApi.list({ limit: 100, search: search || undefined }) });
  const branchesQuery = useQuery({ queryKey: ['enterprise', 'branches'], queryFn: () => branchesApi.list({ limit: 100 }) });
  const orgsQuery = useQuery({ queryKey: ['enterprise', 'organizations'], queryFn: () => organizationsApi.list({ limit: 100 }) });
  const branches = branchesQuery.data?.data || [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['enterprise', 'employees'] });

  const openCreate = () => { setEditing(null); setForm({ employeeCode: '', fullName: '', phone: '', email: '', designation: '', department: 'Operations', employmentType: 'FULL_TIME', organizationId: '', franchiseId: '', branchId: '', hubId: '', salary: '', joiningDate: new Date().toISOString().slice(0, 10), address: '' }); setShowForm(true); };
  const openEdit = (e: any) => {
    setEditing(e);
    setForm({ employeeCode: e.employeeCode || '', fullName: e.fullName || '', phone: e.phone || '', email: e.email || '', designation: e.designation || '', department: e.department || '', employmentType: e.employmentType || 'FULL_TIME', organizationId: e.organizationId || '', franchiseId: e.franchiseId || '', branchId: e.branchId || '', hubId: e.hubId || '', salary: e.salary != null ? String(e.salary) : '', joiningDate: e.joiningDate ? String(e.joiningDate).slice(0, 10) : '', address: e.address || '' });
    setShowForm(true);
  };
  const save = async () => {
    if (!form.employeeCode || !form.fullName || !form.phone || !form.designation) return toast.error('Code, name, phone and designation are required');
    try {
      const payload: any = { ...form, salary: Number(form.salary) || 0, joiningDate: form.joiningDate ? new Date(form.joiningDate).toISOString() : undefined };
      for (const key of ['organizationId', 'franchiseId', 'branchId', 'hubId']) if (!payload[key]) delete payload[key];
      if (editing) await employeesApi.update(editing.id, payload);
      else await employeesApi.create(payload);
      toast.success(editing ? 'Employee updated' : 'Employee created');
      setShowForm(false); await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const archive = async (e: any) => { try { await employeesApi.archive(e.id); toast.success('Employee archived'); await refresh(); } catch (err) { toast.error(errMsg(err)); } };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Input aria-label="Search employees" placeholder="Search name, code, phone…" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-sm" />
        <Button onClick={openCreate}>New Employee</Button>
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={listQuery.data?.data || []}
          isLoading={listQuery.isLoading}
          onRowClick={(e) => setDetail(e)}
          columns={[
            { key: 'fullName', label: 'Employee', render: (e) => <div><p className="font-medium">{e.fullName}</p><p className="font-mono text-xs text-muted-foreground">{e.employeeCode}</p></div> },
            { key: 'designation', label: 'Designation', render: (e) => <div><p>{e.designation}</p><p className="text-xs text-muted-foreground">{e.department || ''}</p></div> },
            { key: 'phone', label: 'Contact', render: (e) => <div className="text-xs"><p>{e.phone}</p><p className="text-muted-foreground">{e.email || ''}</p></div> },
            { key: 'salary', label: 'Salary', render: (e) => money(e.salary) },
            { key: 'status', label: 'Status', render: (e) => <StatusPill status={e.status} /> },
          ]}
          actions={(e) => (
            <>
              <Button size="xs" variant="outline" onClick={() => setDetail(e)}>Manage</Button>
              <Button size="xs" variant="ghost" onClick={() => openEdit(e)}>Edit</Button>
              {e.status !== 'ARCHIVED' && <Button size="xs" variant="danger" onClick={() => archive(e)}>Archive</Button>}
            </>
          )}
        />
      </Card>
      <Modal open={showForm} onClose={() => setShowForm(false)} title={editing ? 'Edit Employee' : 'New Employee'} size="lg" footer={<><Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button><Button onClick={save}>Save</Button></>}>
        <div className="space-y-3">
          <FormRow cols={3}>
            <Input label="Employee code" value={form.employeeCode} disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, employeeCode: e.target.value.toUpperCase() })} />
            <Input label="Full name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </FormRow>
          <FormRow cols={3}>
            <Input label="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label="Designation" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
            <Input label="Department" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
          </FormRow>
          <FormRow cols={3}>
            <Select label="Employment type" value={form.employmentType} options={EMPLOYEE_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))} onChange={(e) => setForm({ ...form, employmentType: e.target.value })} />
            <Input label="Salary" type="number" value={form.salary} onChange={(e) => setForm({ ...form, salary: e.target.value })} />
            <Input label="Joining date" type="date" value={form.joiningDate} onChange={(e) => setForm({ ...form, joiningDate: e.target.value })} />
          </FormRow>
          <FormRow cols={3}>
            <IdSelect label="Organization" value={form.organizationId} onChange={(v) => setForm({ ...form, organizationId: v })} options={(orgsQuery.data?.data || []).map((o: any) => ({ value: String(o.id), label: o.name }))} placeholder="Optional" />
            <IdSelect label="Branch" value={form.branchId} onChange={(v) => setForm({ ...form, branchId: v })} options={branches.map((b: any) => ({ value: String(b.id), label: `${b.name} (${b.code})` }))} placeholder="Optional" />
            <Input label="Hub ID" value={form.hubId} onChange={(e) => setForm({ ...form, hubId: e.target.value })} placeholder="Optional" />
          </FormRow>
          <Input label="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </div>
      </Modal>
      {detail && <EmployeeDetail employee={detail} branches={branches} onClose={() => setDetail(null)} />}
    </div>
  );
}

function PayrollTab() {
  const qc = useQueryClient();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [status, setStatus] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ employeeId: '', month: new Date().toISOString().slice(0, 7), basicSalary: '', allowances: '', bonus: '', overtime: '', deductions: '', notes: '' });

  const listQuery = useQuery({ queryKey: ['enterprise', 'payroll', month, status], queryFn: () => payrollApi.list({ limit: 100, month: month || undefined, status: status || undefined }) });
  const employeesQuery = useQuery({ queryKey: ['enterprise', 'employees'], queryFn: () => employeesApi.list({ limit: 200, status: 'ACTIVE' }) });
  const employees = employeesQuery.data?.data || [];
  const rows = listQuery.data?.data || [];
  const summary = listQuery.data?.summary || {};
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'payroll'] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'employees'] }),
  ]);
  const run = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast.success(msg); await refresh(); } catch (e) { toast.error(errMsg(e)); } };
  const generate = async () => {
    if (!form.month) return toast.error('Month is required');
    try {
      await payrollApi.generate({
        employeeId: form.employeeId || undefined, month: form.month,
        ...(form.basicSalary !== '' ? { basicSalary: Number(form.basicSalary) } : {}),
        allowances: Number(form.allowances) || 0, bonus: Number(form.bonus) || 0,
        overtime: Number(form.overtime) || 0, deductions: Number(form.deductions) || 0, notes: form.notes || undefined,
      });
      toast.success(form.employeeId ? 'Payroll generated' : 'Payroll batch generated');
      setShowForm(false); await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="Pending" value={summary.PENDING?.count ?? 0} hint={money(summary.PENDING?.total)} />
        <Kpi label="Approved" value={summary.APPROVED?.count ?? 0} hint={money(summary.APPROVED?.total)} />
        <Kpi label="Paid" value={summary.PAID?.count ?? 0} hint={money(summary.PAID?.total)} />
        <Kpi label="Employees" value={employees.length} />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <Input label="Month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All statuses" options={['PENDING', 'APPROVED', 'PAID', 'CANCELLED'].map((s) => ({ value: s, label: s }))} />
        </div>
        <Button onClick={() => setShowForm(true)}>Generate Payroll</Button>
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={rows}
          isLoading={listQuery.isLoading}
          columns={[
            { key: 'payrollNumber', label: 'Payroll', render: (p) => <div><p className="font-mono text-xs">{p.payrollNumber}</p><p className="text-[11px] text-muted-foreground">{p.month}</p></div> },
            { key: 'employee', label: 'Employee', render: (p) => { const e = employees.find((x: any) => String(x.id) === String(p.employeeId)); return e ? <div><p className="font-medium">{e.fullName}</p><p className="text-xs text-muted-foreground">{e.employeeCode}</p></div> : p.employeeId; } },
            { key: 'basicSalary', label: 'Basic', render: (p) => money(p.basicSalary) },
            { key: 'allowances', label: 'Allowances / bonus', render: (p) => money((Number(p.allowances || 0) + Number(p.bonus || 0) + Number(p.overtime || 0))) },
            { key: 'deductions', label: 'Deductions', render: (p) => money(p.deductions) },
            { key: 'netPayable', label: 'Net payable', render: (p) => <span className="font-semibold">{money(p.netPayable)}</span> },
            { key: 'status', label: 'Status', render: (p) => <StatusPill status={p.status} /> },
          ]}
          actions={(p) => (
            <>
              {p.status === 'PENDING' && <Button size="xs" onClick={() => run(() => payrollApi.approve(p.id), 'Payroll approved')}>Approve</Button>}
              {p.status === 'APPROVED' && <Button size="xs" variant="success" onClick={() => run(() => payrollApi.pay(p.id, { paymentMethod: 'BANK_TRANSFER' }), 'Payroll paid')}>Pay</Button>}
            </>
          )}
        />
      </Card>
      <Modal open={showForm} onClose={() => setShowForm(false)} title="Generate Payroll" size="lg" footer={<><Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button><Button onClick={generate}>Generate</Button></>}>
        <div className="space-y-3">
          <FormRow>
            <IdSelect label="Employee (blank = all active employees)" value={form.employeeId} onChange={(v) => setForm({ ...form, employeeId: v })} options={employees.map((e: any) => ({ value: String(e.id), label: `${e.fullName} (${e.employeeCode})` }))} placeholder="All active employees" />
            <Input label="Month" type="month" value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} />
          </FormRow>
          <FormRow cols={3}>
            <Input label="Basic salary (blank = employee salary)" type="number" value={form.basicSalary} onChange={(e) => setForm({ ...form, basicSalary: e.target.value })} />
            <Input label="Allowances" type="number" value={form.allowances} onChange={(e) => setForm({ ...form, allowances: e.target.value })} />
            <Input label="Bonus" type="number" value={form.bonus} onChange={(e) => setForm({ ...form, bonus: e.target.value })} />
            <Input label="Overtime" type="number" value={form.overtime} onChange={(e) => setForm({ ...form, overtime: e.target.value })} />
            <Input label="Deductions" type="number" value={form.deductions} onChange={(e) => setForm({ ...form, deductions: e.target.value })} />
            <Input label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </FormRow>
        </div>
      </Modal>
    </div>
  );
}

export function WorkforcePage({ initialTab = 'employees' }: { initialTab?: 'employees' | 'payroll' }) {
  const [tab, setTab] = useState(initialTab);
  return (
    <div>
      <PageHeader title="Workforce" subtitle="Employees, branch assignments, documents and payroll" />
      <Tabs selectedKey={tab} onSelectionChange={(k) => setTab(k as typeof tab)}>
        <TabList>
          <Tab value="employees">Employees</Tab>
          <Tab value="payroll">Payroll</Tab>
        </TabList>
        <TabPanel value="employees"><EmployeesTab /></TabPanel>
        <TabPanel value="payroll"><PayrollTab /></TabPanel>
      </Tabs>
    </div>
  );
}
