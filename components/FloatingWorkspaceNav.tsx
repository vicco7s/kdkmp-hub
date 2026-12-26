"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  FileText,
  Flame,
  LayoutGrid,
  Recycle,
  Settings,
  Sparkles,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { isOverflowTabActive, partitionBottomNavItems } from "@/lib/navigation";

export type NavIconName =
  | "building"
  | "users"
  | "sparkles"
  | "file-text"
  | "flame"
  | "recycle"
  | "user-cog"
  | "settings";

export type WorkspaceNavItem = {
  id: string;
  href: string;
  label: string;
  shortLabel: string;
  subtitle: string;
  iconName: NavIconName;
  exact?: boolean;
  badgeCount?: number;
};

const ICON_COMPONENTS: Record<
  NavIconName,
  typeof Building2
> = {
  building: Building2,
  users: Users,
  sparkles: Sparkles,
  "file-text": FileText,
  flame: Flame,
  recycle: Recycle,
  "user-cog": UserCog,
  settings: Settings,
};

/**
 * Renders the Lucide icon associated with a serialized navigation icon name.
 */
export function WorkspaceNavIcon({
  name,
  className,
  size = 18,
}: {
  name: NavIconName;
  className?: string;
  size?: number;
}) {
  const Icon = ICON_COMPONENTS[name];
  return <Icon aria-hidden="true" size={size} className={className} />;
}

function normalizePath(path: string): string {
  const trimmed = path.replace(/\/+$/, "");
  return trimmed.length > 0 ? trimmed : "/";
}

/**
 * Matches `/superadmin` strictly by exact path and subroutes by `/`-bounded prefix.
 */
export function isNavItemActive(
  pathname: string,
  item: Pick<WorkspaceNavItem, "href" | "exact">,
): boolean {
  const current = normalizePath(pathname);
  const target = normalizePath(item.href);

  if (item.exact || target === "/superadmin") {
    return current === target;
  }

  return current === target || current.startsWith(`${target}/`);
}

/**
 * Resolves the single best active navigation item ID for the current pathname.
 */
export function resolveActiveNavId(
  pathname: string,
  items: readonly WorkspaceNavItem[],
): string {
  const normalizedPathname = normalizePath(pathname);
  const exactMatch = items.find(
    (item) => normalizePath(item.href) === normalizedPathname,
  );
  if (exactMatch) {
    return exactMatch.id;
  }

  let bestMatch: WorkspaceNavItem | null = null;
  let bestLength = -1;

  for (const item of items) {
    if (isNavItemActive(pathname, item)) {
      const len = normalizePath(item.href).length;
      if (len > bestLength) {
        bestLength = len;
        bestMatch = item;
      }
    }
  }

  return bestMatch?.id ?? "";
}

function formatNavBadge(count: number): string {
  return count > 99 ? "99+" : String(count);
}

type WorkspaceSidebarNavProps = {
  items: readonly WorkspaceNavItem[];
  activeId: string;
  ariaLabel: string;
};

/**
 * Renders the desktop w-64 vertical navigation link list with active brand styling.
 */
export function WorkspaceSidebarNav({
  items,
  activeId,
  ariaLabel,
}: WorkspaceSidebarNavProps) {
  return (
    <nav aria-label={ariaLabel} className="space-y-1.5">
      {items.map((item) => {
        const isActive = activeId === item.id;
        const badgeCount = item.badgeCount ?? 0;

        return (
          <Link
            key={item.id}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={`flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left text-sm transition ${
              isActive
                ? "bg-brand font-semibold text-white shadow-cta"
                : "font-medium text-ink-muted hover:bg-canvas hover:text-ink"
            }`}
          >
            <WorkspaceNavIcon
              name={item.iconName}
              size={18}
              className={`shrink-0 ${
                isActive ? "text-brand-accent" : "text-ink-placeholder"
              }`}
            />
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {badgeCount > 0 ? (
              <span
                className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                  isActive
                    ? "bg-brand-accent text-brand"
                    : "bg-brand text-white"
                }`}
              >
                {formatNavBadge(badgeCount)}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

type FloatingWorkspaceNavProps = {
  items: readonly WorkspaceNavItem[];
  activeId: string;
  ariaLabel?: string;
};

/**
 * Mobile (5-slot) and tablet (6-slot) floating bottom pill navigation with
 * an overflow `Lainnya` drawer above the capsule.
 */
export function FloatingWorkspaceNav({
  items,
  activeId,
  ariaLabel = "Navigasi Workspace",
}: FloatingWorkspaceNavProps) {
  const [openOverflowKind, setOpenOverflowKind] = useState<
    "mobile" | "tablet" | null
  >(null);

  const mobilePartition = partitionBottomNavItems(items, 5);
  const tabletPartition = partitionBottomNavItems(items, 6);

  const activeOverflowItems =
    openOverflowKind === "tablet"
      ? tabletPartition.overflowItems
      : openOverflowKind === "mobile"
        ? mobilePartition.overflowItems
        : [];

  useEffect(() => {
    if (!openOverflowKind) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenOverflowKind(null);
      }
    }

    function handleResize() {
      setOpenOverflowKind(null);
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleResize);
    };
  }, [openOverflowKind]);

  function renderPillBar(
    partition: ReturnType<typeof partitionBottomNavItems<WorkspaceNavItem>>,
    kind: "mobile" | "tablet",
  ) {
    const isMenuOpen = openOverflowKind === kind;
    const moreActive =
      isMenuOpen || isOverflowTabActive(activeId, partition.overflowItems);
    const hasOverflowBadge = partition.overflowItems.some(
      (item) => (item.badgeCount ?? 0) > 0,
    );

    return (
      <div
        className={`flex items-center justify-between gap-1 rounded-full border border-white/75 bg-white/60 px-2.5 py-2 shadow-[0_12px_32px_color-mix(in_srgb,var(--brand)_14%,transparent),inset_0_1px_1px_rgba(255,255,255,0.85)] ring-1 ring-black/[0.06] backdrop-blur-xl backdrop-saturate-150 ${
          kind === "tablet" ? "mx-auto max-w-xl px-3.5" : "mx-auto max-w-md"
        }`}
      >
        {partition.directItems.map((item) => {
          const isActive = activeId === item.id;
          const badgeCount = item.badgeCount ?? 0;

          return (
            <Link
              key={item.id}
              href={item.href}
              onClick={() => setOpenOverflowKind(null)}
              aria-current={isActive ? "page" : undefined}
              className={`flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full px-1 py-0.5 text-center transition ${
                isActive
                  ? "font-bold text-brand"
                  : "font-medium text-ink/75 hover:text-ink"
              }`}
            >
              <span
                className={`relative inline-flex items-center justify-center rounded-full px-3 py-1 transition-colors ${
                  isActive ? "bg-brand text-white shadow-sm ring-1 ring-white/20" : ""
                }`}
              >
                <WorkspaceNavIcon
                  name={item.iconName}
                  size={19}
                  className="shrink-0"
                />
                {badgeCount > 0 ? (
                  <span className="absolute -right-1.5 -top-1 inline-flex min-w-4 items-center justify-center rounded-full bg-brand-accent px-1 text-[9px] font-bold leading-4 text-brand">
                    {formatNavBadge(badgeCount)}
                  </span>
                ) : null}
              </span>
              <span className="w-full truncate text-[10px] leading-tight sm:text-[11px]">
                {item.shortLabel}
              </span>
            </Link>
          );
        })}

        {partition.hasOverflow ? (
          <button
            type="button"
            aria-expanded={isMenuOpen}
            aria-label="Menu lainnya"
            onClick={() => setOpenOverflowKind(isMenuOpen ? null : kind)}
            className={`flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full px-1 py-0.5 text-center transition ${
              moreActive
                ? "font-bold text-brand"
                : "font-medium text-ink/75 hover:text-ink"
            }`}
          >
            <span
              className={`relative inline-flex items-center justify-center rounded-full px-3 py-1 transition-colors ${
                moreActive ? "bg-brand text-white shadow-sm ring-1 ring-white/20" : ""
              }`}
            >
              <LayoutGrid
                aria-hidden="true"
                size={19}
                className="shrink-0"
              />
              {hasOverflowBadge ? (
                <span
                  aria-hidden="true"
                  className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-brand-accent"
                />
              ) : null}
            </span>
            <span className="w-full truncate text-[10px] leading-tight sm:text-[11px]">
              Lainnya
            </span>
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="lg:hidden">
      {openOverflowKind && activeOverflowItems.length > 0 ? (
        <>
          <div
            aria-hidden="true"
            onClick={() => setOpenOverflowKind(null)}
            className="fixed inset-0 z-30 bg-slate-900/15 backdrop-blur-[1px]"
          />
          <div
            role="menu"
            aria-label="Menu tambahan"
            className="fixed inset-x-4 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+5.1rem)] z-40 mx-auto max-w-md rounded-3xl border border-white/75 bg-white/78 p-2.5 shadow-popover ring-1 ring-black/[0.06] backdrop-blur-xl backdrop-saturate-150"
          >
            <div className="mb-1 flex items-center justify-between border-b border-slate-100 px-2.5 pb-1.5 pt-1">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Menu Lainnya
              </span>
              <button
                type="button"
                onClick={() => setOpenOverflowKind(null)}
                aria-label="Tutup menu lainnya"
                className="grid size-7 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X aria-hidden="true" size={14} />
              </button>
            </div>
            <div className="space-y-1">
              {activeOverflowItems.map((item) => {
                const isActive = activeId === item.id;
                const badgeCount = item.badgeCount ?? 0;

                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    role="menuitem"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setOpenOverflowKind(null)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                      isActive
                        ? "bg-brand-soft text-brand"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className={`grid size-9 shrink-0 place-items-center rounded-xl ${
                        isActive
                          ? "bg-white text-brand shadow-2xs"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      <WorkspaceNavIcon name={item.iconName} size={18} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-sm font-bold leading-tight">
                        <span className="truncate">{item.label}</span>
                        {badgeCount > 0 ? (
                          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold leading-none text-brand-foreground">
                            {formatNavBadge(badgeCount)}
                          </span>
                        ) : null}
                      </span>
                      <span className="block truncate text-[11px] font-medium text-slate-500">
                        {item.subtitle}
                      </span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </>
      ) : null}

      <nav
        aria-label={ariaLabel}
        className="pointer-events-none fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40"
      >
        <div className="pointer-events-auto sm:hidden">
          {renderPillBar(mobilePartition, "mobile")}
        </div>
        <div className="pointer-events-auto hidden sm:block">
          {renderPillBar(tabletPartition, "tablet")}
        </div>
      </nav>
    </div>
  );
}

export default FloatingWorkspaceNav;
