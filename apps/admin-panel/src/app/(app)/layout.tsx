// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import NavSidebar from "@/app/NavSidebar";
import MobileNav from "@/components/MobileNav";
import AuthGuard from "@/components/AuthGuard";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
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
