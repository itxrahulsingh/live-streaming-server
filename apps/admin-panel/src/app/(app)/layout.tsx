// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import NavSidebar from "@/app/NavSidebar";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell">
      <NavSidebar />
      <main>{children}</main>
    </div>
  );
}
