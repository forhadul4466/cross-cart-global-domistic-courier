/**
 * Registers the real automation jobs with the automation module.
 *
 * The admin UI can enable/disable and retry automations, but a retry can only
 * execute when the runner key is present in `AUTOMATION_RUNNERS`. Registration
 * has to happen in the server entrypoint (not in `buildApp`) so tests can build
 * the Fastify app without starting background work.
 */
import { registerAutomationRunner } from '@modules/automation/services/automation.service.js';
import { runSlaMonitor } from '@modules/parcel/services/sla-monitor.service.js';
import { runPickupAutoAssignSweep } from '@modules/pickup/services/pickup.service.js';
import { runStalePickupCancellationSweep } from '@modules/pickup/services/stale-pickup-cancel.service.js';
import { runDeliveryAutoAssignSweep } from '@modules/delivery/services/delivery.service.js';
import { SettlementService } from '@modules/settlement/services/settlement.service.js';
import { ReportingService } from '@modules/reporting/services/reporting.service.js';
import { runFeedbackRequestSweep } from '@modules/notification/services/feedback-request.service.js';
import { runHubTransferSweep } from '@modules/hub/services/hub-transfer-sweep.service.js';
import { runCodDepositReminderSweep } from '@modules/cod/services/cod-reminder.service.js';

/** Runner keys must match the `automation` value used by `recordRun`. */
export function registerAutomationRunners(): void {
  registerAutomationRunner('sla.monitor', () => runSlaMonitor());
  registerAutomationRunner('pickup.autoAssignSweep', () => runPickupAutoAssignSweep());
  registerAutomationRunner('delivery.autoAssignSweep', () => runDeliveryAutoAssignSweep());
  registerAutomationRunner('hub.transferSweep', () => runHubTransferSweep());
  registerAutomationRunner('settlement.cycle', () => new SettlementService().runSettlementCycle());
  registerAutomationRunner('reports.daily', () => new ReportingService().runDueScheduledReports());
  registerAutomationRunner('feedback.requests', () => runFeedbackRequestSweep());
  registerAutomationRunner('cod.depositReminders', () => runCodDepositReminderSweep());
  registerAutomationRunner('pickup.staleCancel', () => runStalePickupCancellationSweep());
}
