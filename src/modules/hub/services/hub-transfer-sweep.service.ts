/**
 * Automatic hub transfer requests.
 *
 * Parcels sorted at a hub whose destination is a different hub are grouped by
 * (source, destination) and turned into a dispatch manifest, ready for the
 * source hub to load and dispatch. Disabled by default; admin enables
 * `automation.autoCreateHubTransfers` and tunes `automation.hubTransferBatchSize`.
 *
 * Parcels already on an open/dispatched manifest are skipped, so repeated runs
 * never create duplicate transfer requests.
 */
import { Manifest, ManifestParcel, Parcel } from '@dbmodels/models/index.js';
import { AuthUser, ParcelStatus, UserRole } from '@core/types/index.js';
import { getAutomationNumber, isAutomationEnabled } from '@core/automation/index.js';
import { recordRun } from '@core/automation/runs.js';
import { logger } from '@infra/logger/logger.js';
import { ManifestService } from '../submodules/manifest/services/manifest.service.js';

const MAX_CANDIDATES = 500;

export interface HubTransferSweepResult {
  skipped?: boolean;
  candidates: number;
  groups: number;
  created: number;
  failed: number;
}

export async function runHubTransferSweep(): Promise<HubTransferSweepResult> {
  return recordRun({ automation: 'hub.transferSweep', triggeredBy: 'scheduler' }, async () => {
    if (!(await isAutomationEnabled('automation.autoCreateHubTransfers'))) {
      return { skipped: true, candidates: 0, groups: 0, created: 0, failed: 0 };
    }

    const batchSize = Math.max(1, (await getAutomationNumber('automation.hubTransferBatchSize')) || 50);

    const candidates = await Parcel.find({
      status: ParcelStatus.SORTED,
      currentHubId: { $nin: [null, ''] },
      destinationHubId: { $nin: [null, ''] },
      $expr: { $ne: ['$currentHubId', '$destinationHubId'] },
    })
      .select('_id currentHubId destinationHubId')
      .sort({ updatedAt: 1 })
      .limit(MAX_CANDIDATES)
      .lean() as any[];

    if (candidates.length === 0) {
      return { candidates: 0, groups: 0, created: 0, failed: 0 };
    }

    // Exclude parcels already committed to a manifest that has not arrived yet.
    const activeManifests = await Manifest.find({ status: { $in: ['CREATED', 'DISPATCHED', 'RECEIVED'] } })
      .select('_id').lean();
    const activeIds = (activeManifests as any[]).map((m) => String(m._id));
    const alreadyOnManifest = activeIds.length > 0
      ? await ManifestParcel.find({
          manifestId: { $in: activeIds },
          parcelId: { $in: candidates.map((p) => String(p._id)) },
        }).select('parcelId').lean()
      : [];
    const committed = new Set((alreadyOnManifest as any[]).map((r) => String(r.parcelId)));

    const groups = new Map<string, { sourceHubId: string; destinationHubId: string; parcelIds: string[] }>();
    for (const parcel of candidates) {
      const parcelId = String(parcel._id);
      if (committed.has(parcelId)) continue;
      const sourceHubId = String(parcel.currentHubId);
      const destinationHubId = String(parcel.destinationHubId);
      const key = `${sourceHubId}|${destinationHubId}`;
      const group = groups.get(key) ?? { sourceHubId, destinationHubId, parcelIds: [] };
      if (group.parcelIds.length >= batchSize) continue;
      group.parcelIds.push(parcelId);
      groups.set(key, group);
    }

    const actor = { id: 'system', role: UserRole.ADMIN } as AuthUser;
    const manifestService = new ManifestService();
    let created = 0;
    let failed = 0;

    for (const group of groups.values()) {
      if (group.parcelIds.length === 0) continue;
      try {
        await manifestService.create({
          sourceHubId: group.sourceHubId,
          destinationHubId: group.destinationHubId,
          parcelIds: group.parcelIds,
          vehicleInfo: 'Auto-generated transfer',
          driverInfo: 'Unassigned',
        }, actor);
        created += 1;
      } catch (error: any) {
        failed += 1;
        logger.warn(
          { error: error?.message, sourceHubId: group.sourceHubId, destinationHubId: group.destinationHubId },
          'Auto hub transfer creation failed',
        );
      }
    }

    return { candidates: candidates.length, groups: groups.size, created, failed };
  });
}
