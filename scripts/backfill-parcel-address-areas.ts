import mongoose from 'mongoose';
import { Parcel } from '../src/infrastructure/database/models/index.js';
import { AddressService } from '../src/modules/address/services/address.service.js';
import { config } from '../src/config/index.js';

/**
 * Safe backfill of stable delivery-area ids on existing parcels.
 *
 * Legacy parcels only store free-text city/district/division. This script
 * resolves those addresses against the current area hierarchy and fills the
 * `recipient*Id` / zone fields without touching the raw address or any
 * display name that is already set.
 *
 * Usage:
 *   npx tsx scripts/backfill-parcel-address-areas.ts                 # dry run
 *   npx tsx scripts/backfill-parcel-address-areas.ts --apply         # persist
 *   npx tsx scripts/backfill-parcel-address-areas.ts --apply --limit=500
 *
 * Only confident, deliverable matches are written. Everything else is counted
 * and left untouched, so re-running the script is safe.
 */

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const verbose = args.includes('--verbose');
const limitArg = args.find((arg) => arg.startsWith('--limit='));
const limit = limitArg ? Math.max(1, Number(limitArg.slice('--limit='.length)) || 200) : 200;

const addressService = new AddressService();

async function run() {
  await mongoose.connect(config.database.url);
  console.log(`Connected to database (${apply ? 'APPLY' : 'DRY RUN'}, limit ${limit})`);

  const query = {
    recipientAddress: { $exists: true, $nin: [null, ''] },
    $or: [
      { recipientAreaId: { $exists: false } },
      { recipientAreaId: null },
      { recipientAreaId: '' },
    ],
  };

  const total = await Parcel.countDocuments(query);
  const parcels = await Parcel.find(query)
    .select('_id trackingNumber recipientAddress recipientCity recipientDistrict recipientDivision recipientPostalCode recipientAreaId recipientUpazila recipientThana recipientArea')
    .limit(limit)
    .lean();

  console.log(`Parcels missing an area id: ${total} (processing ${parcels.length})`);

  const stats = { confident: 0, ambiguous: 0, notFound: 0, unavailable: 0, updated: 0, failed: 0 };

  for (const parcel of parcels as any[]) {
    try {
      const resolved = await addressService.resolveParcelDestination({
        address: parcel.recipientAddress,
        postalCode: parcel.recipientPostalCode,
        hints: {
          divisionName: parcel.recipientDivision,
          districtName: parcel.recipientDistrict,
          thanaName: parcel.recipientCity,
          postalCode: parcel.recipientPostalCode,
        },
      });

      if (!resolved) {
        // Distinguish "unknown" from "ambiguous" for the report only.
        const resolution = await addressService.resolveAddress(parcel.recipientAddress, {
          divisionName: parcel.recipientDivision,
          districtName: parcel.recipientDistrict,
          thanaName: parcel.recipientCity,
          postalCode: parcel.recipientPostalCode,
        });
        if (resolution.status === 'ambiguous') stats.ambiguous += 1;
        else stats.notFound += 1;
        if (verbose) console.log(`  no match: ${parcel.trackingNumber} -> ${parcel.recipientAddress}`);
        continue;
      }

      if (resolved.deliveryAvailable === false) {
        stats.unavailable += 1;
        if (verbose) console.log(`  unavailable: ${parcel.trackingNumber} -> ${resolved.breadcrumb}`);
        continue;
      }

      stats.confident += 1;
      const update: Record<string, any> = {
        recipientDivisionId: resolved.divisionId,
        recipientDistrictId: resolved.districtId,
        recipientUpazilaId: resolved.upazilaId,
        recipientThanaId: resolved.thanaId,
        recipientAreaId: resolved.areaId,
        recipientZoneId: resolved.zoneId,
        recipientZoneCode: resolved.zoneCode,
        recipientZoneType: resolved.zoneType,
      };
      // Fill optional hierarchy labels only when absent; never rewrite the
      // merchant-entered address or the legacy city/district/division values.
      if (!parcel.recipientUpazila) update.recipientUpazila = resolved.upazilaName;
      if (!parcel.recipientThana) update.recipientThana = resolved.thanaName;
      if (!parcel.recipientArea) update.recipientArea = resolved.areaName;

      console.log(`  ${apply ? 'update' : 'would update'} ${parcel.trackingNumber} -> ${resolved.breadcrumb}`);
      if (apply) {
        await Parcel.updateOne({ _id: parcel._id }, { $set: update });
        stats.updated += 1;
      }
    } catch (error: any) {
      stats.failed += 1;
      console.warn(`  failed ${parcel.trackingNumber}: ${error?.message || error}`);
    }
  }

  console.log(
    `\n${apply ? 'Updated' : 'Would update'} ${apply ? stats.updated : stats.confident} · ` +
    `ambiguous ${stats.ambiguous} · not found ${stats.notFound} · ` +
    `delivery unavailable ${stats.unavailable} · failed ${stats.failed}`,
  );
  if (!apply) console.log('Dry run only. Re-run with --apply to persist.');
}

run()
  .catch((error) => {
    console.error('Backfill failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
