// The guided creation flow: the existing pick screens in a sensible order. Every step can be
// skipped, so the sheet stays the source of truth and the flow is only a shortcut through it.

export const GUIDE_STEPS = [
  { id: 'species', label: 'Species' },
  { id: 'background', label: 'Background' },
  { id: 'class', label: 'Class' },
  { id: 'abilities', label: 'Base ability scores' },
  { id: 'bonuses', label: 'Ability score bonuses' }
] as const;

export type GuideStepId = (typeof GUIDE_STEPS)[number]['id'];

export const isGuideStep = (id: string): id is GuideStepId => GUIDE_STEPS.some((s) => s.id === id);

/** Route for a step of the guide, e.g. `<id>/guide/species`. */
export const guideRoute = (characterId: string, step: GuideStepId) => `${characterId}/guide/${step}`;

/** Position of a step (1-based) and the neighbouring steps; null at either end. */
export function guideNeighbours(step: GuideStepId): { number: number; total: number; previous: GuideStepId | null; next: GuideStepId | null } {
  const i = GUIDE_STEPS.findIndex((s) => s.id === step);
  return {
    number: i + 1,
    total: GUIDE_STEPS.length,
    previous: i > 0 ? GUIDE_STEPS[i - 1].id : null,
    next: i < GUIDE_STEPS.length - 1 ? GUIDE_STEPS[i + 1].id : null
  };
}

export const guideLabel = (step: GuideStepId) => GUIDE_STEPS.find((s) => s.id === step)!.label;
