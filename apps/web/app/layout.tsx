import type { Metadata } from "next";
import "./globals.css";
import PlayerNavigation from "./components/PlayerNavigation";

export const metadata: Metadata = {
  title: "Woo Titan",
  description: "Woo Titan development platform"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <PlayerNavigation />
      </body>
    </html>
  );
}
