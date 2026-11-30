import { appProtectionSource } from './appProtection';
import { appsSource } from './apps';
import { complianceSource } from './compliance';
import { enrollmentSource } from './enrollment';
import { scriptsSource } from './scripts';
import type { SectionSource } from './sections';
import type { SectionId } from './types';

export const SOURCES: Partial<Record<SectionId, SectionSource>> = {
  compliance: complianceSource,
  apps: appsSource,
  scripts: scriptsSource,
  enrollment: enrollmentSource,
  appProtection: appProtectionSource,
};
