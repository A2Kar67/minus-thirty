import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/sofia-sans";
import "@fontsource-variable/sofia-sans-extra-condensed";
import "./globals.css";

export const metadata: Metadata = {
  title: "Minus Thirty",
  description:
    "A tabletop exercise for winter heat failures. Agents argue over scarce equipment, a simulation checks the plan, a person approves it.",
};

export const viewport: Viewport = { themeColor: "#050b16", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
