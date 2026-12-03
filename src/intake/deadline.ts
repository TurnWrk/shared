/**
 * The default work-order deadline (TURNWRK-785): when a new work order is owed,
 * from its priority and emergency flag at intake. Plain code, no model call,
 * and one table for every writer (dispatch's create paths, cortex's AI intake
 * and the shared Accept builder), so no service dates the same report
 * differently.
 */
import type { WODueReason, WOPriority, WorkOrderDeadline } from '../types/workOrder';

/** Hours from intake until a new work order is due. A named constant, not org config. */
export const WORK_ORDER_DEADLINE_DEFAULTS: Readonly<Record<'emergency' | WOPriority, number>> = {
  emergency: 4,
  High: 24,
  Medium: 72,
  Low: 7 * 24,
};

const HOUR_MS = 60 * 60 * 1000;

const PRIORITY_REASON: Readonly<Record<WOPriority, WODueReason>> = {
  High: 'default:high',
  Medium: 'default:medium',
  Low: 'default:low',
};

const DUE_REASONS: ReadonlySet<string> = new Set<WODueReason>([
  'default:emergency',
  'default:high',
  'default:medium',
  'default:low',
  'override',
]);

/**
 * The deadline a work order gets at intake. `intakeAtMs` is epoch ms.
 *
 * Plain elapsed time, no timezone math: "+4h" is four hours of the property's
 * wait, and an instant plus a duration is the same instant in every zone, DST
 * included. (An invoice's `dueAtUtc` needs the org timezone because its terms
 * end on a calendar day; these rows do not.)
 *
 * An emergency takes the emergency row whatever its priority. A priority
 * outside the union (untyped model output) reads as Medium, the intake default.
 */
export function defaultWorkOrderDeadline(
  wo: { priority: WOPriority; isEmergency: boolean },
  intakeAtMs: number,
): WorkOrderDeadline {
  if (!Number.isFinite(intakeAtMs)) throw new RangeError(`intakeAtMs must be epoch ms, got ${intakeAtMs}`);
  const known = Object.prototype.hasOwnProperty.call(PRIORITY_REASON, wo.priority);
  const priority: WOPriority = known ? wo.priority : 'Medium';
  const row = wo.isEmergency ? 'emergency' : priority;
  return {
    dueAtUtc: intakeAtMs + WORK_ORDER_DEADLINE_DEFAULTS[row] * HOUR_MS,
    dueReason: wo.isEmergency ? 'default:emergency' : PRIORITY_REASON[priority],
  };
}

/**
 * A work order's deadline, or null when it has none. A legacy work order is
 * undated: this never derives a deadline from `scheduledDate` (when the vendor
 * intends to come is not when the work is owed). A deadline with no recognised
 * reason was not stamped from the default table, so it reads as an override.
 */
export function workOrderDeadline(wo: { dueAtUtc?: unknown; dueReason?: unknown }): WorkOrderDeadline | null {
  if (typeof wo.dueAtUtc !== 'number' || !Number.isFinite(wo.dueAtUtc)) return null;
  const dueReason =
    typeof wo.dueReason === 'string' && DUE_REASONS.has(wo.dueReason) ? (wo.dueReason as WODueReason) : 'override';
  return { dueAtUtc: wo.dueAtUtc, dueReason };
}
