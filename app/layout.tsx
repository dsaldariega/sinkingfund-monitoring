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
    default: "PondoTa",
    template: "%s | PondoTa",
  },
  description:
    "PondoTa — a shared fund and loan tracker.",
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
