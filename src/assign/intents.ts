/** App assignment intents, and the one Intune applies when several reach a device. */
export type Intent = 'Required' | 'Available' | 'Uninstall' | 'AvailableWithoutEnrollment';

export const INTENT_LABEL: Record<Intent, string> = {
  Required: 'Required', Available: 'Available', Uninstall: 'Uninstall', AvailableWithoutEnrollment: 'Available without enrollment',
};

/** The intent of one Graph assignment; an assignment without one counts as Required. */
export function intentOf(graphIntent: string | undefined): Intent {
  switch (graphIntent) {
    case 'available': return 'Available';
    case 'uninstall': return 'Uninstall';
    case 'availableWithoutEnrollment': return 'AvailableWithoutEnrollment';
    default: return 'Required';
  }
}

/** Intents that reach the device through groups of one kind: Required wins and merges with Available, then Uninstall, then Available. */
function withinKind(s: Set<Intent>): Intent[] {
  if (s.has('Required')) return s.has('Available') ? ['Required', 'Available'] : ['Required'];
  if (s.has('Uninstall')) return ['Uninstall'];
  if (s.has('Available')) return ['Available'];
  if (s.has('AvailableWithoutEnrollment')) return ['AvailableWithoutEnrollment'];
  return [];
}

/**
 * The intents Intune applies, from the intents that reach the device through user groups and through device groups,
 * per Microsoft's table "How conflicts between app intents are resolved"
 * (learn.microsoft.com/intune/app-management/deployment/assign-groups). Combinations the table leaves out follow the
 * same order. Intune decides the intent before it evaluates assignment filters.
 */
export function winningIntents(user: Set<Intent>, device: Set<Intent>): Intent[] {
  const u = withinKind(user);
  const d = withinKind(device);
  if (u.length === 0) return d;
  if (d.length === 0) return u;
  const any = new Set([...u, ...d]);
  const withoutEnrollment: Intent[] = u.includes('AvailableWithoutEnrollment') ? ['AvailableWithoutEnrollment'] : [];
  if (any.has('Required')) return ['Required', ...(any.has('Available') ? ['Available' as const] : []), ...withoutEnrollment];
  // A user Available wins over a device Uninstall: the app stays in Company Portal.
  if (u.includes('Available')) return ['Available'];
  if (any.has('Uninstall')) return ['Uninstall', ...withoutEnrollment];
  return any.has('Available') ? ['Available'] : withoutEnrollment;
}
