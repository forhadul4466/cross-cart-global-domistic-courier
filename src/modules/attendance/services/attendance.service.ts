import { BadRequestError, NotFoundError } from '@core/errors/index.js';
import { AuthUser, UserRole } from '@core/types/index.js';
import { summarizeAttendance } from '@core/utils/attendance.js';
import { escapeRegex, parsePagination } from '@core/utils/helpers.js';
import {
  Rider,
  RiderAttendance,
  StaffAttendance,
  User,
} from '@dbmodels/models/index.js';

/** Roles that never have an attendance surface. */
const EXCLUDED_ROLES: string[] = [
  UserRole.CUSTOMER,
  UserRole.MERCHANT,
  UserRole.MERCHANT_STAFF,
];

const STAFF_ROLES: string[] = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.HUB_MANAGER,
  UserRole.HUB_OPERATOR,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
];

const ATTENDANCE_ROLES: string[] = [...STAFF_ROLES, UserRole.RIDER];

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

interface AttendanceTarget {
  source: 'STAFF' | 'RIDER';
  key: 'userId' | 'riderId';
  id: string;
  role: string;
}

export class AttendanceService {
  private attendanceDay(input?: string | Date): Date {
    const day = input ? new Date(input) : new Date();
    if (Number.isNaN(day.getTime())) throw new BadRequestError('Invalid attendance date');
    day.setHours(0, 0, 0, 0);
    return day;
  }

  /** Date filter for list queries; date-only bounds cover the whole day. */
  private dateFilter(query: Record<string, any>): Record<string, any> {
    const filter: Record<string, any> = {};
    if (query.fromDate) {
      const from = new Date(query.fromDate);
      if (Number.isNaN(from.getTime())) throw new BadRequestError('Invalid fromDate');
      if (DATE_ONLY.test(String(query.fromDate))) from.setHours(0, 0, 0, 0);
      filter.$gte = from;
    }
    if (query.toDate) {
      const to = new Date(query.toDate);
      if (Number.isNaN(to.getTime())) throw new BadRequestError('Invalid toDate');
      if (DATE_ONLY.test(String(query.toDate))) to.setHours(23, 59, 59, 999);
      filter.$lte = to;
    }
    return filter;
  }

  /** Date range for summaries; defaults to the current month. */
  private summaryRange(query: Record<string, any>): { from: Date; to: Date } {
    const now = new Date();
    const from = query.fromDate
      ? new Date(query.fromDate)
      : new Date(now.getFullYear(), now.getMonth(), 1);
    const to = query.toDate ? new Date(query.toDate) : now;
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      throw new BadRequestError('Invalid date range');
    }
    if (query.fromDate && DATE_ONLY.test(String(query.fromDate))) from.setHours(0, 0, 0, 0);
    if (query.toDate && DATE_ONLY.test(String(query.toDate))) to.setHours(23, 59, 59, 999);
    return { from, to };
  }

  private meta(total: number, page: number, limit: number) {
    return {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNext: page * limit < total,
      hasPrev: page > 1,
    };
  }

  private workedMinutes(record: any): number {
    if (!record?.checkIn || !record?.checkOut) return 0;
    return Math.max(
      0,
      Math.round(
        (new Date(record.checkOut).getTime() - new Date(record.checkIn).getTime()) / 60000,
      ),
    );
  }

  private async loadUserMap(ids: string[]): Promise<Map<string, any>> {
    const unique = [...new Set(ids.map(String).filter(Boolean))];
    if (unique.length === 0) return new Map();
    const users = (await User.find({ _id: { $in: unique } })
      .select('fullName phone email role')
      .lean()) as any[];
    return new Map(users.map((user) => [String(user._id), user]));
  }

  private normalizeStaffRecord(doc: any, users: Map<string, any>) {
    const user = users.get(String(doc.userId));
    return {
      id: String(doc._id),
      userId: String(doc.userId),
      riderId: null,
      fullName: user?.fullName || 'Unknown user',
      phone: user?.phone || '',
      email: user?.email || null,
      role: user?.role || doc.role,
      source: 'STAFF' as const,
      date: doc.date,
      checkIn: doc.checkIn ?? null,
      checkOut: doc.checkOut ?? null,
      status: doc.status,
      locationCheckIn: doc.locationCheckIn ?? null,
      locationCheckOut: doc.locationCheckOut ?? null,
      notes: doc.notes ?? null,
      workedMinutes: this.workedMinutes(doc),
    };
  }

  private async normalizeRiderRecords(docs: any[]) {
    if (docs.length === 0) return [] as any[];

    const riderIds = [...new Set(docs.map((doc) => String(doc.riderId)))];
    const riders = (await Rider.find({ _id: { $in: riderIds } })
      .select('userId phone')
      .lean()) as any[];
    const riderMap = new Map(riders.map((rider) => [String(rider._id), rider]));
    const users = await this.loadUserMap(riders.map((rider) => String(rider.userId)));

    return docs.map((doc) => {
      const rider = riderMap.get(String(doc.riderId));
      const user = rider ? users.get(String(rider.userId)) : undefined;
      return {
        id: String(doc._id),
        userId: rider?.userId ? String(rider.userId) : null,
        riderId: String(doc.riderId),
        fullName: user?.fullName || 'Unknown rider',
        phone: user?.phone || rider?.phone || '',
        email: user?.email || null,
        role: user?.role || UserRole.RIDER,
        source: 'RIDER' as const,
        date: doc.date,
        checkIn: doc.checkIn ?? null,
        checkOut: doc.checkOut ?? null,
        status: doc.status,
        locationCheckIn: doc.locationCheckIn ?? null,
        locationCheckOut: doc.locationCheckOut ?? null,
        notes: doc.notes ?? null,
        workedMinutes: this.workedMinutes(doc),
      };
    });
  }

  /**
   * Resolve a user id to the attendance collection that stores their rows.
   * Customers, merchants and merchant staff are rejected.
   */
  private async resolveTarget(userId: string): Promise<AttendanceTarget> {
    const user: any = await User.findById(userId).select('role').lean();
    if (!user) throw new NotFoundError('User not found');
    if (EXCLUDED_ROLES.includes(user.role)) {
      throw new BadRequestError('Attendance is not tracked for customers or merchants');
    }
    if (!ATTENDANCE_ROLES.includes(user.role)) {
      throw new BadRequestError('Attendance is not tracked for this role');
    }

    if (user.role === UserRole.RIDER) {
      const rider: any = await Rider.findOne({ userId }).select('_id').lean();
      if (!rider) throw new NotFoundError('Rider profile not found');
      return { source: 'RIDER', key: 'riderId', id: String(rider._id), role: user.role };
    }

    return { source: 'STAFF', key: 'userId', id: userId, role: user.role };
  }

  async checkIn(user: AuthUser, data: { date?: string; location?: string; notes?: string }) {
    const date = this.attendanceDay(data?.date);

    const existing = await StaffAttendance.findOne({ userId: user.id, date }).lean();
    if (existing && (existing as any).checkIn) {
      throw new BadRequestError('Already checked in for this date');
    }

    try {
      const doc = await StaffAttendance.findOneAndUpdate(
        { userId: user.id, date },
        {
          $set: {
            checkIn: new Date(),
            status: 'PRESENT',
            role: user.role,
            locationCheckIn: data?.location,
            ...(data?.notes !== undefined ? { notes: data.notes } : {}),
          },
          $setOnInsert: { userId: user.id, date },
        },
        { upsert: true, returnDocument: 'after', runValidators: true },
      ).lean();
      return { ...(doc as any), id: (doc as any)._id };
    } catch (error: any) {
      if (error?.code === 11000) throw new BadRequestError('Already checked in for this date');
      throw error;
    }
  }

  async checkOut(user: AuthUser, data: { date?: string; location?: string; notes?: string }) {
    const date = this.attendanceDay(data?.date);

    const record: any = await StaffAttendance.findOne({ userId: user.id, date }).lean();
    if (!record || !record.checkIn) throw new BadRequestError('No check-in found for this date');
    if (record.checkOut) throw new BadRequestError('Already checked out for this date');

    const checkOut = new Date();
    const doc: any = await StaffAttendance.findOneAndUpdate(
      { _id: record._id, checkOut: { $exists: false } },
      {
        $set: {
          checkOut,
          status: 'PRESENT',
          ...(data?.location !== undefined ? { locationCheckOut: data.location } : {}),
          ...(data?.notes !== undefined ? { notes: data.notes } : {}),
        },
      },
      { returnDocument: 'after' },
    ).lean();
    if (!doc) throw new BadRequestError('Attendance was already updated');

    return { ...doc, id: doc._id, workedMinutes: this.workedMinutes(doc) };
  }

  async getMine(user: AuthUser, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { userId: user.id };
    const date = this.dateFilter(query);
    if (Object.keys(date).length > 0) filter.date = date;

    const [data, total] = await Promise.all([
      StaffAttendance.find(filter).skip(skip).limit(limit).sort({ date: -1 }).lean(),
      StaffAttendance.countDocuments(filter),
    ]);

    return {
      data: data.map((d: any) => ({
        ...d,
        id: d._id,
        workedMinutes: this.workedMinutes(d),
      })),
      meta: this.meta(total, page, limit),
    };
  }

  async getMySummary(user: AuthUser, query: Record<string, any>) {
    const { from, to } = this.summaryRange(query);

    const records = (await StaffAttendance.find({
      userId: user.id,
      date: { $gte: from, $lte: to },
    })
      .sort({ date: 1 })
      .lean()) as any[];

    return { userId: user.id, from, to, ...summarizeAttendance(records, from, to) };
  }

  /**
   * Attendance for everyone with an attendance surface: staff and riders.
   * Customers, merchants and merchant staff are never included.
   */
  async getOverview(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const role = typeof query.role === 'string' ? query.role.trim() : '';
    if (role && !ATTENDANCE_ROLES.includes(role)) {
      throw new BadRequestError('Attendance is only tracked for staff and riders');
    }

    const includeStaff = !role || role !== UserRole.RIDER;
    const includeRiders = !role || role === UserRole.RIDER;

    const date = this.dateFilter(query);
    const status = typeof query.status === 'string' && query.status ? query.status : '';
    const search = typeof query.search === 'string' ? query.search.trim() : '';

    const staffFilter: Record<string, any> = {};
    const riderFilter: Record<string, any> = {};
    if (Object.keys(date).length > 0) {
      staffFilter.date = date;
      riderFilter.date = date;
    }
    if (status) {
      staffFilter.status = status;
      riderFilter.status = status;
    }

    let searchUserIds: string[] | undefined;
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      searchUserIds = ((await User.find({
        $or: [{ fullName: regex }, { phone: regex }, { email: regex }],
      })
        .select('_id')
        .lean()) as any[]).map((user) => String(user._id));

      riderFilter.$or = [{ phone: regex }, { userId: { $in: searchUserIds } }];
    }

    if (includeStaff && (role || search)) {
      const staffUserFilter: Record<string, any> = {
        role: role || { $nin: EXCLUDED_ROLES },
      };
      if (search) staffUserFilter._id = { $in: searchUserIds ?? [] };
      const matchedStaff = (await User.find(staffUserFilter).select('_id').lean()) as any[];
      staffFilter.userId = { $in: matchedStaff.map((user) => String(user._id)) };
    }

    // Fetch the first `skip + limit` rows from each collection so the merged
    // page is correct without loading every attendance row.
    const fetchLimit = skip + limit;
    const [staffDocs, staffTotal, riderDocs, riderTotal] = await Promise.all([
      includeStaff
        ? StaffAttendance.find(staffFilter).sort({ date: -1, checkIn: -1 }).limit(fetchLimit).lean()
        : Promise.resolve([] as any[]),
      includeStaff ? StaffAttendance.countDocuments(staffFilter) : Promise.resolve(0),
      includeRiders
        ? RiderAttendance.find(riderFilter).sort({ date: -1, checkIn: -1 }).limit(fetchLimit).lean()
        : Promise.resolve([] as any[]),
      includeRiders ? RiderAttendance.countDocuments(riderFilter) : Promise.resolve(0),
    ]);

    const staffUsers = await this.loadUserMap((staffDocs as any[]).map((doc) => doc.userId));
    const staffItems = (staffDocs as any[]).map((doc) => this.normalizeStaffRecord(doc, staffUsers));
    const riderItems = await this.normalizeRiderRecords(riderDocs as any[]);

    const combined = [...staffItems, ...riderItems].sort((a, b) => {
      const byDate = new Date(b.date).getTime() - new Date(a.date).getTime();
      if (byDate !== 0) return byDate;
      const aIn = a.checkIn ? new Date(a.checkIn).getTime() : 0;
      const bIn = b.checkIn ? new Date(b.checkIn).getTime() : 0;
      return bIn - aIn;
    });

    const total = Number(staffTotal) + Number(riderTotal);
    return { data: combined.slice(skip, skip + limit), meta: this.meta(total, page, limit) };
  }

  /** Attendance history for one staff member or rider (admin oversight). */
  async getUserAttendance(userId: string, query: Record<string, any>) {
    const target = await this.resolveTarget(userId);
    const { page, limit, skip } = parsePagination(query);

    const filter: Record<string, any> = { [target.key]: target.id };
    const date = this.dateFilter(query);
    if (Object.keys(date).length > 0) filter.date = date;
    if (query.status) filter.status = query.status;

    if (target.source === 'RIDER') {
      const [docs, total] = await Promise.all([
        RiderAttendance.find(filter).skip(skip).limit(limit).sort({ date: -1 }).lean(),
        RiderAttendance.countDocuments(filter),
      ]);
      return {
        data: await this.normalizeRiderRecords(docs as any[]),
        meta: this.meta(total, page, limit),
      };
    }

    const [docs, total] = await Promise.all([
      StaffAttendance.find(filter).skip(skip).limit(limit).sort({ date: -1 }).lean(),
      StaffAttendance.countDocuments(filter),
    ]);
    const users = await this.loadUserMap([userId]);
    return {
      data: (docs as any[]).map((doc) => this.normalizeStaffRecord(doc, users)),
      meta: this.meta(total, page, limit),
    };
  }

  /** Summary for one staff member or rider (admin oversight). */
  async getUserSummary(userId: string, query: Record<string, any>) {
    const target = await this.resolveTarget(userId);
    const { from, to } = this.summaryRange(query);

    const filter = { [target.key]: target.id, date: { $gte: from, $lte: to } };
    const records = (
      target.source === 'RIDER'
        ? await RiderAttendance.find(filter).sort({ date: 1 }).lean()
        : await StaffAttendance.find(filter).sort({ date: 1 }).lean()
    ) as any[];

    return {
      userId,
      role: target.role,
      source: target.source,
      from,
      to,
      ...summarizeAttendance(records, from, to),
    };
  }
}

export const attendanceService = new AttendanceService();
