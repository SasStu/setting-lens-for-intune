import type { Profile } from '../core/types';

const UPDATE_TYPES = /^#microsoft\.graph\.(windowsUpdateForBusinessConfiguration|iosUpdateConfiguration|macOSSoftwareUpdateConfiguration)$/i;

/** Update policies get their own section; every other profile stays in Configuration. */
export const isUpdateProfile = (p: Profile) => p.type === 'WindowsUpdate' || UPDATE_TYPES.test(p.link?.odataType ?? '');
