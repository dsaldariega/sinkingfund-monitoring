import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});


export const metadata: Metadata = {
  title: {
    default: "Sinking Fund Monitoring",
    template: "%s | Sinking Fund Monitoring",
  },
  description:
    "A simple way to manage sinking fund groups, member contributions, and loans.",
  icons: {
    icon: "/sf-logo.svg",
    shortcut: "/sf-logo.svg",
    apple: "/sf-logo.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="sfm-document-body">
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
