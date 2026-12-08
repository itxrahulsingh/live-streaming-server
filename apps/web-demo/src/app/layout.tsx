import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kliff RTC — Live Demo",
  description: "Test your Kliff RTC live session",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
