import type { EnabledModules } from "./auth/modules.ts";
import { MODULE_META, isModuleEnabled } from "./auth/modules.ts";

const WORKSPACE_LANDING_PRIORITY = [
  "dokumen",
  "subsidi_warga",
  "bank_jelantah",
] as const;

/**
 * Resolves the safe landing route inside `/k/[slug]` based on enabled modules,
 * falling back to `/k/[slug]/pengaturan` to avoid redirect loops when all modules are off.
 */
export function resolveWorkspaceLandingPath(
  slug: string,
  modules: EnabledModules,
): string {
  for (const key of WORKSPACE_LANDING_PRIORITY) {
    if (isModuleEnabled(modules, key)) {
      const segment = MODULE_META[key].pathSegment;
      if (segment) {
        return `/k/${slug}/${segment}`;
      }
    }
  }

  return `/k/${slug}/pengaturan`;
}

/**
 * Partitions navigation items into direct bottom-bar slots and an overflow group
 * so mobile (5 slots) and tablet (6 slots) pills reserve the last slot for `Lainnya`.
 */
export function partitionBottomNavItems<T>(
  items: readonly T[],
  maxSlots: number,
): { directItems: T[]; overflowItems: T[]; hasOverflow: boolean } {
  if (maxSlots <= 0) {
    return {
      directItems: [],
      overflowItems: [...items],
      hasOverflow: items.length > 0,
    };
  }

  if (items.length <= maxSlots) {
    return {
      directItems: [...items],
      overflowItems: [],
      hasOverflow: false,
    };
  }

  const directCount = Math.max(0, maxSlots - 1);
  return {
    directItems: items.slice(0, directCount),
    overflowItems: items.slice(directCount),
    hasOverflow: true,
  };
}

/**
 * Returns true if the currently active navigation ID resides inside the overflow list.
 */
export function isOverflowTabActive<T extends { id: string }>(
  activeId: string,
  overflowItems: readonly T[],
): boolean {
  return overflowItems.some((item) => item.id === activeId);
}
