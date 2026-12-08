// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Generic sidebar — used by both admin layout and client portal layout.
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Radio, LogOut, type LucideIcon } from "lucide-react";

export type NavItem    = { label: string; href: string; icon: LucideIcon };
export type NavSection = { label: string; items: NavItem[] };

type Props = {
  sections: NavSection[];
  logoSub?: string;
  onLogout: () => void;
};

export default function SidebarNav({ sections, logoSub = "Control Center", onLogout }: Props) {
  const pathname = usePathname();

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <div className="sidebar-logo-icon">
          <Radio size={16} color="white" strokeWidth={2.5} />
        </div>
        <div>
          <div className="sidebar-logo-text">Kliff RTC</div>
          <div className="sidebar-logo-sub">{logoSub}</div>
        </div>
      </div>

      <nav className="nav">
        {sections.map(section => (
          <div key={section.label}>
            <div className="nav-section-label">{section.label}</div>
            {section.items.map(({ label, href, icon: Icon }) => (
              <Link key={href} href={href} className={pathname.startsWith(href) ? "active" : ""}>
                <Icon size={16} strokeWidth={1.75} />
                {label}
              </Link>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <button onClick={onLogout}>
          <LogOut size={16} strokeWidth={1.75} />
          Sign out
        </button>
      </div>
    </aside>
  );
}
