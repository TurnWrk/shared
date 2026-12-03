import { describe, it, expect } from 'vitest';
import {
  PROPERTY_LIFECYCLE_STATUSES,
  getPropertyLifecycleStatus,
  isPropertyDispatchable,
  type PropertyLifecycleStatus,
} from '../src/types/property';

// Keyed by the type, so a status added without a row here fails `tsc`.
const DISPATCHABLE: Record<PropertyLifecycleStatus, boolean> = {
  active: true,
  onboarding: false,
  prospect: false,
  churned: false,
  out_of_scope: false,
  access_blocked: false,
};

describe('PROPERTY_LIFECYCLE_STATUSES', () => {
  it('lists prospect, a not-yet-signed property that can be planned and quoted', () => {
    expect(PROPERTY_LIFECYCLE_STATUSES).toContain('prospect');
  });

  it('lists every status exactly once, matching the type', () => {
    expect([...PROPERTY_LIFECYCLE_STATUSES].sort()).toEqual(Object.keys(DISPATCHABLE).sort());
  });
});

describe('isPropertyDispatchable', () => {
  it.each(PROPERTY_LIFECYCLE_STATUSES.map((s) => [s, DISPATCHABLE[s]] as const))(
    '%s -> %s',
    (lifecycleStatus, expected) => {
      expect(isPropertyDispatchable({ lifecycleStatus })).toBe(expected);
    },
  );

  it('a prospect is never dispatchable, so it generates no board jobs', () => {
    expect(isPropertyDispatchable({ lifecycleStatus: 'prospect' })).toBe(false);
  });

  it('an unset status still reads as active (legacy properties)', () => {
    expect(getPropertyLifecycleStatus({})).toBe('active');
    expect(isPropertyDispatchable({})).toBe(true);
  });

  it('getPropertyLifecycleStatus returns prospect as stored', () => {
    expect(getPropertyLifecycleStatus({ lifecycleStatus: 'prospect' })).toBe('prospect');
  });
});
