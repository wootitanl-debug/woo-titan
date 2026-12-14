import type { Metadata } from "next";
import "./globals.css";
import "./reference-styles/game-pdf-match.css";
import "./reference-styles/wallet-subpage.css";
import "./reference-styles/home-lobby.css";
import "./reference-styles/auth.css";

export const metadata: Metadata = {
  title: "Woo Titan",
  description: "Woo Titan development platform"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
