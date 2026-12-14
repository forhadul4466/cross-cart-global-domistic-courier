import mongoose from 'mongoose';
import { config } from '@config/index.js';
import bcrypt from 'bcrypt';
import {
  Division, District, Upazila, Thana, Area, PostalCode, Zone,
  User, Merchant, Rider, Hub, Parcel, SystemConfig,
  Permission, RolePermission, AudiencePricingRule,
  PricingRule, CommissionRule, Hub as HubModel,
  MerchantPricing, MerchantWallet, RiderCommissionRule,
} from '@dbmodels/models/index.js';

/**
 * Development data seed script.
 * Usage:
 *   MONGODB_URI=memory npm run seed:dev
 *   MONGODB_URI=mongodb://localhost:27017/cross-cart-bangladesh npm run seed:dev
 *
 * Seeds:
 *   - Bangladesh address hierarchy (Divisions → Districts → Upazilas → Thanas → Areas)
 *   - Delivery zones (URBAN/SUBURBAN/RURAL/REMOTE)
 *   - Super admin user
 *   - Merchant, rider, hub sample records
 *   - System configs (VAT, etc.)
 *   - Permissions + role-permission mapping
 *   - Pricing rules + commission rules
 *   - Audience pricing rules
 *   - Sample parcel (for manual testing)
 */

const BCRYPT_SALT_ROUNDS = 10;

function uuid() {
  return crypto.randomUUID();
}

// ------------------------------------------------------------
// Bangladesh address data (sample, not exhaustive)
// ------------------------------------------------------------
const DIVISIONS = [
  { name: 'Dhaka', nameBn: 'ঢাকা', code: 'DHA', lat: 23.8103, lon: 90.4125, sort: 1 },
  { name: 'Chittagong', nameBn: 'চট্টগ্রাম', code: 'CTG', lat: 22.3569, lon: 91.7832, sort: 2 },
  { name: 'Sylhet', nameBn: 'সিলেট', code: 'SYL', lat: 24.8949, lon: 91.8687, sort: 3 },
  { name: 'Rajshahi', nameBn: 'রাজশাহী', code: 'RAJ', lat: 24.3726, lon: 88.6164, sort: 4 },
  { name: 'Khulna', nameBn: 'খুলনা', code: 'KHU', lat: 22.8456, lon: 89.5403, sort: 5 },
  { name: 'Barishal', nameBn: 'বরিশাল', code: 'BAR', lat: 22.7010, lon: 90.3535, sort: 6 },
  { name: 'Rangpur', nameBn: 'রংপুর', code: 'RAN', lat: 25.7558, lon: 89.2454, sort: 7 },
  { name: 'Mymensingh', nameBn: 'ময়মনসিংহ', code: 'MYM', lat: 24.7471, lon: 90.4213, sort: 8 },
];

const DISTRICTS: Record<string, { name: string; nameBn: string; code: string; division: string; lat: number; lon: number }[]> = {
  DHA: [
    { name: 'Dhaka', nameBn: 'ঢাকা', code: 'DHA', division: 'Dhaka', lat: 23.8103, lon: 90.4125 },
    { name: 'Gazipur', nameBn: 'গাজীপুর', code: 'GAZ', division: 'Dhaka', lat: 24.0023, lon: 90.4265 },
    { name: 'Narayanganj', nameBn: 'নারায়ণগঞ্জ', code: 'NAR', division: 'Dhaka', lat: 23.6223, lon: 90.4952 },
  ],
  CTG: [
    { name: 'Chittagong', nameBn: 'চট্টগ্রাম', code: 'CTG', division: 'Chittagong', lat: 22.3569, lon: 91.7832 },
    { name: 'Comilla', nameBn: 'কুমিল্লা', code: 'CUM', division: 'Chittagong', lat: 23.4621, lon: 91.1787 },
  ],
};

const UPAZILAS: Record<string, { name: string; nameBn: string; code: string; district: string }[]> = {
  DHA: [
    { name: 'Dhaka Sadar', nameBn: 'ঢাকা সদর', code: 'DSA', district: 'Dhaka' },
    { name: 'Gulshan', nameBn: 'গুলশান', code: 'GUL', district: 'Dhaka' },
    { name: 'Mirpur', nameBn: 'মিরপুর', code: 'MIR', district: 'Dhaka' },
  ],
  GAZ: [
    { name: 'Gazipur Sadar', nameBn: 'গাজীপুর সদর', code: 'GSA', district: 'Gazipur' },
  ],
};

const THANAS: Record<string, { name: string; nameBn: string; code: string; upazila: string }[]> = {
  DSA: [
    { name: 'Motijheel', nameBn: 'মতিঝিল', code: 'MOT', upazila: 'Dhaka Sadar' },
    { name: 'Paltan', nameBn: 'পাল্টন', code: 'PAL', upazila: 'Dhaka Sadar' },
  ],
  GUL: [
    { name: 'Gulshan', nameBn: 'গুলশান', code: 'GUL', upazila: 'Gulshan' },
  ],
};

const AREAS: Record<string, { name: string; nameBn: string; code: string; thana: string; postalCodes: string[]; deliveryAvailable: boolean }[]> = {
  MOT: [
    { name: 'Motijheel', nameBn: 'মতিঝিল', code: 'MOT', thana: 'Motijheel', postalCodes: ['1000'], deliveryAvailable: true },
    { name: 'Dilkusha', nameBn: 'দিলকুশা', code: 'DIL', thana: 'Motijheel', postalCodes: ['1000'], deliveryAvailable: true },
  ],
  PAL: [
    { name: 'Paltan', nameBn: 'পাল্টন', code: 'PAL', thana: 'Paltan', postalCodes: ['1000'], deliveryAvailable: true },
  ],
};

const ZONES = [
  { name: 'Dhaka Metro', code: 'DHA_METRO', type: 'URBAN' as const, divisions: ['Dhaka'], districts: ['Dhaka', 'Gazipur', 'Narayanganj'], priority: 1 },
  { name: 'Chittagong Metro', code: 'CTG_METRO', type: 'URBAN' as const, divisions: ['Chittagong'], districts: ['Chittagong', 'Comilla'], priority: 1 },
  { name: 'Dhaka Suburban', code: 'DHA_SUB', type: 'SUBURBAN' as const, divisions: ['Dhaka'], districts: ['Gazipur', 'Narayanganj'], priority: 2 },
  { name: 'Rural Bangladesh', code: 'BD_RURAL', type: 'RURAL' as const, divisions: ['Sylhet', 'Rajshahi', 'Khulna', 'Barishal', 'Rangpur', 'Mymensingh'], districts: [], priority: 3 },
];

async function clearCollections() {
  const collections = [
    User, Merchant, Rider, Hub, Parcel, Division, District, Upazila, Thana, Area,
    PostalCode, Zone, SystemConfig, Permission, RolePermission, AudiencePricingRule,
    PricingRule, CommissionRule, MerchantPricing, MerchantWallet, RiderCommissionRule,
  ];
  for (const Model of collections) {
    await Model.deleteMany({});
  }
}

async function seedAddressHierarchy() {
  const divisionIds: Record<string, string> = {};
  const districtIds: Record<string, string> = {};
  const upazilaIds: Record<string, string> = {};
  const thanaIds: Record<string, string> = {};
  const areaIds: Record<string, string> = {};

  for (const div of DIVISIONS) {
    const doc = await Division.create({
      _id: uuid(),
      name: div.name,
      nameBn: div.nameBn,
      code: div.code,
      latitude: div.lat,
      longitude: div.lon,
      isActive: true,
      sortOrder: div.sort,
    });
    divisionIds[div.code] = doc._id;
  }

  for (const [divCode, districts] of Object.entries(DISTRICTS)) {
    for (const dist of districts) {
      const doc = await District.create({
        _id: uuid(),
        divisionId: divisionIds[divCode],
        name: dist.name,
        nameBn: dist.nameBn,
        code: dist.code,
        latitude: dist.lat,
        longitude: dist.lon,
        isActive: true,
        sortOrder: 1,
      });
      districtIds[dist.code] = doc._id;
    }
  }

  for (const [distCode, upazilas] of Object.entries(UPAZILAS)) {
    for (const upa of upazilas) {
      const doc = await Upazila.create({
        _id: uuid(),
        districtId: districtIds[distCode],
        name: upa.name,
        nameBn: upa.nameBn,
        code: upa.code,
        isActive: true,
        sortOrder: 1,
      });
      upazilaIds[upa.code] = doc._id;
    }
  }

  for (const [upaCode, thanas] of Object.entries(THANAS)) {
    for (const thana of thanas) {
      const doc = await Thana.create({
        _id: uuid(),
        upazilaId: upazilaIds[upaCode],
        name: thana.name,
        nameBn: thana.nameBn,
        code: thana.code,
        isActive: true,
        sortOrder: 1,
      });
      thanaIds[thana.code] = doc._id;
    }
  }

  for (const [thanaCode, areas] of Object.entries(AREAS)) {
    for (const area of areas) {
      const doc = await Area.create({
        _id: uuid(),
        thanaId: thanaIds[thanaCode],
        name: area.name,
        nameBn: area.nameBn,
        code: area.code,
        isActive: true,
        sortOrder: 1,
        postalCodes: area.postalCodes,
        aliases: [],
        deliveryAvailable: area.deliveryAvailable,
      });
      areaIds[area.code] = doc._id;
    }
  }

  // Postal codes
  for (const [thanaCode, areas] of Object.entries(AREAS)) {
    for (const area of areas) {
      for (const pc of area.postalCodes) {
        await PostalCode.create({
          _id: uuid(),
          code: pc,
          areaId: areaIds[area.code],
          thanaId: thanaIds[thanaCode],
          districtId: districtIds['DHA'],
          divisionId: divisionIds['DHA'],
          officeName: `${area.name} Post Office`,
          officeNameBn: `${area.nameBn} ডাকঘর`,
          deliveryType: 'DELIVERY',
          isActive: true,
        });
      }
    }
  }

  // Zones
  for (const zone of ZONES) {
    await Zone.create({
      _id: uuid(),
      name: zone.name,
      code: zone.code,
      type: zone.type,
      divisionIds: zone.divisions,
      districtIds: zone.districts,
      upazilaIds: [],
      thanaIds: [],
      areaIds: [],
      postalCodes: [],
      isActive: true,
      priority: zone.priority,
      description: `${zone.name} delivery zone`,
    });
  }

  return { divisionIds, districtIds, upazilaIds, thanaIds, areaIds };
}

async function seedSystemConfigs() {
  await SystemConfig.create({
    _id: uuid(),
    key: 'VAT_PCT',
    value: 5,
    description: 'Value Added Tax percentage',
    isEncrypted: false,
  });
  await SystemConfig.create({
    _id: uuid(),
    key: 'COD_FEE_PCT',
    value: 2,
    description: 'COD fee percentage on COD amount',
    isEncrypted: false,
  });
  await SystemConfig.create({
    _id: uuid(),
    key: 'MAX_DELIVERY_ATTEMPTS',
    value: 3,
    description: 'Maximum delivery attempts before return',
    isEncrypted: false,
  });
  await SystemConfig.create({
    _id: uuid(),
    key: 'VOLUMETRIC_DIVISOR',
    value: 5000,
    description: 'Volumetric weight divisor (cm^3 per kg)',
    isEncrypted: false,
  });
}

async function seedPermissions() {
  const perms = [
    { name: 'parcels.create', module: 'parcel', description: 'Create new shipment' },
    { name: 'parcels.view', module: 'parcel', description: 'View shipment details' },
    { name: 'parcels.track', module: 'parcel', description: 'Track parcel status' },
    { name: 'parcels.update', module: 'parcel', description: 'Update shipment' },
    { name: 'parcels.cancel', module: 'parcel', description: 'Cancel shipment' },
    { name: 'deliveries.confirm_pickup', module: 'delivery', description: 'Confirm pickup with OTP' },
    { name: 'deliveries.confirm_delivery', module: 'delivery', description: 'Confirm delivery with POD' },
    { name: 'cod.collect', module: 'cod', description: 'Collect COD payment' },
    { name: 'cod.deposit', module: 'cod', description: 'Submit COD deposit' },
    { name: 'settlement.calculate', module: 'settlement', description: 'Calculate settlement' },
    { name: 'settlement.view', module: 'settlement', description: 'View settlement details' },
    { name: 'settlement.approve', module: 'settlement', description: 'Approve settlement' },
    { name: 'users.view', module: 'user', description: 'View users' },
    { name: 'merchants.view', module: 'merchant', description: 'View merchant profile' },
    { name: 'merchants.approve', module: 'merchant', description: 'Approve merchants' },
    { name: 'system.config', module: 'system', description: 'Configure system settings' },
    { name: 'system.users', module: 'system', description: 'Manage all users' },
    { name: 'reports.view', module: 'reporting', description: 'View reports' },
    { name: 'reports.export', module: 'reporting', description: 'Export reports' },
    { name: 'webhooks.register', module: 'webhooks', description: 'Register webhooks' },
    { name: 'notifications.send', module: 'notifications', description: 'Send notifications' },
    { name: 'audit.view', module: 'audit', description: 'View audit logs' },
    { name: 'wallet.view', module: 'wallet', description: 'View wallet' },
    { name: 'wallet.topup', module: 'wallet', description: 'Top up wallet' },
  ];

  const permIds: Record<string, string> = {};
  for (const p of perms) {
    const doc = await Permission.create({
      _id: uuid(),
      name: p.name,
      description: p.description,
      module: p.module,
      isSystem: true,
    });
    permIds[p.name] = doc._id;
  }

  // SUPER_ADMIN gets all permissions
  const superAdminRole = 'SUPER_ADMIN';
  for (const p of perms) {
    await RolePermission.create({
      _id: uuid(),
      role: superAdminRole,
      permissionId: permIds[p.name],
    });
  }

  // ADMIN gets most permissions
  const adminRole = 'ADMIN';
  const adminPerms = perms.filter((p) => !p.name.startsWith('system.'));
  for (const p of adminPerms) {
    await RolePermission.create({
      _id: uuid(),
      role: adminRole,
      permissionId: permIds[p.name],
    });
  }

  // MERCHANT permissions
  const merchantRole = 'MERCHANT';
  const merchantPerms = perms.filter((p) =>
    p.name.startsWith('parcels.') || p.name.startsWith('deliveries.') ||
    p.name.startsWith('cod.') || p.name.startsWith('settlement.') ||
    p.name.startsWith('webhooks.') || p.name.startsWith('wallet.')
  );
  for (const p of merchantPerms) {
    await RolePermission.create({
      _id: uuid(),
      role: merchantRole,
      permissionId: permIds[p.name],
    });
  }

  // RIDER permissions
  const riderRole = 'RIDER';
  const riderPerms = perms.filter((p) =>
    p.name.startsWith('deliveries.') || p.name.startsWith('cod.')
  );
  for (const p of riderPerms) {
    await RolePermission.create({
      _id: uuid(),
      role: riderRole,
      permissionId: permIds[p.name],
    });
  }

  return permIds;
}

async function seedUsers(permIds: Record<string, string>) {
  const passwordHash = await bcrypt.hash('password123', BCRYPT_SALT_ROUNDS);

  // Super admin
  const superAdmin = await User.create({
    _id: uuid(),
    email: 'superadmin@crosscart.com.bd',
    phone: '+8801700000000',
    passwordHash,
    fullName: 'Super Admin',
    role: 'SUPER_ADMIN',
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
  });

  // Admin
  const admin = await User.create({
    _id: uuid(),
    email: 'admin@crosscart.com.bd',
    phone: '+8801700000001',
    passwordHash,
    fullName: 'Admin User',
    role: 'ADMIN',
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
  });

  // Merchant user
  const merchantUser = await User.create({
    _id: uuid(),
    email: 'merchant@crosscart.com.bd',
    phone: '+8801700000002',
    passwordHash,
    fullName: 'Merchant User',
    role: 'MERCHANT',
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
  });

  // Rider user
  const riderUser = await User.create({
    _id: uuid(),
    email: 'rider@crosscart.com.bd',
    phone: '+8801700000003',
    passwordHash,
    fullName: 'Rider User',
    role: 'RIDER',
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
  });

  return { superAdmin, admin, merchantUser, riderUser };
}

async function seedMerchant(merchantUser: any) {
  const merchant = await Merchant.create({
    _id: uuid(),
    companyName: 'Demo Merchant Ltd.',
    tradeName: 'Demo Merchant',
    businessType: 'E-commerce',
    registrationNumber: 'DEMO-2024-0001',
    taxId: 'TAX-DEMO-001',
    email: 'merchant@crosscart.com.bd',
    phone: '+8801700000002',
    address: 'House 10, Road 5, Gulshan',
    city: 'Dhaka',
    district: 'Dhaka',
    division: 'Dhaka',
    postalCode: '1000',
    verificationStatus: 'VERIFIED',
    isActive: true,
    codEnabled: true,
    codLimit: 50000,
  });
  return merchant;
}

async function seedRider(riderUser: any, hubId: string) {
  const rider = await Rider.create({
    _id: uuid(),
    userId: riderUser._id,
    hubId,
    status: 'ONLINE',
    phone: '+8801700000003',
    vehicleType: 'MOTORCYCLE',
    vehicleRegNo: 'DHA-M-12-3456',
    drivingLicense: 'DL-DEMO-001',
    nidNumber: 'NID-DEMO-001',
    isVerified: true,
    rating: 4.5,
    totalDeliveries: 0,
    totalEarnings: 0,
    isActive: true,
    maxConcurrentDeliveries: 5,
    bKashNumber: '+8801700000003',
    preferredPayoutMethod: 'BKASH',
    // Service area — drives city & zipcode based auto-assignment.
    division: 'Dhaka',
    district: 'Dhaka',
    serviceDistricts: ['Dhaka'],
    deliveryArea: {
      areaId: 'area-demo-dhaka',
      areaName: 'Gulshan',
      districtId: 'dis-dhaka',
      districtName: 'Dhaka',
      divisionId: 'div-dhaka',
      divisionName: 'Dhaka',
      postalCodes: ['1200', '1212', '1213'],
      breadcrumb: 'Dhaka > Dhaka > Gulshan',
      deliveryAvailable: true,
    },
  });
  return rider;
}

async function seedHub() {
  const hub = await HubModel.create({
    _id: uuid(),
    name: 'Dhaka Main Hub',
    code: 'DHA_HUB_01',
    type: 'REGIONAL_HUB',
    address: 'House 100, Airport Road, Dhaka',
    city: 'Dhaka',
    district: 'Dhaka',
    division: 'Dhaka',
    postalCode: '1200',
    phone: '+8801700000100',
    email: 'hub@crosscart.com.bd',
    capacity: 5000,
    isActive: true,
  });
  return hub;
}

async function seedPricingRules() {
  await PricingRule.create({
    _id: uuid(),
    name: 'Standard Weight-based',
    type: 'WEIGHT',
    baseRate: 80,
    perUnitRate: 15,
    minCharge: 80,
    zones: ['DHA_METRO', 'CTG_METRO'],
    isActive: true,
    priority: 1,
    description: 'Standard delivery pricing by weight',
  });
  await PricingRule.create({
    _id: uuid(),
    name: 'Express Delivery',
    type: 'WEIGHT',
    baseRate: 150,
    perUnitRate: 25,
    minCharge: 150,
    zones: ['DHA_METRO'],
    isActive: true,
    priority: 2,
    description: 'Express delivery within Dhaka metro',
  });
}

async function seedCommissionRules() {
  await CommissionRule.create({
    _id: uuid(),
    name: 'Delivery Fee Commission',
    type: 'DELIVERY_FEE',
    rate: 10,
    scope: 'ALL',
    minAmount: 0,
    maxAmount: 1000,
    isActive: true,
  });
  await CommissionRule.create({
    _id: uuid(),
    name: 'COD Fee Commission',
    type: 'COD_FEE',
    rate: 2,
    scope: 'ALL',
    minAmount: 0,
    maxAmount: 500,
    isActive: true,
  });
}

/**
 * Zone-wise + weight-wise pricing rows for the demo merchant. The booking flow
 * resolves the verified destination zone (LOCAL / IN_CITY / IN_DIVISION /
 * OUT_OF_DIVISION) and picks the matching bracket; the fallback chain then
 * covers merchants without rows via global audience rules and the built-in
 * defaults.
 */
async function seedMerchantZonePricing(merchantId: string) {  const brackets = [
    { zoneType: 'LOCAL', basePrice: 60, additionalWeightPrice: 10 },
    { zoneType: 'IN_CITY', basePrice: 70, additionalWeightPrice: 12 },
    { zoneType: 'IN_DIVISION', basePrice: 90, additionalWeightPrice: 15 },
    { zoneType: 'OUT_OF_DIVISION', basePrice: 120, additionalWeightPrice: 20 },
  ];
  for (const b of brackets) {
    await MerchantPricing.create({
      _id: uuid(),
      merchantId,
      zoneType: b.zoneType,
      weightMin: 0,
      weightMax: 5,
      basePrice: b.basePrice,
      additionalWeightPrice: b.additionalWeightPrice,
      codFeePct: 1,
      isActive: true,
      priority: 1,
    });
  }
}

/** Funded wallet so the demo merchant can book under the wallet-first policy. */
async function seedMerchantWallet(merchantId: string) {
  await MerchantWallet.create({ merchantId, balance: 10000 });
}

/**
 * Default rider commission brackets by weight. The amounts are snapshotted
 * onto each parcel at booking and locked when the parcel is received at a
 * hub; staff (admin / super admin / support) can manage these rules and fix
 * per-parcel overrides from the finance panel.
 */
async function seedRiderCommissionRules() {
  const brackets = [
    { name: 'Pickup 0-1 kg', taskType: 'PICKUP', weightMin: 0, weightMax: 1, baseAmount: 15 },
    { name: 'Pickup 1-5 kg', taskType: 'PICKUP', weightMin: 1, weightMax: 5, baseAmount: 20 },
    { name: 'Pickup 5+ kg', taskType: 'PICKUP', weightMin: 5, weightMax: null, baseAmount: 25, perKgAmount: 2 },
    { name: 'Delivery 0-1 kg', taskType: 'DELIVERY', weightMin: 0, weightMax: 1, baseAmount: 25, codCommissionPct: 1 },
    { name: 'Delivery 1-5 kg', taskType: 'DELIVERY', weightMin: 1, weightMax: 5, baseAmount: 35, codCommissionPct: 1 },
    { name: 'Delivery 5+ kg', taskType: 'DELIVERY', weightMin: 5, weightMax: null, baseAmount: 45, perKgAmount: 3, codCommissionPct: 1 },
  ];
  for (const b of brackets) {
    await RiderCommissionRule.create({
      _id: uuid(),
      name: b.name,
      taskType: b.taskType,
      weightMin: b.weightMin,
      weightMax: b.weightMax,
      baseAmount: b.baseAmount,
      perKgAmount: b.perKgAmount,
      codCommissionPct: b.codCommissionPct,
      priority: 1,
      isActive: true,
      createdBy: 'seed',
    });
  }
}

async function seedAudiencePricingRules() {  const now = new Date();
  await AudiencePricingRule.create({
    _id: uuid(),
    audience: 'CUSTOMER',
    name: 'Customer Standard',
    scope: 'GLOBAL',
    serviceType: 'STANDARD',
    weightMin: 0,
    weightMax: 1,
    basePrice: 80,
    perKgRate: 15,
    perKmRate: 5,
    codFeePct: 2,
    codFeeMin: 20,
    pickupFee: 30,
    deliveryFee: 50,
    remoteSurcharge: 0,
    fuelSurcharge: 10,
    minCharge: 80,
    vatPct: 5,
    discountPct: 0,
    priority: 1,
    isActive: true,
    effectiveFrom: now,
    createdBy: 'seed',
  });
  await AudiencePricingRule.create({
    _id: uuid(),
    audience: 'MERCHANT',
    name: 'Merchant Standard',
    scope: 'GLOBAL',
    serviceType: 'STANDARD',
    weightMin: 0,
    weightMax: 5,
    basePrice: 60,
    perKgRate: 10,
    perKmRate: 4,
    codFeePct: 1.5,
    codFeeMin: 15,
    pickupFee: 20,
    deliveryFee: 40,
    remoteSurcharge: 0,
    fuelSurcharge: 8,
    minCharge: 60,
    vatPct: 5,
    discountPct: 0,
    priority: 1,
    isActive: true,
    effectiveFrom: now,
    createdBy: 'seed',
  });
}

async function seedSampleParcel(merchant: any, areaId: string) {
  await Parcel.create({
    _id: uuid(),
    trackingNumber: 'CCDEMO000001',
    merchantId: merchant._id,
    status: 'DELIVERED',
    priority: 'STANDARD',
    senderName: 'Demo Merchant',
    senderPhone: '+8801700000002',
    senderAddress: 'House 10, Road 5, Gulshan, Dhaka',
    recipientName: 'John Doe',
    recipientPhone: '+8801700000100',
    recipientAddress: 'House 20, Road 3, Motijheel, Dhaka',
    recipientCity: 'Dhaka',
    recipientDistrict: 'Dhaka',
    recipientDivision: 'Dhaka',
    recipientPostalCode: '1000',
    recipientAreaId: areaId,
    weight: 1.5,
    length: 20,
    width: 15,
    height: 10,
    packageType: 'SMALL_BOX',
    contents: 'Sample documents',
    declaredValue: 500,
    isFragile: false,
    isInsured: false,
    codAmount: 1000,
    deliveryCharge: 80,
    codFee: 20,
    vatAmount: 4,
    totalCharge: 100,
    paymentMethod: 'COD',
    paymentStatus: 'UNPAID',
    deliveryNote: 'Please call before delivery',
    expectedDelivery: new Date(Date.now() + 86400000),
    currentHubId: undefined,
  });
}

export async function seed() {
  if (!config.database.url) {
    throw new Error('MONGODB_URI is not set');
  }
  await mongoose.connect(config.database.url);

  await clearCollections();

  const { areaIds } = await seedAddressHierarchy();
  await seedSystemConfigs();
  const permIds = await seedPermissions();
  const { superAdmin, admin, merchantUser, riderUser } = await seedUsers(permIds);
  const hub = await seedHub();
  const merchant = await seedMerchant(merchantUser);
  await seedRider(riderUser, hub._id);
  await seedPricingRules();
  await seedCommissionRules();
  await seedAudiencePricingRules();
  await seedMerchantZonePricing(String(merchant._id));
  await seedMerchantWallet(String(merchant._id));
  await seedRiderCommissionRules();

  // Use the first area ID for sample parcel if available
  const firstAreaId = Object.values(areaIds)[0] || '';
  await seedSampleParcel(merchant, firstAreaId);

  console.log('========================================');
  console.log('  Seed completed successfully');
  console.log('========================================');
  console.log('Super Admin: superadmin@crosscart.com.bd / password123');
  console.log('Admin:       admin@crosscart.com.bd / password123');
  console.log('Merchant:    merchant@crosscart.com.bd / password123');
  console.log('Rider:       rider@crosscart.com.bd / password123');
  console.log('========================================');

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
