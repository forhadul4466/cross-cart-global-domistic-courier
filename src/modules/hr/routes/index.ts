import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, ConflictError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { UserRole } from '@core/types/index.js';
import { Branch } from '@dbmodels/enterprise.models.js';
import { Employee, Payroll } from '@dbmodels/enterprise.models.js';
import { isGlobalScope, newNumber, pageParams, pagedMeta } from '@core/utils/scope.js';
import { postLedgerEntry } from '@core/utils/ledger.js';

const HR_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN,
  UserRole.BRANCH_MANAGER, UserRole.OPERATIONS_MANAGER, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT,
] as const;
const MANAGE_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN,
  UserRole.BRANCH_MANAGER, UserRole.OPERATIONS_MANAGER,
] as const;
const PAYROLL_APPROVE_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FINANCE_MANAGER] as const;

function view(doc: any) {
  return { ...doc, id: doc._id };
}

function employeeScope(user: any): Record<string, any> {
  if (isGlobalScope(user)) return {};
  const filter: Record<string, any> = {};
  if (user.organizationId) filter.organizationId = user.organizationId;
  if (user.franchiseId) filter.franchiseId = user.franchiseId;
  if (user.branchId) filter.$or = [{ branchId: user.branchId }, { branches: user.branchId }];
  if (user.hubId && !user.branchId) filter.hubId = user.hubId;
  return filter;
}

function regex(value: string) {
  return new RegExp(String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}

async function loadEmployee(id: string, user: any) {
  const employee = await Employee.findById(id).lean() as any;
  if (!employee) throw new NotFoundError('Employee not found');
  if (!isGlobalScope(user)) {
    if (user.organizationId && employee.organizationId && String(employee.organizationId) !== String(user.organizationId)) {
      throw new BadRequestError('Employee is outside your organization');
    }
    if (user.franchiseId && employee.franchiseId && String(employee.franchiseId) !== String(user.franchiseId)) {
      throw new BadRequestError('Employee is outside your franchise');
    }
    if (user.branchId && String(employee.branchId || '') !== String(user.branchId) && !(employee.branches || []).map(String).includes(String(user.branchId))) {
      throw new BadRequestError('Employee is outside your branch');
    }
  }
  return employee;
}

export async function employeeRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/', {
    schema: { tags: ['Employees'], summary: 'Create employee' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    const actor = request.user!;
    if (!body.employeeCode || !body.fullName || !body.phone || !body.designation) {
      throw new BadRequestError('employeeCode, fullName, phone and designation are required');
    }
    const code = String(body.employeeCode).trim().toUpperCase();
    if (await Employee.findOne({ employeeCode: code }).lean()) throw new ConflictError('employeeCode already exists');
    const organizationId = body.organizationId || actor.organizationId;
    const franchiseId = body.franchiseId || actor.franchiseId;
    const branchId = body.branchId || actor.branchId;
    if (actor.branchId && branchId && String(branchId) !== String(actor.branchId)) {
      throw new BadRequestError('Cannot create an employee for another branch');
    }
    const employee = await Employee.create({
      employeeCode: code,
      userId: body.userId,
      fullName: String(body.fullName).trim(),
      phone: String(body.phone),
      email: body.email,
      designation: String(body.designation),
      department: body.department,
      employmentType: body.employmentType ? String(body.employmentType).toUpperCase() : 'FULL_TIME',
      organizationId,
      franchiseId,
      branchId,
      hubId: body.hubId,
      joiningDate: body.joiningDate ? new Date(body.joiningDate) : new Date(),
      salary: Number(body.salary) || 0,
      status: 'ACTIVE',
      documents: [],
      branches: branchId ? [String(branchId)] : [],
      address: body.address,
      emergencyContact: body.emergencyContact,
      createdBy: actor.id,
    });
    sendCreated(reply, view(employee.toObject()), 'Employee created');
  });

  app.get('/', {
    schema: { tags: ['Employees'], summary: 'List employees' },
    preHandler: [authorize(...HR_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = { ...employeeScope(request.user) };
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.branchId) filter.$or = [{ branchId: query.branchId }, { branches: query.branchId }];
    if (query.department) filter.department = query.department;
    if (query.search) {
      filter.$and = [{ $or: [{ fullName: regex(query.search) }, { employeeCode: regex(query.search) }, { phone: regex(query.search) }, { email: regex(query.search) }] }];
    }
    const [rows, total] = await Promise.all([
      Employee.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Employee.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.get('/:id', {
    schema: { tags: ['Employees'], summary: 'Get employee details' },
    preHandler: [authorize(...HR_ROLES)],
  }, async (request, reply) => {
    const employee = await loadEmployee((request.params as any).id, request.user);
    sendSuccess(reply, view(employee));
  });

  app.put('/:id', {
    schema: { tags: ['Employees'], summary: 'Update employee' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const employee = await loadEmployee((request.params as any).id, request.user);
    const body = (request.body || {}) as any;
    const update: Record<string, any> = {};
    for (const field of ['userId', 'fullName', 'phone', 'email', 'designation', 'department', 'organizationId', 'franchiseId', 'branchId', 'hubId', 'salary', 'address', 'emergencyContact']) {
      if (body[field] !== undefined) update[field] = body[field];
    }
    if (body.employmentType) update.employmentType = String(body.employmentType).toUpperCase();
    if (body.status) update.status = String(body.status).toUpperCase();
    if (body.joiningDate !== undefined) update.joiningDate = new Date(body.joiningDate);
    if (body.salary !== undefined) update.salary = Number(body.salary);
    const updated = await Employee.findByIdAndUpdate(employee._id, { $set: update }, { new: true }).lean();
    sendSuccess(reply, view(updated), 'Employee updated');
  });

  app.delete('/:id', {
    schema: { tags: ['Employees'], summary: 'Archive employee (soft delete)' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const employee = await loadEmployee((request.params as any).id, request.user);
    const updated = await Employee.findByIdAndUpdate(
      employee._id,
      { $set: { status: 'ARCHIVED', archivedAt: new Date() } },
      { new: true },
    ).lean();
    sendSuccess(reply, view(updated), 'Employee archived');
  });

  app.get('/:id/documents', {
    schema: { tags: ['Employees'], summary: 'List employee documents' },
    preHandler: [authorize(...HR_ROLES)],
  }, async (request, reply) => {
    const employee = await loadEmployee((request.params as any).id, request.user);
    sendSuccess(reply, { employeeId: employee._id, total: (employee.documents || []).length, documents: employee.documents || [] });
  });

  app.post('/:id/documents', {
    schema: { tags: ['Employees'], summary: 'Add employee document' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const employee = await loadEmployee((request.params as any).id, request.user);
    const body = (request.body || {}) as any;
    if (!body.title || !body.url) throw new BadRequestError('title and url are required');
    const document = {
      title: String(body.title),
      type: body.type ? String(body.type).toUpperCase() : 'OTHER',
      url: String(body.url),
      fileName: body.fileName,
      uploadedAt: new Date(),
      uploadedBy: request.user!.id,
    };
    const updated = await Employee.findByIdAndUpdate(
      employee._id,
      { $push: { documents: document } },
      { new: true },
    ).lean();
    sendCreated(reply, { employeeId: employee._id, document, documents: (updated as any).documents || [] }, 'Employee document added');
  });

  app.get('/:id/branches', {
    schema: { tags: ['Employees'], summary: 'List branches assigned to an employee' },
    preHandler: [authorize(...HR_ROLES)],
  }, async (request, reply) => {
    const employee = await loadEmployee((request.params as any).id, request.user);
    const branchIds = [employee.branchId, ...(employee.branches || [])].filter(Boolean).map(String);
    const uniqueIds = [...new Set(branchIds)];
    const branches = await Branch.find({ _id: { $in: uniqueIds } }).lean();
    sendSuccess(reply, {
      employeeId: employee._id,
      branchIds: uniqueIds,
      branches: branches.map((b: any) => ({ ...b, id: b._id })),
    });
  });

  app.post('/:id/branches', {
    schema: { tags: ['Employees'], summary: 'Assign an employee to a branch' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const employee = await loadEmployee((request.params as any).id, request.user);
    const branchId = (request.body as any)?.branchId;
    if (!branchId) throw new BadRequestError('branchId is required');
    const branch = await Branch.findById(branchId).lean();
    if (!branch) throw new NotFoundError('Branch not found');
    const updated = await Employee.findByIdAndUpdate(
      employee._id,
      { $addToSet: { branches: String(branchId) }, ...(employee.branchId ? {} : { $set: { branchId: String(branchId) } }) },
      { new: true },
    ).lean();
    sendCreated(reply, { employeeId: employee._id, branches: (updated as any).branches || [], branch: { ...(branch as any), id: (branch as any)._id } }, 'Employee branch assigned');
  });

  app.delete('/:id/branches/:branchId', {
    schema: { tags: ['Employees'], summary: 'Remove an employee from a branch' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const employee = await loadEmployee((request.params as any).id, request.user);
    const { branchId } = request.params as any;
    const update: Record<string, any> = { $pull: { branches: String(branchId) } };
    if (String(employee.branchId || '') === String(branchId)) update.$unset = { branchId: 1 };
    const updated = await Employee.findByIdAndUpdate(employee._id, update, { new: true }).lean();
    sendSuccess(reply, { employeeId: employee._id, branches: (updated as any).branches || [] }, 'Employee branch removed');
  });
}

// ---------------------------------------------------------------------------
// Payroll
// ---------------------------------------------------------------------------

export async function payrollRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  const createOne = async (employee: any, input: Record<string, any>, actorId: string) => {
    const month = String(input.month);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestError('month must be in YYYY-MM format');
    const existing = await Payroll.findOne({ employeeId: String(employee._id), month }).lean();
    if (existing) throw new ConflictError(`Payroll already exists for ${employee.employeeCode} in ${month}`);
    const basicSalary = input.basicSalary !== undefined ? Number(input.basicSalary) : Number(employee.salary || 0);
    const allowances = Number(input.allowances) || 0;
    const bonus = Number(input.bonus) || 0;
    const overtime = Number(input.overtime) || 0;
    const deductions = Number(input.deductions) || 0;
    const netPayable = Math.round((basicSalary + allowances + bonus + overtime - deductions) * 100) / 100;
    if (basicSalary < 0 || netPayable < 0) throw new BadRequestError('Salary amounts cannot be negative');
    return Payroll.create({
      payrollNumber: newNumber('PAY'),
      employeeId: String(employee._id),
      month,
      basicSalary,
      allowances,
      bonus,
      overtime,
      deductions,
      netPayable,
      status: 'PENDING',
      notes: input.notes,
      createdBy: actorId,
    });
  };

  app.get('/', {
    schema: { tags: ['Payroll'], summary: 'List payroll records' },
    preHandler: [authorize(...HR_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.employeeId) filter.employeeId = query.employeeId;
    if (query.month) filter.month = query.month;
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.branchId || query.organizationId) {
      const empFilter: Record<string, any> = {};
      if (query.branchId) empFilter.$or = [{ branchId: query.branchId }, { branches: query.branchId }];
      if (query.organizationId) empFilter.organizationId = query.organizationId;
      const employees = await Employee.find(empFilter).select('_id').lean();
      filter.employeeId = { $in: employees.map((e: any) => String(e._id)) };
    }
    const [rows, total, agg] = await Promise.all([
      Payroll.find(filter).sort({ month: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      Payroll.countDocuments(filter),
      Payroll.aggregate([
        { $match: filter },
        { $group: { _id: '$status', total: { $sum: '$netPayable' }, count: { $sum: 1 } } },
      ]),
    ]);
    const summary: Record<string, { total: number; count: number }> = {};
    for (const row of agg as any[]) summary[row._id] = { total: row.total, count: row.count };
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit), 'Success', { summary });
  });

  app.post('/', {
    schema: { tags: ['Payroll'], summary: 'Generate payroll for an employee or all active employees' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    if (!body.month) throw new BadRequestError('month is required (YYYY-MM)');
    const actor = request.user!;
    if (body.employeeId) {
      const employee = await loadEmployee(String(body.employeeId), actor);
      if (employee.status === 'TERMINATED' || employee.status === 'ARCHIVED') throw new BadRequestError('Cannot generate payroll for a terminated/archived employee');
      const payroll = await createOne(employee, body, actor.id);
      return sendCreated(reply, view(payroll.toObject()), 'Payroll generated');
    }
    const employees = await Employee.find({ ...employeeScope(actor), status: 'ACTIVE' }).lean() as any[];
    const created: any[] = [];
    const skipped: any[] = [];
    for (const employee of employees) {
      const existing = await Payroll.findOne({ employeeId: String(employee._id), month: String(body.month) }).lean();
      if (existing) { skipped.push({ employeeId: employee._id, payrollId: (existing as any)._id }); continue; }
      const payroll = await createOne(employee, body, actor.id);
      created.push(view(payroll.toObject()));
    }
    sendCreated(reply, { month: String(body.month), created, skipped, createdCount: created.length, skippedCount: skipped.length }, 'Payroll batch generated');
  });

  app.get('/:id', {
    schema: { tags: ['Payroll'], summary: 'Get payroll details' },
    preHandler: [authorize(...HR_ROLES)],
  }, async (request, reply) => {
    const payroll = await Payroll.findById((request.params as any).id).lean();
    if (!payroll) throw new NotFoundError('Payroll not found');
    const employee = await Employee.findById((payroll as any).employeeId).lean();
    sendSuccess(reply, { ...view(payroll), employee: employee ? view(employee) : null });
  });

  app.post('/:id/approve', {
    schema: { tags: ['Payroll'], summary: 'Approve payroll' },
    preHandler: [authorize(...PAYROLL_APPROVE_ROLES)],
  }, async (request, reply) => {
    const payroll = await Payroll.findById((request.params as any).id).lean() as any;
    if (!payroll) throw new NotFoundError('Payroll not found');
    if (payroll.status !== 'PENDING') throw new BadRequestError(`Payroll in ${payroll.status} status cannot be approved`);
    const updated = await Payroll.findByIdAndUpdate(
      payroll._id,
      { $set: { status: 'APPROVED', approvedBy: request.user!.id, approvedAt: new Date() } },
      { new: true },
    ).lean();
    sendSuccess(reply, view(updated), 'Payroll approved');
  });

  app.post('/:id/pay', {
    schema: { tags: ['Payroll'], summary: 'Mark payroll as paid and post ledger entry' },
    preHandler: [authorize(...PAYROLL_APPROVE_ROLES)],
  }, async (request, reply) => {
    const payroll = await Payroll.findById((request.params as any).id).lean() as any;
    if (!payroll) throw new NotFoundError('Payroll not found');
    if (payroll.status !== 'APPROVED') throw new BadRequestError('Payroll must be approved before payment');
    const body = (request.body || {}) as any;
    const employee = await Employee.findById(payroll.employeeId).lean() as any;
    const updated = await Payroll.findByIdAndUpdate(
      payroll._id,
      {
        $set: {
          status: 'PAID',
          paidBy: request.user!.id,
          paidAt: new Date(),
          paymentMethod: body.paymentMethod || 'BANK_TRANSFER',
          paymentReference: body.paymentReference || body.reference,
        },
      },
      { new: true },
    ).lean();
    const ledger = await postLedgerEntry({
      organizationId: employee?.organizationId,
      franchiseId: employee?.franchiseId,
      branchId: employee?.branchId,
      hubId: employee?.hubId,
      type: 'PAYROLL',
      direction: 'DEBIT',
      amount: Number(payroll.netPayable || 0),
      referenceType: 'Payroll',
      referenceId: String(payroll._id),
      description: `Payroll ${payroll.payrollNumber} for ${payroll.month}`,
      metadata: { employeeId: payroll.employeeId, month: payroll.month },
    }, request.user!.id);
    sendSuccess(reply, { ...view(updated), ledgerEntryId: (ledger as any)._id }, 'Payroll paid');
  });
}
