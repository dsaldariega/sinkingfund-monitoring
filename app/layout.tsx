import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import ThemeProvider from "@/components/theme/ThemeProvider";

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
    icon: "/pondota-logo.webp",
    shortcut: "/pondota-logo.webp",
    apple: "/pondota-logo.webp",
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
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try { const saved = localStorage.getItem("pondota-theme"); if (saved === "dark") { document.documentElement.classList.add("dark"); document.documentElement.style.colorScheme = "dark"; } } catch {}` }} />
      </head>
      <body className="sfm-document-body">
        <ThemeProvider>{children}</ThemeProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
