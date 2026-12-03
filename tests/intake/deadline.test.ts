/**
 * TURNWRK-785: the default work-order deadline table, and the reader that
 * keeps undated legacy work orders undated.
 */
import { describe, expect, it } from 'vitest';
import {
  WORK_ORDER_DEADLINE_DEFAULTS,
  defaultWorkOrderDeadline,
  workOrderDeadline,
} from '../../src/intake';
import type { WOPriority } from '../../src/types';

const HOUR = 60 * 60 * 1000;
const INTAKE_AT = Date.UTC(2026, 11, 3, 7, 0, 0);

describe('WORK_ORDER_DEADLINE_DEFAULTS', () => {
  it('is the agreed table, in hours from intake', () => {
    expect(WORK_ORDER_DEADLINE_DEFAULTS).toEqual({ emergency: 4, High: 24, Medium: 72, Low: 7 * 24 });
  });
});

describe('defaultWorkOrderDeadline', () => {
  it.each([
    ['High', 24, 'default:high'],
    ['Medium', 72, 'default:medium'],
    ['Low', 168, 'default:low'],
  ] as const)('%s is due %ih after intake', (priority, hours, dueReason) => {
    expect(defaultWorkOrderDeadline({ priority, isEmergency: false }, INTAKE_AT)).toEqual({
      dueAtUtc: INTAKE_AT + hours * HOUR,
      dueReason,
    });
  });

  it('an emergency is due 4h after intake', () => {
    expect(defaultWorkOrderDeadline({ priority: 'High', isEmergency: true }, INTAKE_AT)).toEqual({
      dueAtUtc: INTAKE_AT + 4 * HOUR,
      dueReason: 'default:emergency',
    });
  });

  it('emergency beats priority, whatever the priority', () => {
    for (const priority of ['High', 'Medium', 'Low'] as const) {
      expect(defaultWorkOrderDeadline({ priority, isEmergency: true }, INTAKE_AT).dueReason).toBe('default:emergency');
    }
  });

  it('reads a priority outside the union as Medium, the intake default', () => {
    const offUnion = 'Urgent' as unknown as WOPriority;
    expect(defaultWorkOrderDeadline({ priority: offUnion, isEmergency: false }, INTAKE_AT)).toEqual({
      dueAtUtc: INTAKE_AT + 72 * HOUR,
      dueReason: 'default:medium',
    });
  });

  it('refuses an intake time that is not a finite number', () => {
    expect(() => defaultWorkOrderDeadline({ priority: 'High', isEmergency: false }, Number.NaN)).toThrow(RangeError);
  });
});

describe('workOrderDeadline', () => {
  it('reads a legacy work order with a scheduledDate but no dueAtUtc as undated', () => {
    expect(workOrderDeadline({ scheduledDate: '2026-12-04', priority: 'High' })).toBeNull();
  });

  it('reads a work order with a non-numeric dueAtUtc as undated', () => {
    expect(workOrderDeadline({ dueAtUtc: '2026-12-04', dueReason: 'override' })).toBeNull();
    expect(workOrderDeadline({ dueAtUtc: Number.NaN, dueReason: 'override' })).toBeNull();
  });

  it('returns the stamped deadline and its reason', () => {
    expect(workOrderDeadline({ dueAtUtc: INTAKE_AT, dueReason: 'default:low', scheduledDate: '2026-12-04' })).toEqual({
      dueAtUtc: INTAKE_AT,
      dueReason: 'default:low',
    });
  });

  it('reads a deadline with no recognised reason as an override', () => {
    expect(workOrderDeadline({ dueAtUtc: INTAKE_AT })).toEqual({ dueAtUtc: INTAKE_AT, dueReason: 'override' });
    expect(workOrderDeadline({ dueAtUtc: INTAKE_AT, dueReason: 'default:someday' })).toEqual({
      dueAtUtc: INTAKE_AT,
      dueReason: 'override',
    });
  });
});
