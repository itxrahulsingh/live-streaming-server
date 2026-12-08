// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useRouter } from "next/navigation";
import { LayoutDashboard, AppWindow, Activity, CreditCard, BookOpen } from "lucide-react";
import SidebarNav, { type NavSection } from "@/components/SidebarNav";
import AuthGuard from "@/components/AuthGuard";
import { getClientSession, clientLogout } from "@/lib/client-auth";

const sections: NavSection[] = [
  {
    label: "Account",
    items: [
      { label: "Dashboard", href: "/portal/dashboard", icon: LayoutDashboard },
      { label: "Usage",     href: "/portal/usage",     icon: Activity },
      { label: "Billing",   href: "/portal/billing",   icon: CreditCard },
    ],
  },
  {
    label: "Develop",
    items: [
      { label: "My Apps",   href: "/portal/apps",      icon: AppWindow },
      { label: "API Docs",  href: "/portal/docs",      icon: BookOpen },
    ],
  },
];

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  return (
    <AuthGuard checkSession={getClientSession} loginPath="/portal/login">
      <div className="shell">
        <SidebarNav
          sections={sections}
          logoSub="Client Portal"
          onLogout={async () => { await clientLogout(); router.push("/portal/login"); }}
        />
        <main>{children}</main>
      </div>
    </AuthGuard>
  );
}
