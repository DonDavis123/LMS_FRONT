"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Contact2, Home, Menu, Phone, SquareCheckBig, Users as UsersIcon } from "lucide-react";
import { CALLS_ENABLED } from "@/features/calls/config";

interface MobileBottomNavProps {
  /** Opens the full navigation drawer (Companies, Activities, Admin …). */
  onOpenMenu: () => void;
  isMenuOpen: boolean;
}

const TABS = [
  { href: "/dashboard", label: "Home", icon: Home, exact: true },
  { href: "/dashboard/leads", label: "Leads", icon: UsersIcon, exact: false },
  { href: "/dashboard/contacts", label: "Contacts", icon: Contact2, exact: false },
  { href: "/dashboard/tasks", label: "Tasks", icon: SquareCheckBig, exact: false },
  // Same feature switch as the sidebar: when Calls is off its slot goes back to "Menu".
  ...(CALLS_ENABLED ? [{ href: "/dashboard/calls", label: "Calls", icon: Phone, exact: false }] : []),
];

/**
 * Phone-only tab bar (hidden by CSS from 768px up). The five most-used
 * sections are one tap away; the full sidebar drawer (Deals, Companies,
 * Activities, Admin …) opens from the toggle button in the top bar. It is a normal flex child of the shell — not fixed — so the
 * page content ends exactly where the bar begins.
 */
export default function MobileBottomNav({ onOpenMenu, isMenuOpen }: MobileBottomNavProps) {
  const pathname = usePathname();

  return (
    <nav className="lp-bottom-nav" aria-label="Quick navigation">
      {TABS.map(({ href, label, icon: Icon, exact }) => {
        const active = exact ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className="lp-bottom-nav__item"
          >
            <span className="lp-bottom-nav__icon">
              <Icon size={20} strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
            </span>
            {label}
          </Link>
        );
      })}
      {!CALLS_ENABLED && (
        <button
          type="button"
          onClick={onOpenMenu}
          aria-expanded={isMenuOpen}
          aria-label="Open full menu"
          className="lp-bottom-nav__item"
        >
          <span className="lp-bottom-nav__icon">
            <Menu size={20} aria-hidden="true" />
          </span>
          Menu
        </button>
      )}
    </nav>
  );
}
