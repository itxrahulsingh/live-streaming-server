// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";

type Props = {
  children: React.ReactNode;
  checkSession: () => Promise<unknown>;
  loginPath: string;
};

export default function AuthGuard({ children, checkSession, loginPath }: Props) {
  const router   = useRouter();
  const pathname = usePathname();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    checkSession().then(session => {
      if (!session) {
        router.replace(`${loginPath}?next=${encodeURIComponent(pathname)}`);
      } else {
        setChecked(true);
      }
    });
  }, [router, pathname, checkSession, loginPath]);

  if (!checked) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
        <span className="spinner" style={{ width: 24, height: 24 }} />
      </div>
    );
  }

  return <>{children}</>;
}
