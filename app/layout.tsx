import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EOS Command | External Operation Service",
  description: "EOS operations, operator progression, and mission command portal.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
