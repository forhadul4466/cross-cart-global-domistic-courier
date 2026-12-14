import mongoose from 'mongoose';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  Division,
  District,
  Upazila,
  Thana,
  Area,
} from '../src/infrastructure/database/models/address.js';
import { config } from '../src/config/index.js';

/**
 * Import locality aliases into an existing address dataset.
 *
 * The full seed (`seed:addresses`) resets every address collection, which is
 * not acceptable on a live database. This script only touches `aliases` on the
 * matched area documents.
 *
 * Usage:
 *   npx tsx scripts/import-area-aliases.ts                 # dry run (default)
 *   npx tsx scripts/import-area-aliases.ts --apply         # write aliases
 *   npx tsx scripts/import-area-aliases.ts --apply --replace
 *   npx tsx scripts/import-area-aliases.ts --file=./my.json
 *
 * File format: [{ division?, district?, thana?, area, aliases: string[] }]
 * A row is applied only when it matches exactly one area.
 */

type AliasRow = {
  division?: string;
  district?: string;
  thana?: string;
  area: string;
  aliases: string[];
};

const normalize = (value: unknown) =>
  String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    // \p{M} keeps Bangla vowel signs/virama; see address-matcher normalization.
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '');

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const replace = args.includes('--replace');
const fileArg = args.find((arg) => arg.startsWith('--file='));
const filePath = resolve(process.cwd(), fileArg ? fileArg.slice('--file='.length) : 'scripts/data/bd-area-aliases.json');

async function run() {
  const rows = JSON.parse(readFileSync(filePath, 'utf8')) as AliasRow[];
  if (!Array.isArray(rows)) throw new Error('Alias file must contain a JSON array');

  await mongoose.connect(config.database.url);
  console.log(`Connected to database (${apply ? 'APPLY' : 'DRY RUN'})`);
  console.log(`Alias file: ${filePath} (${rows.length} rows)`);

  const [areas, thanas, upazilas, districts, divisions] = await Promise.all([
    Area.find({}).lean(),
    Thana.find({}).lean(),
    Upazila.find({}).lean(),
    District.find({}).lean(),
    Division.find({}).lean(),
  ]);

  const byId = (docs: any[]) => new Map(docs.map((doc) => [String(doc._id), doc]));
  const thanaById = byId(thanas as any[]);
  const upazilaById = byId(upazilas as any[]);
  const districtById = byId(districts as any[]);
  const divisionById = byId(divisions as any[]);

  let applied = 0;
  let skipped = 0;
  let unchanged = 0;

  for (const row of rows) {
    const aliases = [...new Set((row.aliases || []).map((alias) => String(alias).trim().replace(/\s+/g, ' ')).filter((alias) => alias.length >= 2))];
    if (!row.area || aliases.length === 0) {
      skipped += 1;
      console.warn(`  skip: missing area/aliases -> ${JSON.stringify(row)}`);
      continue;
    }

    const matches = (areas as any[]).filter((area) => {
      const thana = thanaById.get(String(area.thanaId));
      const upazila = thana ? upazilaById.get(String(thana.upazilaId)) : undefined;
      const district = upazila ? districtById.get(String(upazila.districtId)) : undefined;
      const division = district ? divisionById.get(String(district.divisionId)) : undefined;
      if (!thana || !upazila || !district || !division) return false;
      if (normalize(area.name) !== normalize(row.area)) return false;
      if (row.thana && normalize(thana.name) !== normalize(row.thana)) return false;
      if (row.district && normalize(district.name) !== normalize(row.district)) return false;
      if (row.division && normalize(division.name) !== normalize(row.division)) return false;
      return true;
    });

    if (matches.length !== 1) {
      skipped += 1;
      console.warn(
        `  skip (${matches.length} matches): ${[row.division, row.district, row.thana, row.area].filter(Boolean).join(' / ')}`,
      );
      continue;
    }

    const area = matches[0];
    const current: string[] = replace ? [] : Array.isArray(area.aliases) ? area.aliases : [];
    const existing = new Set([normalize(area.name), normalize(area.nameBn), ...current.map(normalize)]);
    const next = [...current];
    for (const alias of aliases) {
      if (existing.has(normalize(alias))) continue;
      existing.add(normalize(alias));
      next.push(alias);
    }

    if (next.length === current.length) {
      unchanged += 1;
      continue;
    }

    applied += 1;
    console.log(`  ${apply ? 'update' : 'would update'} ${area.name} (${area.code}): ${next.join(', ')}`);
    if (apply) {
      await Area.updateOne({ _id: area._id }, { $set: { aliases: next, updatedAt: new Date() } });
    }
  }

  console.log(
    `\n${apply ? 'Applied' : 'Would apply'} ${applied} · unchanged ${unchanged} · skipped ${skipped}`,
  );
  if (!apply) console.log('Dry run only. Re-run with --apply to persist.');
}

run()
  .catch((error) => {
    console.error('Alias import failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
