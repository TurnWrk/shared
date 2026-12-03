/**
 * Server-side checklist composition for a new work order: pick the template
 * (explicit `checklistTemplateId`, else the org's per-type default), add the
 * property's amenity inspection sections on a turn, then compose it with any
 * stay-specific items. Pure over already-loaded parts, so every work-order
 * writer — dispatch's API routes and Accept, cortex's auto-accept — composes
 * the same checklist from the same inputs.
 */
import type { ChecklistInputType, ChecklistTemplateSection, WorkOrderChecklist } from '../types/checklist';
import { planForProperty } from '../maintenance/plan';
import { composeWorkOrderChecklist, type ChecklistCustomItemInput } from './compose';
import { templateSections } from './seed';

/** Work-order types that walk the property between stays, so inspect its amenities (TURNWRK-805). */
const AMENITY_INSPECTION_WO_TYPES: ReadonlySet<string> = new Set(['Turnover', 'GuestExperience']);

/** The slice of a `cmms_pmTemplates` doc composition reads. */
export interface ChecklistTemplatePart {
  id: string;
  name?: string;
  sections?: ChecklistTemplateSection[];
  checklistItems?: Array<{ id: string; label: string; inputType: ChecklistInputType }>;
}

export interface WorkOrderChecklistParts {
  workOrder: {
    type: string;
    /** `''` means explicitly no checklist; undefined falls back to the org default. */
    checklistTemplateId?: string;
    checklistCustomItems?: ChecklistCustomItemInput[];
  };
  org: { cmms?: { checklistDefaults?: Record<string, string> } } | null | undefined;
  templates: ChecklistTemplatePart[];
  /**
   * The property doc, or the slice of it composition reads. `amenities` takes
   * classes or free-text labels; unknown ones are ignored.
   */
  property: { supply?: { beds?: number; baths?: number; amenities?: readonly string[] } } | null | undefined;
  now?: number;
}

export function buildWorkOrderChecklistFromParts(args: WorkOrderChecklistParts): WorkOrderChecklist | undefined {
  const templateId = args.workOrder.checklistTemplateId !== undefined
    ? (args.workOrder.checklistTemplateId || undefined)
    : args.org?.cmms?.checklistDefaults?.[args.workOrder.type];

  const template = templateId ? args.templates.find((t) => t.id === templateId) : undefined;
  const sections = template ? templateSections(template) : [];
  // `''` is the dispatcher's "no checklist", so it opts out of these too.
  const turn = AMENITY_INSPECTION_WO_TYPES.has(args.workOrder.type) && args.workOrder.checklistTemplateId !== '';
  const amenitySections = turn ? amenityInspectionSections(args.property?.supply?.amenities) : [];

  return composeWorkOrderChecklist({
    templateSections: [...sections, ...amenitySections],
    customItems: args.workOrder.checklistCustomItems,
    ...(templateId ? { templateId } : {}),
    ...(template?.name ? { templateName: template.name } : {}),
    propertyCounts: {
      beds: args.property?.supply?.beds,
      baths: args.property?.supply?.baths,
    },
    ...(args.now !== undefined ? { seededAt: args.now } : {}),
  });
}

/** The per-turn sections `planForProperty` yields for these amenities. Firestore data arrives cast, so junk is dropped. */
function amenityInspectionSections(amenities: unknown): ChecklistTemplateSection[] {
  if (!Array.isArray(amenities)) return [];
  const labels = amenities.filter((a): a is string => typeof a === 'string');
  return [...planForProperty({ amenities: labels, turnsPerMonth: 0 }).perTurnInspection.sections];
}
