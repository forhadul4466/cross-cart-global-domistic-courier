'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { accessApi, usersApi } from '@crosscart/api-client';
import { PageHeader } from '../components/page-header';
import { Tabs, TabList, Tab, TabPanel } from '../primitives/tabs';
import { Card } from '../primitives/card';
import { Button } from '../primitives/button';
import { Input } from '../primitives/input';
import { Select } from '../primitives/select';
import { Textarea } from '../primitives/textarea';
import { Modal } from '../primitives/modal';
import { toast } from '../feedback/toast';
import { errMsg, FormRow, IdSelect, Kpi, SimpleTable, StatusPill } from './helpers';

const SCOPES = ['GLOBAL', 'ORGANIZATION', 'FRANCHISE', 'BRANCH', 'HUB', 'SELF'];

function PermissionPicker({ permissions, selected, onChange }: { permissions: any[]; selected: string[]; onChange: (next: string[]) => void }) {
  const [search, setSearch] = useState('');
  const grouped = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const p of permissions) {
      if (search && !`${p.permission} ${p.module}`.toLowerCase().includes(search.toLowerCase())) continue;
      const list = map[p.module] ?? [];
      list.push(p);
      map[p.module] = list;
    }
    return map;
  }, [permissions, search]);
  const toggle = (key: string) => onChange(selected.includes(key) ? selected.filter((p) => p !== key) : [...selected, key]);
  return (
    <div className="space-y-2">
      <Input aria-label="Search permissions" placeholder="Search permissions…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="max-h-72 space-y-3 overflow-y-auto rounded-xl border border-border p-3">
        {Object.entries(grouped).map(([module, items]) => (
          <div key={module}>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{module}</p>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {items.map((p) => (
                <label key={p.permission} className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-xs hover:bg-accent/50">
                  <input type="checkbox" checked={selected.includes(p.permission)} onChange={() => toggle(p.permission)} />
                  <span className="font-mono">{p.permission}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{selected.length} permission(s) selected</p>
    </div>
  );
}

function RolesTab({ permissions }: { permissions: any[] }) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({ code: '', name: '', scope: 'ORGANIZATION', description: '', permissions: [] as string[] });
  const rolesQuery = useQuery({ queryKey: ['enterprise', 'roles'], queryFn: () => accessApi.roles({ limit: 100 }) });
  const rows = rolesQuery.data?.data || [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['enterprise', 'roles'] });

  const openCreate = () => { setEditing(null); setForm({ code: '', name: '', scope: 'ORGANIZATION', description: '', permissions: [] }); setShowForm(true); };
  const openEdit = (r: any) => { setEditing(r); setForm({ code: r.code, name: r.name, scope: r.scope, description: r.description || '', permissions: [...(r.permissions || [])] }); setShowForm(true); };
  const save = async () => {
    if (!form.name || !form.code) return toast.error('Name and code are required');
    try {
      if (editing) await accessApi.updateRole(editing.id, { name: form.name, scope: form.scope, description: form.description, permissions: form.permissions });
      else await accessApi.createRole(form);
      toast.success(editing ? 'Role updated' : 'Role created');
      setShowForm(false); await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async (r: any) => {
    try { await accessApi.deleteRole(r.id); toast.success('Role deleted'); await refresh(); } catch (e) { toast.error(errMsg(e)); }
  };
  const toggle = async (r: any) => {
    try { await accessApi.updateRole(r.id, { isActive: !r.isActive }); toast.success('Role status updated'); await refresh(); } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">System roles are seeded automatically; create custom scoped roles and choose exact permissions.</p>
        <Button onClick={openCreate}>New Custom Role</Button>
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={rows}
          isLoading={rolesQuery.isLoading}
          columns={[
            { key: 'name', label: 'Role', render: (r) => <div><p className="font-medium">{r.name}</p><p className="font-mono text-xs text-muted-foreground">{r.code}</p></div> },
            { key: 'scope', label: 'Scope', render: (r) => <StatusPill status={r.scope} /> },
            { key: 'permissions', label: 'Permissions', render: (r) => `${r.permissions?.length || 0}` },
            { key: 'assignedUsers', label: 'Users', render: (r) => r.assignedUsers ?? 0 },
            { key: 'flags', label: 'Type', render: (r) => <div className="flex gap-1"><StatusPill status={r.isActive ? 'ACTIVE' : 'INACTIVE'} />{r.isSystem && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">System</span>}</div> },
          ]}
          actions={(r) => (
            <>
              <Button size="xs" variant="outline" onClick={() => openEdit(r)}>Permissions</Button>
              <Button size="xs" variant="ghost" onClick={() => toggle(r)}>{r.isActive ? 'Disable' : 'Enable'}</Button>
              {!r.isSystem && <Button size="xs" variant="danger" onClick={() => remove(r)}>Delete</Button>}
            </>
          )}
        />
      </Card>
      <Modal open={showForm} onClose={() => setShowForm(false)} title={editing ? `Edit role · ${editing.name}` : 'Create Custom Role'} size="lg" footer={<><Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button><Button onClick={save}>Save role</Button></>}>
        <div className="space-y-3">
          <FormRow>
            <Input label="Role name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label="Code" value={form.code} disabled={Boolean(editing?.isSystem || editing)} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
          </FormRow>
          <FormRow>
            <Select label="Scope" value={form.scope} options={SCOPES.map((s) => ({ value: s, label: s.replace(/_/g, ' ') }))} onChange={(e) => setForm({ ...form, scope: e.target.value })} />
            <Input label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </FormRow>
          <PermissionPicker permissions={permissions} selected={form.permissions} onChange={(permissions) => setForm({ ...form, permissions })} />
        </div>
      </Modal>
    </div>
  );
}

function UserRolesTab({ roles, permissions }: { roles: any[]; permissions: any[] }) {
  const qc = useQueryClient();
  const [userId, setUserId] = useState('');
  const [loadedId, setLoadedId] = useState('');
  const [assignForm, setAssignForm] = useState<any>({ roleCode: '', organizationId: '', franchiseId: '', branchId: '', hubId: '', primaryRole: false });
  const usersQuery = useQuery({ queryKey: ['enterprise', 'users-options'], queryFn: () => usersApi.list({ limit: 200 }) });
  const userRolesQuery = useQuery({ queryKey: ['enterprise', 'user-roles', loadedId], queryFn: () => accessApi.userRoles(loadedId), enabled: Boolean(loadedId) });
  const userOptions = (usersQuery.data?.data || []).map((u: any) => ({ value: String(u.id || u._id), label: `${u.fullName || u.phone || u.id} · ${u.role || ''}` }));
  const data = userRolesQuery.data;
  const refresh = () => qc.invalidateQueries({ queryKey: ['enterprise', 'user-roles', loadedId] });
  const assign = async () => {
    if (!loadedId) return toast.error('Select a user first');
    if (!assignForm.roleCode) return toast.error('Select a role');
    try {
      await accessApi.assignRole(loadedId, {
        roleCode: assignForm.roleCode,
        organizationId: assignForm.organizationId || undefined,
        franchiseId: assignForm.franchiseId || undefined,
        branchId: assignForm.branchId || undefined,
        hubId: assignForm.hubId || undefined,
        primaryRole: assignForm.primaryRole,
      });
      toast.success('Role assigned'); await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async (assignment: any) => {
    try { await accessApi.removeRole(loadedId, assignment.roleId); toast.success('Role removed'); await refresh(); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[240px] flex-1"><IdSelect label="Select user" value={userId} onChange={setUserId} options={userOptions} placeholder="Search/select user" /></div>
          <Button onClick={() => { if (!userId) return toast.error('Select a user'); setLoadedId(userId); }}>Load roles</Button>
        </div>
        {data && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Kpi label="Base role" value={String(data.baseRole || '—').replace(/_/g, ' ')} />
            <Kpi label="Assignments" value={data.assignments?.length || 0} />
            <Kpi label="Effective permissions" value={data.effectivePermissions?.length || 0} />
            <Kpi label="Scope" value={data.scope?.branchId ? 'BRANCH' : data.scope?.franchiseId ? 'FRANCHISE' : data.scope?.organizationId ? 'ORGANIZATION' : 'GLOBAL'} />
          </div>
        )}
      </Card>
      {data && (
        <>
          <Card>
            <h3 className="mb-3 text-sm font-semibold">Active role assignments</h3>
            <SimpleTable
              rows={data.assignments || []}
              emptyTitle="No custom role assignments"
              columns={[
                { key: 'role', label: 'Role', render: (a) => <div><p className="font-medium">{a.role?.name || a.roleCode}</p><p className="font-mono text-xs text-muted-foreground">{a.roleCode}</p></div> },
                { key: 'scope', label: 'Scope', render: (a) => <StatusPill status={a.scope} /> },
                { key: 'ids', label: 'Scope IDs', render: (a) => <span className="font-mono text-[11px] text-muted-foreground">{[a.organizationId, a.franchiseId, a.branchId, a.hubId].filter(Boolean).join(' / ') || '—'}</span> },
                { key: 'assignedAt', label: 'Assigned' },
              ]}
              actions={(a) => <Button size="xs" variant="danger" onClick={() => remove(a)}>Remove</Button>}
            />
          </Card>
          <Card>
            <h3 className="mb-3 text-sm font-semibold">Assign another role</h3>
            <FormRow cols={3}>
              <Select label="Role" value={assignForm.roleCode} options={roles.map((r: any) => ({ value: r.code, label: `${r.name} (${r.scope})` }))} onChange={(e) => setAssignForm({ ...assignForm, roleCode: e.target.value })} />
              <Input label="Organization ID" value={assignForm.organizationId} onChange={(e) => setAssignForm({ ...assignForm, organizationId: e.target.value })} />
              <Input label="Franchise ID" value={assignForm.franchiseId} onChange={(e) => setAssignForm({ ...assignForm, franchiseId: e.target.value })} />
              <Input label="Branch ID" value={assignForm.branchId} onChange={(e) => setAssignForm({ ...assignForm, branchId: e.target.value })} />
              <Input label="Hub ID" value={assignForm.hubId} onChange={(e) => setAssignForm({ ...assignForm, hubId: e.target.value })} />
              <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={assignForm.primaryRole} onChange={(e) => setAssignForm({ ...assignForm, primaryRole: e.target.checked })} /> Set as primary legacy role</label>
            </FormRow>
            <div className="mt-3 flex justify-end"><Button onClick={assign}>Assign role</Button></div>
          </Card>
          <Card>
            <h3 className="mb-2 text-sm font-semibold">Effective permissions ({data.effectivePermissions?.length || 0})</h3>
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
              {(data.effectivePermissions || []).map((p: string) => <span key={p} className="rounded-full bg-muted px-2 py-0.5 font-mono text-[11px]">{p}</span>)}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

export function AccessPage() {
  const [tab, setTab] = useState('roles');
  const permsQuery = useQuery({ queryKey: ['enterprise', 'permissions'], queryFn: () => accessApi.permissions() });
  const rolesQuery = useQuery({ queryKey: ['enterprise', 'roles'], queryFn: () => accessApi.roles({ limit: 100 }) });
  const permissions = permsQuery.data?.permissions || [];
  const roles = rolesQuery.data?.data || [];
  const modules = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const p of permissions) {
      const list = map[p.module] ?? [];
      list.push(p);
      map[p.module] = list;
    }
    return map;
  }, [permissions]);
  return (
    <div>
      <PageHeader title="Roles & Permissions" subtitle="Scoped RBAC — global, organization, franchise, branch and hub access" />
      <Tabs selectedKey={tab} onSelectionChange={setTab}>
        <TabList>
          <Tab value="roles">Roles</Tab>
          <Tab value="users">User Roles</Tab>
          <Tab value="catalog">Permission Catalog</Tab>
        </TabList>
        <TabPanel value="roles"><RolesTab permissions={permissions} /></TabPanel>
        <TabPanel value="users"><UserRolesTab roles={roles} permissions={permissions} /></TabPanel>
        <TabPanel value="catalog">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {Object.entries(modules).map(([mod, items]) => (
              <Card key={mod}>
                <h3 className="mb-2 text-sm font-semibold capitalize">{mod} permissions</h3>
                <div className="space-y-1.5">
                  {items.map((p: any) => <div key={p.permission} className="flex items-center justify-between gap-2 text-xs"><span className="font-mono">{p.permission}</span><span className="text-muted-foreground">{p.module}</span></div>)}
                </div>
              </Card>
            ))}
            {permissions.length === 0 && <p className="text-sm text-muted-foreground">{permsQuery.isLoading ? 'Loading permissions…' : 'No permissions catalog available.'}</p>}
          </div>
        </TabPanel>
      </Tabs>
    </div>
  );
}
