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
  const originOverride = envOrigin && envOrigin.trim().length > 0 ? envOrigin : undefined;
  const profile = resolveSupplierProfile(profileId, originOverride);

  return {
    profile,
    descriptor: PROFILE_DESCRIPTORS[profileId],
  };
}
