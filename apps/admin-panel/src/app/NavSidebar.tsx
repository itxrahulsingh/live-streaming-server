// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, Video, AppWindow, Server, Users,
  Webhook, ClipboardList, LogOut, Radio, KeyRound, BookOpen, BarChart2, FileVideo, FlaskConical, Activity,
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
  { label: "Usage",          href: "/usage",         icon: Activity },
  { label: "Token decoder",  href: "/tokens",        icon: KeyRound },
  { label: "Webhooks",       href: "/webhooks",      icon: Webhook },
  { label: "Audit log",      href: "/audit",         icon: ClipboardList },
  { label: "Developer docs", href: "/developer",     icon: BookOpen },
  { label: "Test room",      href: "/test-room",     icon: FlaskConical },
];

export default function NavSidebar() {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <div className="sidebar-logo-icon">
          <Radio size={16} color="white" strokeWidth={2.5} />
        </div>
        <div>
          <div className="sidebar-logo-text">Kliff RTC</div>
          <div className="sidebar-logo-sub">Control Center</div>
        </div>
      </div>

      <nav className="nav">
        <div className="nav-section-label">Navigation</div>
        {navItems.map(({ label, href, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={pathname.startsWith(href) ? "active" : ""}
          >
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
    </aside>
  );
}
