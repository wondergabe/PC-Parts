import type { ReactNode } from "react";
import { bodyFont, displayFont, monoFont } from "./fonts";
import "./globals.css";

export const metadata = {
  title: "Anvil",
  description: "PC part compatibility, measured rather than guessed.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  // `data-theme` is stamped here by P5 Task 3. Until then the document carries
  // no explicit theme and follows `prefers-color-scheme`.
  return (
    <html lang="en" className={`${displayFont.variable} ${bodyFont.variable} ${monoFont.variable}`}>
      <body>{children}</body>
    </html>
  );
}
