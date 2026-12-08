// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useRouter } from "next/navigation";
import {
  LayoutDashboard, Video, AppWindow, Server, Users,
  Webhook, ClipboardList, KeyRound, BookOpen, BarChart2,
  FileVideo, FlaskConical, Activity, Film, Shield,
  CreditCard, Layers, UserCheck,
} from "lucide-react";
import SidebarNav, { type NavSection } from "@/components/SidebarNav";
import { logout } from "@/lib/auth";

const sections: NavSection[] = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard",    href: "/dashboard",   icon: LayoutDashboard },
      { label: "Analytics",    href: "/analytics",   icon: BarChart2 },
      { label: "Usage",        href: "/usage",       icon: Activity },
    ],
  },
  {
    label: "Clients",
    items: [
      { label: "Clients",      href: "/clients",     icon: UserCheck },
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
  const router = useRouter();
  return (
    <SidebarNav
      sections={sections}
      logoSub="Control Center"
      onLogout={async () => { await logout(); router.push("/login"); }}
    />
  );
}
