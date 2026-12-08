// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, Video, AppWindow, Server, Users,
  Webhook, ClipboardList, LogOut, Radio, KeyRound, BookOpen, BarChart2, FileVideo, FlaskConical, Activity, Film, Shield, CreditCard, Layers,
} from "lucide-react";
import { logout } from "@/lib/auth";

const navSections = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard",    href: "/dashboard",   icon: LayoutDashboard },
      { label: "Analytics",    href: "/analytics",   icon: BarChart2 },
      { label: "Usage",        href: "/usage",       icon: Activity },
    ],
  },
  {
    label: "Live",
    items: [
      { label: "Sessions",     href: "/rooms",       icon: Video },
      { label: "Participants", href: "/participants", icon: Users },
      { label: "Egress",       href: "/egress",      icon: FileVideo },
      { label: "Recordings",   href: "/recordings",  icon: Film },
    ],
  },
  {
    label: "Billing",
    items: [
      { label: "Plans",         href: "/plans",         icon: Layers },
      { label: "Subscriptions", href: "/subscriptions", icon: CreditCard },
    ],
  },
  {
    label: "Config",
    items: [
      { label: "Apps",         href: "/apps",        icon: AppWindow },
      { label: "Nodes",        href: "/nodes",       icon: Server },
      { label: "Webhooks",     href: "/webhooks",    icon: Webhook },
      { label: "Audit log",    href: "/audit",       icon: ClipboardList },
    ],
  },
  {
    label: "Tools",
    items: [
      { label: "Token decoder",  href: "/tokens",    icon: KeyRound },
      { label: "Developer docs", href: "/developer", icon: BookOpen },
      { label: "Test room",      href: "/test-room", icon: FlaskConical },
      { label: "TURN test",      href: "/turn-test", icon: Shield },
    ],
  },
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
        {navSections.map(section => (
          <div key={section.label}>
            <div className="nav-section-label">{section.label}</div>
            {section.items.map(({ label, href, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={pathname.startsWith(href) ? "active" : ""}
              >
                <Icon size={16} strokeWidth={1.75} />
                {label}
              </Link>
            ))}
          </div>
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
