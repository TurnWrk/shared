import type { CleanArrivalWindow, CleanExtraSnapshot, CleanParamSnapshot } from './clean';

export type WOStatus =
  | 'Pending Approval'
  | 'Backlog'
  | 'Scheduled'
  | 'In Progress'
  | 'Review'
  | 'Completed'
  | 'Cancelled';

export type WOPriority = 'High' | 'Medium' | 'Low';

/**
 * Why a work order is due when it is (TURNWRK-785). `default:*` names the row of
 * `WORK_ORDER_DEADLINE_DEFAULTS` (`@turnwrk/shared/intake`) stamped at intake;
 * `override` is a deadline a dispatcher set by hand.
 */
export type WODueReason = 'default:emergency' | 'default:high' | 'default:medium' | 'default:low' | 'override';

/** When the work is owed, as distinct from `scheduledDate`, when the vendor intends to do it. */
export interface WorkOrderDeadline {
  /** Epoch ms. */
  dueAtUtc: number;
  dueReason: WODueReason;
}

/**
 * The deadline fields on a work-order doc. Optional: work orders created
 * before TURNWRK-785 carry none and read as undated (`workOrderDeadline`);
 * nothing backfills them, and nothing derives a deadline from `scheduledDate`.
 */
export type WorkOrderDeadlineFields = Partial<WorkOrderDeadline>;

export type WOType =
  | 'Repair'
  | 'Onboarding'
  | 'GuestExperience'
  | 'Resupply'
  | 'PreventativeMaintenance'
  /** Turnwrk Clean job types. 'Cleaning' is 1:1 with a clean_bookings doc. */
  | 'Cleaning'
  /** Auto-created from occupancy checkouts (no booking/payment). */
  | 'Turnover';

/**
 * Cleaning-specific snapshot carried on `WOType 'Cleaning' | 'Turnover'` work
 * orders — what the cleaner needs at the door, frozen from the booking so the
 * card renders offline without a clean_bookings read.
 */
export interface CleaningJobDetails {
  serviceLabel: string;
  paramsSnapshot: CleanParamSnapshot[];
  extrasSnapshot: CleanExtraSnapshot[];
  arrivalWindow: CleanArrivalWindow;
  estMinutes: number;
  customerNotes?: string;
  parking?: string;
  access?: string;
  /** Residential mode: whether the customer expects to be home. */
  customerHome?: boolean;
}

/**
 * Trade-neutral name for the same snapshot (TURNWRK-317). Verticals B1 writes
 * it as `WorkOrder.serviceDetails` while continuing to write the identical
 * object to the deprecated `cleaning` key, so existing readers are untouched
 * until they migrate. Deliberately an ALIAS, not a copy — one shape, no drift.
 */
export type ServiceJobDetails = CleaningJobDetails;
