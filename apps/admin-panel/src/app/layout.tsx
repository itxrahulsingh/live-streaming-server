// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import "./globals.css";
import type { Metadata } from "next";
import { Inter } from "next/font/google";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: { default: "Kliff RTC — Control Center", template: "%s · Kliff RTC" },
  description: "RTC infrastructure management console",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
