import mongoose from 'mongoose';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  Division,
  District,
  Upazila,
  Thana,
  Area,
  PostalCode,
} from '../src/infrastructure/database/models/address.js';
import { config } from '../src/config/index.js';

/**
 * Seeds the full Bangladesh address hierarchy from the public datasets in
 * scripts/data:
 *   - bd-postcodes.json     : 8 divisions, 64 districts, 471 thanas, 1,347 postcodes
 *   - bd-postcodes-bn.json  : Bengali names for the same postcodes
 *   - bd-upazilas.json      : 495 upazilas with coordinates and postal codes
 *   - bd-area-aliases.json  : optional locality aliases (safe to omit)
 *
 * Aliases are matched to an existing area by division/district/thana/area name.
 * They are how local spellings such as "Mohakhali DOHS" can be supported
 * without inventing administrative data.
 *
 * WARNING: this resets the six address reference collections and rebuilds
 * them. Run it only when no zones/hubs/service points depend on the old ids.
 * New ids are generated on every run.
 */

type PostalRow = {
  division: string;
  district: string;
  thana: string;
  suboffice: string;
  postcode: number | string;
};

type AliasRow = {
  division?: string;
  district?: string;
  thana?: string;
  area: string;
  aliases: string[];
};

type UpazilaRow = {
  name: { en: string; local: string };
  parent?: { name: { en: string } };
  ancestors?: { level: number; name: { en: string; local: string } }[];
  zip_codes?: string[];
  geo?: { lat?: string | null; lon?: string | null };
};

const readJson = <T>(file: string): T =>
  JSON.parse(readFileSync(new URL(`./data/${file}`, import.meta.url), 'utf8')) as T;

const postcodesEn = readJson<Record<string, PostalRow>>('bd-postcodes.json');
const postcodesBn = readJson<Record<string, PostalRow>>('bd-postcodes-bn.json');
const upazilaRows = readJson<UpazilaRow[]>('bd-upazilas.json');
const aliasRows = (() => {
  try {
    return readJson<AliasRow[]>('bd-area-aliases.json');
  } catch {
    return [] as AliasRow[];
  }
})();

const norm = (value: unknown) =>
  String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    // \p{M} keeps Bangla vowel signs, which are combining marks and would
    // otherwise be stripped (বনানী -> বনন), causing false dedupe collisions.
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '');

const displayName = (value: string) => String(value || '').trim().replace(/\s+/g, ' ');

const shortHash = (key: string) =>
  crypto.createHash('sha1').update(key).digest('hex').slice(0, 10).toUpperCase();

const makeId = () => crypto.randomUUID();
const codeFor = (prefix: string, key: string) => `${prefix}${shortHash(key)}`;

const toNumber = (value: string | null | undefined) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
};

// --- Correct known anomalies in the upstream postcode dataset -------------
// 3893 (Chourangi Bazar) is listed under Sylhet/Noakhali in the source but
// belongs to Sunamganj/Chhatak.
postcodesEn['3893'] = { ...postcodesEn['3893'], division: 'Sylhet', district: 'Sunamganj', thana: 'Chhatak' };
if (postcodesBn['3893']) {
  postcodesBn['3893'] = {
    ...postcodesBn['3893'],
    division: postcodesBn['3000']?.division || 'সিলেট',
    district: postcodesBn['3000']?.district || 'সুনামগঞ্জ',
    thana: postcodesBn['3080']?.thana || 'ছাতক',
  };
}

const bnMeta = (row: PostalRow | undefined) => ({
  divisionBn: row?.division || '',
  districtBn: row?.district || '',
  thanaBn: row?.thana || '',
  subofficeBn: row?.suboffice || '',
});

// --- Build the hierarchy in memory ---------------------------------------
const divisions: any[] = [];
const districts: any[] = [];
const upazilas: any[] = [];
const thanas: any[] = [];
const areas: any[] = [];
const postalCodes: any[] = [];

const divisionByName = new Map<string, any>();
const districtByKey = new Map<string, any>();
const upazilaByKey = new Map<string, any>();
const thanaByKey = new Map<string, any>();
const areaByKey = new Map<string, any>();
const areaPostalCodes = new Map<string, Set<string>>();

const ensureDivision = (name: string, nameBn: string) => {
  const key = norm(name);
  const existing = divisionByName.get(key);
  if (existing) return existing;
  const doc = {
    _id: makeId(),
    name: displayName(name),
    nameBn: displayName(nameBn) || displayName(name),
    code: codeFor('DIV', key),
    isActive: true,
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  divisionByName.set(key, doc);
  divisions.push(doc);
  return doc;
};

const ensureDistrict = (division: any, name: string, nameBn: string) => {
  const key = `${division._id}|${norm(name)}`;
  const existing = districtByKey.get(key);
  if (existing) return existing;
  const doc = {
    _id: makeId(),
    divisionId: division._id,
    name: displayName(name),
    nameBn: displayName(nameBn) || displayName(name),
    code: codeFor('DIS', key),
    isActive: true,
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  districtByKey.set(key, doc);
  districts.push(doc);
  return doc;
};

const ensureUpazila = (district: any, name: string, nameBn: string, lat?: number, lon?: number) => {
  const key = `${district._id}|${norm(name)}`;
  const existing = upazilaByKey.get(key);
  if (existing) return existing;
  const doc = {
    _id: makeId(),
    districtId: district._id,
    name: displayName(name),
    nameBn: displayName(nameBn) || displayName(name),
    code: codeFor('UPA', key),
    latitude: lat,
    longitude: lon,
    isActive: true,
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  upazilaByKey.set(key, doc);
  upazilas.push(doc);
  return doc;
};

const ensureThana = (upazila: any, name: string, nameBn: string, lat?: number, lon?: number) => {
  const key = `${upazila._id}|${norm(name)}`;
  const existing = thanaByKey.get(key);
  if (existing) return existing;
  const doc = {
    _id: makeId(),
    upazilaId: upazila._id,
    name: displayName(name),
    nameBn: displayName(nameBn) || displayName(name),
    code: codeFor('THA', key),
    latitude: lat,
    longitude: lon,
    isActive: true,
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  thanaByKey.set(key, doc);
  thanas.push(doc);
  return doc;
};

const ensureArea = (thana: any, name: string, nameBn: string) => {
  const key = `${thana._id}|${norm(name)}`;
  const existing = areaByKey.get(key);
  if (existing) return existing;
  const doc = {
    _id: makeId(),
    thanaId: thana._id,
    name: displayName(name),
    nameBn: displayName(nameBn) || displayName(name),
    code: codeFor('ARE', key),
    postalCodes: [],
    aliases: [],
    deliveryAvailable: true,
    isActive: true,
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  areaByKey.set(key, doc);
  areas.push(doc);
  return doc;
};

// 1. Divisions, districts, upazilas/thanas and areas from the postcode rows.
const postalByCode = new Map<string, { row: PostalRow; area: any; thana: any; district: any; division: any; bn: ReturnType<typeof bnMeta> }>();

for (const [rawCode, row] of Object.entries(postcodesEn)) {
  const code = String(rawCode).padStart(4, '0');
  const bn = bnMeta(postcodesBn[rawCode]);

  const division = ensureDivision(row.division, bn.divisionBn);
  const district = ensureDistrict(division, row.district, bn.districtBn);
  const upazila = ensureUpazila(district, row.thana, bn.thanaBn);
  const thana = ensureThana(upazila, row.thana, bn.thanaBn);
  const area = ensureArea(thana, row.suboffice, bn.subofficeBn);

  const codes = areaPostalCodes.get(area._id) || new Set<string>();
  codes.add(code);
  areaPostalCodes.set(area._id, codes);
  postalByCode.set(code, { row: { ...row, postcode: code }, area, thana, district, division, bn });
}

// 2. Add every official upazila (including the few without a postcode row).
for (const row of upazilaRows) {
  const divisionName = row.ancestors?.find((item) => item.level === 1)?.name.en
    || row.ancestors?.[0]?.name.en;
  const districtName = row.ancestors?.find((item) => item.level === 2)?.name.en
    || row.parent?.name.en;
  if (!divisionName || !districtName) continue;

  const division = divisionByName.get(norm(divisionName));
  if (!division) continue;
  const district = [...districtByKey.values()].find(
    (item: any) => item.divisionId === division._id && norm(item.name) === norm(districtName),
  );
  if (!district) continue;

  const upazila = ensureUpazila(
    district,
    row.name.en,
    row.name.local,
    toNumber(row.geo?.lat),
    toNumber(row.geo?.lon),
  );
  ensureThana(upazila, row.name.en, row.name.local, upazila.latitude, upazila.longitude);
}

// 3. Postal codes (one document per postcode, linked to area/thana/district/division).
for (const [code, entry] of postalByCode) {
  postalCodes.push({
    _id: makeId(),
    code,
    areaId: entry.area._id,
    thanaId: entry.thana._id,
    districtId: entry.district._id,
    divisionId: entry.division._id,
    officeName: displayName(entry.row.suboffice),
    officeNameBn: displayName(entry.bn.subofficeBn) || displayName(entry.row.suboffice),
    deliveryType: 'DELIVERY',
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

// 4. Cache the postcode list on each area.
for (const area of areas) {
  area.postalCodes = [...(areaPostalCodes.get(area._id) || [])];
}

// 5. Attach optional locality aliases (admin-maintainable, no data invented).
if (aliasRows.length) {
  const thanaById = new Map(thanas.map((doc) => [doc._id, doc]));
  const upazilaById = new Map(upazilas.map((doc) => [doc._id, doc]));
  const districtById = new Map(districts.map((doc) => [doc._id, doc]));
  const divisionById = new Map(divisions.map((doc) => [doc._id, doc]));
  let applied = 0;
  let skipped = 0;

  for (const row of aliasRows) {
    const aliases = [...new Set((row.aliases || []).map(displayName).filter((alias) => alias.length >= 2))];
    const matches = areas.filter((area) => {
      const thana = thanaById.get(area.thanaId);
      const upazila = thana ? upazilaById.get(thana.upazilaId) : undefined;
      const district = upazila ? districtById.get(upazila.districtId) : undefined;
      const division = district ? divisionById.get(district.divisionId) : undefined;
      if (!thana || !upazila || !district || !division) return false;
      if (norm(area.name) !== norm(row.area)) return false;
      if (row.thana && norm(thana.name) !== norm(row.thana)) return false;
      if (row.district && norm(district.name) !== norm(row.district)) return false;
      if (row.division && norm(division.name) !== norm(row.division)) return false;
      return true;
    });

    if (matches.length !== 1) {
      skipped += 1;
      console.warn(
        `Alias skipped (${matches.length} matches): ${[row.division, row.district, row.thana, row.area].filter(Boolean).join(' / ')}`,
      );
      continue;
    }

    const area = matches[0];
    const existing = new Set([norm(area.name), norm(area.nameBn), ...(area.aliases || []).map(norm)]);
    for (const alias of aliases) {
      if (existing.has(norm(alias))) continue;
      existing.add(norm(alias));
      area.aliases.push(alias);
    }
    applied += 1;
  }

  console.log(`Applied aliases to ${applied} areas (${skipped} rows skipped)`);
}

const insertAll = async (model: any, docs: any[]) => {
  for (let index = 0; index < docs.length; index += 400) {
    await model.insertMany(docs.slice(index, index + 400), { ordered: true });
  }
  console.log(`Saved ${docs.length} ${model.modelName} records`);
};

async function run() {
  await mongoose.connect(config.database.url);
  console.log('Connected to database');

  await Promise.all([
    PostalCode.deleteMany({}),
    Area.deleteMany({}),
    Thana.deleteMany({}),
    Upazila.deleteMany({}),
    District.deleteMany({}),
    Division.deleteMany({}),
  ]);
  console.log('Cleared address reference collections');

  await insertAll(Division, divisions);
  await insertAll(District, districts);
  await insertAll(Upazila, upazilas);
  await insertAll(Thana, thanas);
  await insertAll(Area, areas);
  await insertAll(PostalCode, postalCodes);

  console.log(
    [
      `Divisions: ${divisions.length}`,
      `Districts: ${districts.length}`,
      `Upazilas: ${upazilas.length}`,
      `Thanas: ${thanas.length}`,
      `Areas: ${areas.length}`,
      `Postal codes: ${postalCodes.length}`,
    ].join('  |  '),
  );
}

run()
  .catch((error) => {
    console.error('Address seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
