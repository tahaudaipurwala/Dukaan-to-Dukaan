import type { SupplierProfile } from '@dukaan/commerce-domain';
import {
  parseSupplierProfileId,
  PROFILE_DESCRIPTORS,
  resolveSupplierProfile,
} from './index.js';
import type { ProfileDescriptor } from './index.js';

export interface ActiveWholesalerConfig {
  readonly profile: SupplierProfile;
  readonly descriptor: ProfileDescriptor;
}

export function getActiveWholesalerConfig(): ActiveWholesalerConfig {
  const envProfile = import.meta.env.VITE_SUPPLIER_PROFILE;
  const envOrigin = import.meta.env.VITE_SUPPLIER_ORIGIN;

  const profileId = parseSupplierProfileId(envProfile);
  const browserOrigin =
    typeof window !== 'undefined' &&
    window.location?.origin &&
    (window.location.origin.startsWith('http://') || window.location.origin.startsWith('https://'))
      ? window.location.origin
      : undefined;

  const originOverride =
    envOrigin && envOrigin.trim().length > 0 ? envOrigin : browserOrigin;
  const profile = resolveSupplierProfile(profileId, originOverride);
  const baseDesc = PROFILE_DESCRIPTORS[profileId];
  const networkName = profileId === 'SUPPLIER_BETA' ? 'wholesaler_beta' : 'wholesaler_alpha';

  return {
    profile,
    descriptor: {
      ...baseDesc,
      networkName,
      manifestPath: '/agent-manifest.json',
    },
  };
}