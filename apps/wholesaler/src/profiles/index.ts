import type { SupplierProfile, SupplierProfileId } from '@dukaan/commerce-domain';
import { SUPPLIER_ALPHA_PROFILE, SUPPLIER_BETA_PROFILE } from '@dukaan/test-fixtures';

export const SUPPORTED_SUPPLIER_PROFILES: Readonly<Record<SupplierProfileId, SupplierProfile>> = {
  SUPPLIER_ALPHA: SUPPLIER_ALPHA_PROFILE,
  SUPPLIER_BETA: SUPPLIER_BETA_PROFILE,
};

export interface ProfileDescriptor {
  readonly shortBadge: string;
  readonly positioning: string;
  readonly networkName: string;
  readonly manifestPath: string;
}

export const PROFILE_DESCRIPTORS: Readonly<Record<SupplierProfileId, ProfileDescriptor>> = {
  SUPPLIER_ALPHA: {
    shortBadge: 'ALPHA · Bulk Freight',
    positioning: 'High inventory depth and steeper bulk tiers; 36-48 hr standard freight.',
    networkName: 'metro-wholesale-network',
    manifestPath: '/agent-manifest.json',
  },
  SUPPLIER_BETA: {
    shortBadge: 'BETA · Express Van',
    positioning: 'Fast 6-10 hr dispatch and higher reliability; tighter stock and margins.',
    networkName: 'quicksupply-express-network',
    manifestPath: '/agent-manifest.json',
  },
};

export function parseSupplierProfileId(raw: string | undefined): SupplierProfileId {
  if (!raw || raw.trim().length === 0) {
    return 'SUPPLIER_ALPHA';
  }
  const normalised = raw.trim().toUpperCase();
  if (normalised === 'SUPPLIER_ALPHA' || normalised === 'SUPPLIER_BETA') {
    return normalised;
  }
  throw new Error(
    `Unsupported supplier profile "${raw}". Expected SUPPLIER_ALPHA or SUPPLIER_BETA.`,
  );
}

function validateHttpOrigin(origin: string): string {
  const trimmed = origin.trim();
  const parsed = new URL(trimmed);
  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.origin !== trimmed) {
    throw new Error(
      `Invalid origin override "${origin}". Provide an exact origin like "https://alpha.example.com".`,
    );
  }
  return parsed.origin;
}

export function resolveSupplierProfile(
  profileId: SupplierProfileId,
  originOverride?: string,
): SupplierProfile {
  const base = SUPPORTED_SUPPLIER_PROFILES[profileId];
  if (!originOverride || originOverride.trim().length === 0) {
    return base;
  }
  return {
    ...base,
    supplierOrigin: validateHttpOrigin(originOverride),
  };
}
