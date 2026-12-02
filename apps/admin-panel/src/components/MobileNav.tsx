// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu, X, Radio, LayoutDashboard, Video, AppWindow, Users,
  Server, KeyRound, Webhook, ClipboardList, LogOut, BookOpen, BarChart2, FileVideo, FlaskConical,
} from "lucide-react";
import { logout } from "@/lib/auth";

const navItems = [
  { label: "Dashboard",      href: "/dashboard",     icon: LayoutDashboard },
  { label: "Sessions",       href: "/rooms",         icon: Video },
  { label: "Participants",   href: "/participants",   icon: Users },
  { label: "Egress",         href: "/egress",        icon: FileVideo },
  { label: "Apps",           href: "/apps",          icon: AppWindow },
  { label: "Nodes",          href: "/nodes",         icon: Server },
  { label: "Analytics",      href: "/analytics",     icon: BarChart2 },
  { label: "Token decoder",  href: "/tokens",        icon: KeyRound },
  { label: "Webhooks",       href: "/webhooks",      icon: Webhook },
  { label: "Audit log",      href: "/audit",         icon: ClipboardList },
  { label: "Developer docs", href: "/developer",     icon: BookOpen },
  { label: "Test Lab",       href: "/test-room",     icon: FlaskConical },
];

export default function MobileNav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [open]);

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  return (
    <>
      <div className="mobile-topbar">
        <div className="mobile-topbar-logo">
          <div className="mobile-topbar-logo-icon">
            <Radio size={14} color="white" strokeWidth={2.5} />
          </div>
          Kliff RTC
        </div>
        <button className="hamburger" onClick={() => setOpen(true)} aria-label="Open navigation">
          <Menu size={18} />
        </button>
      </div>

      {open && (
        <>
          <div className="mobile-nav-overlay" onClick={() => setOpen(false)} />
          <div className="mobile-nav-panel">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px", borderBottom: "1px solid var(--border)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ width: 28, height: 28, background: "var(--accent)", borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Radio size={14} color="white" strokeWidth={2.5} />
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>Kliff RTC</div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Control Center</div>
                </div>
              </div>
              <button className="hamburger" onClick={() => setOpen(false)} aria-label="Close navigation">
                <X size={18} />
              </button>
            </div>

            <nav className="nav" style={{ flex: 1, overflowY: "auto" }}>
              <div className="nav-section-label">Navigation</div>
              {navItems.map(({ label, href, icon: Icon }) => (
                <Link key={href} href={href} className={pathname.startsWith(href) ? "active" : ""}>
                  <Icon size={16} strokeWidth={1.75} />
                  {label}
                </Link>
              ))}
            </nav>

            <div className="sidebar-footer">
              <button onClick={() => void handleLogout()}>
                <LogOut size={16} strokeWidth={1.75} />
                Sign out
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
