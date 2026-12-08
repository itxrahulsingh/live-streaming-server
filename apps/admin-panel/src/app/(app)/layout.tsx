// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";
import NavSidebar from "@/app/NavSidebar";
import MobileNav from "@/components/MobileNav";
import AuthGuard from "@/components/AuthGuard";
import { getSession } from "@/lib/auth";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard checkSession={getSession} loginPath="/login">
      <div className="shell">
        <NavSidebar />
        <main>
          <MobileNav />
          {children}
        </main>
      </div>
    </AuthGuard>
  );
}
