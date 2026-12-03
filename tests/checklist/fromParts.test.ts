/**
 * `buildWorkOrderChecklistFromParts` — moved here from dispatch
 * (lib/dispatch/checklistCompose.ts) by TURNWRK-737 so cortex's auto-accept
 * composes the same checklist a human Accept does.
 */
import { describe, expect, it } from 'vitest';
import { buildWorkOrderChecklistFromParts } from '../../src/checklist';
import { planForProperty } from '../../src/maintenance';
import type { Property } from '../../src/types/property';

const template = {
  id: 'tpl-guest',
  name: 'Guest baseline',
  sections: [
    {
      id: 'amenities',
      title: 'Amenities',
      items: [{ id: 'wifi', label: 'Wi-Fi check', inputType: 'checkbox' as const }],
    },
  ],
};

describe('buildWorkOrderChecklistFromParts', () => {
  it('composes template sections with stay-specific items', () => {
    const checklist = buildWorkOrderChecklistFromParts({
      workOrder: {
        type: 'GuestExperience',
        checklistTemplateId: 'tpl-guest',
        checklistCustomItems: [{ label: 'Anniversary setup' }],
      },
      org: null,
      templates: [template],
      property: null,
      now: 1,
    });
    expect(checklist?.sections.map((s) => s.title)).toEqual(['Amenities', 'Stay-specific']);
    expect(checklist?.sections[1].items[0].label).toBe('Anniversary setup');
  });

  it('supports custom-only checklists when no template resolves', () => {
    const checklist = buildWorkOrderChecklistFromParts({
      workOrder: { type: 'GuestExperience', checklistCustomItems: [{ label: 'Extra crib' }] },
      org: null,
      templates: [],
      property: null,
    });
    expect(checklist?.sections).toHaveLength(1);
    expect(checklist?.sections[0].items[0].label).toBe('Extra crib');
  });

  it("falls back to the org's per-type default, and '' means explicitly none", () => {
    const org = { cmms: { checklistDefaults: { Repair: 'tpl-guest' } } };
    const parts = { org, templates: [template], property: null, now: 1 };
    expect(buildWorkOrderChecklistFromParts({ ...parts, workOrder: { type: 'Repair' } })?.templateId).toBe('tpl-guest');
    expect(buildWorkOrderChecklistFromParts({ ...parts, workOrder: { type: 'Repair', checklistTemplateId: '' } })).toBeUndefined();
  });
});

describe('buildWorkOrderChecklistFromParts: amenity inspection sections (TURNWRK-805)', () => {
  const poolAndHotTub = { supply: { beds: 2, baths: 1, amenities: ['pool', 'hot-tub'] } };
  const base = { org: null, templates: [template], now: 1 };
  const ids = (c: ReturnType<typeof buildWorkOrderChecklistFromParts>) => c?.sections.map((s) => s.id);

  it('adds a section per amenity on a Turnover, after the template and before stay-specific items', () => {
    const checklist = buildWorkOrderChecklistFromParts({
      ...base,
      workOrder: { type: 'Turnover', checklistTemplateId: 'tpl-guest', checklistCustomItems: [{ label: 'Extra crib' }] },
      property: poolAndHotTub,
    });
    expect(ids(checklist)).toEqual(['amenities', 'amenity.pool', 'amenity.hot-tub', 'stay-specific']);
    expect(checklist?.templateId).toBe('tpl-guest');
  });

  it("copies planForProperty's per-turn sections item for item", () => {
    const planned = planForProperty({ amenities: ['pool', 'hot-tub'], turnsPerMonth: 0 }).perTurnInspection.sections;
    const checklist = buildWorkOrderChecklistFromParts({
      ...base,
      workOrder: { type: 'GuestExperience' },
      property: poolAndHotTub,
    });
    expect(checklist?.sections.map((s) => ({ id: s.id, title: s.title, labels: s.items.map((i) => i.label) }))).toEqual(
      planned.map((s) => ({ id: s.id, title: s.title, labels: s.items.map((i) => i.label) })),
    );
    expect(checklist?.sections[0].items[0].id).toBe(`amenity.pool.${planned[0].items[0].id}`);
  });

  it('gives a GuestExperience work order the sections with no template at all', () => {
    const checklist = buildWorkOrderChecklistFromParts({ ...base, workOrder: { type: 'GuestExperience' }, property: poolAndHotTub });
    expect(ids(checklist)).toEqual(['amenity.pool', 'amenity.hot-tub']);
    expect(checklist?.templateId).toBeUndefined();
  });

  it('gives a Repair work order none', () => {
    const repair = buildWorkOrderChecklistFromParts({
      ...base,
      workOrder: { type: 'Repair', checklistTemplateId: 'tpl-guest' },
      property: poolAndHotTub,
    });
    expect(ids(repair)).toEqual(['amenities']);
    expect(buildWorkOrderChecklistFromParts({ ...base, workOrder: { type: 'Repair' }, property: poolAndHotTub })).toBeUndefined();
  });

  it("honours '' (the dispatcher chose no checklist): no amenity sections either", () => {
    const checklist = buildWorkOrderChecklistFromParts({
      ...base,
      workOrder: { type: 'Turnover', checklistTemplateId: '' },
      property: poolAndHotTub,
    });
    expect(checklist).toBeUndefined();
  });

  it('composes a property with no amenities exactly as before', () => {
    const workOrder = { type: 'Turnover', checklistTemplateId: 'tpl-guest', checklistCustomItems: [{ label: 'Extra crib' }] };
    const without = buildWorkOrderChecklistFromParts({ ...base, workOrder, property: { supply: { beds: 2, baths: 1 } } });
    for (const property of [
      { supply: { beds: 2, baths: 1, amenities: [] } },
      { supply: { beds: 2, baths: 1, amenities: ['helipad', 'Free parking'] } },
    ]) {
      expect(buildWorkOrderChecklistFromParts({ ...base, workOrder, property })).toEqual(without);
    }
    expect(ids(without)).toEqual(['amenities', 'stay-specific']);
    expect(buildWorkOrderChecklistFromParts({ ...base, workOrder: { type: 'Turnover' }, property: { supply: {} } })).toBeUndefined();
  });

  it('ignores unknown amenities and junk entries, keeping the known ones', () => {
    const checklist = buildWorkOrderChecklistFromParts({
      ...base,
      workOrder: { type: 'Turnover' },
      // Firestore data arrives cast, not validated.
      property: { supply: { amenities: ['helipad', 42, 'Private hot tub', null] as unknown as string[] } },
    });
    expect(ids(checklist)).toEqual(['amenity.hot-tub']);
  });

  it('takes a whole Property document as its property part', () => {
    const property: Property = {
      id: 'p1',
      orgId: 'o1',
      address: 'example address',
      externalListingUrl: 'https://example.com/listing/1',
      supply: { amenities: ['pool'] },
      createdAt: 0,
      updatedAt: 0,
    };
    const checklist = buildWorkOrderChecklistFromParts({ ...base, workOrder: { type: 'Turnover' }, property });
    expect(ids(checklist)).toEqual(['amenity.pool']);
  });
});
