"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Sidebar from "@/features/dashboard/components/Sidebar";
import DashboardHeader from "@/features/dashboard/components/DashboardHeader";
import { authService } from "@/features/auth/services/authService";
import { SavedFilterService } from "@/features/savedFilters/services/SavedFilterService";
import { isPlatformAdmin, type AuthUser } from "@/features/auth/types/auth.types";
import LoadingScreen from "@/shared/components/LoadingScreen";
import MobileBottomNav from "@/features/dashboard/components/MobileBottomNav";
import MobileTableLabels from "@/shared/components/MobileTableLabels";
import { useMediaQuery } from "@/shared/hooks/useMediaQuery";

const SIDEBAR_COLLAPSED_KEY = "crm.sidebar_collapsed";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  // md+ keeps the docked/collapsible sidebar; below it the sidebar becomes
  // an off-canvas drawer so phones get the full width for content.
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    authService.restoreSession().then(async (restoredUser) => {
      if (cancelled) return;
      if (!restoredUser) {
        router.replace("/login");
        return;
      }
      // Platform admins have no company data; they use their own workspace.
      if (isPlatformAdmin(restoredUser)) {
        router.replace("/platform");
        return;
      }
      // Read the user's saved list filters once, before any list screen mounts,
      // so each screen opens already filtered (never rejects, short timeout).
      await SavedFilterService.load();
      if (cancelled) return;
      setUser(restoredUser);
      setIsSidebarCollapsed(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1");
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  // Close the drawer after navigating, and when the viewport grows to desktop.
  useEffect(() => {
    setIsMobileNavOpen(false);
  }, [pathname, isDesktop]);

  useEffect(() => {
    if (!isMobileNavOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsMobileNavOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isMobileNavOpen]);

  function toggleSidebar() {
    if (!isDesktop) {
      setIsMobileNavOpen((prev) => !prev);
      return;
    }
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      return next;
    });
  }

  async function handleLogout() {
    await authService.logout();
    SavedFilterService.reset();
    router.replace("/login");
  }

  if (!user) {
    return <LoadingScreen label="Checking your session…" />;
  }

  return (
    <div className="lp-app-shell lp-has-nav fixed inset-0 flex overflow-hidden bg-paper">
      <MobileTableLabels />
      <Sidebar
        user={user}
        isCollapsed={isDesktop && isSidebarCollapsed}
        isDesktop={isDesktop}
        isMobileOpen={isMobileNavOpen}
        onCloseMobile={() => setIsMobileNavOpen(false)}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <DashboardHeader
          user={user}
          onLogout={handleLogout}
          isSidebarCollapsed={isDesktop ? isSidebarCollapsed : !isMobileNavOpen}
          onToggleSidebar={toggleSidebar}
        />
        {/* Padding lives on an inner wrapper, NOT on the scroll container, so
            sticky headers stick flush to the top edge with no see-through gap. */}
        <main className="lp-page-bg min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="px-2.5 py-3 sm:px-5 sm:py-4">{children}</div>
        </main>
        {!isDesktop && (
          <MobileBottomNav
            isMenuOpen={isMobileNavOpen}
            onOpenMenu={() => setIsMobileNavOpen((prev) => !prev)}
          />
        )}
      </div>
    </div>
  );
}
