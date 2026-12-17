import type React from "react";
import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { ThemeProvider } from "@/components/theme-provider";
import { MapThemeProvider } from "@/components/site/map-theme";
import { AppShell } from "@/components/site/app-shell";
import { getSiteUrl } from "@/lib/site-url";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-fraunces",
  axes: ["opsz"],
});

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "How well do you know Toronto? · TorontoGuessr",
    template: "%s · TorontoGuessr",
  },
  description:
    "A Street View guessing game for Toronto. Read the street signs, storefronts and skyline, then pin where you think you are. Five rounds, a daily challenge, and rooms to play with friends.",
  keywords: [
    "Toronto",
    "GeoGuessr",
    "Street View",
    "geography game",
    "map game",
    "the 6ix",
  ],
  authors: [{ name: "Yanzhen Chen", url: "https://github.com/YheChen" }],
  creator: "Yanzhen Chen",
  applicationName: "TorontoGuessr",
  openGraph: {
    type: "website",
    url: siteUrl,
    title: "How well do you know Toronto? · TorontoGuessr",
    description:
      "Drop into Toronto Street View, read the city, and pin your guess across five rounds.",
    siteName: "TorontoGuessr",
    images: [
      {
        url: "/TorontoGuessrThumbnail.webp",
        width: 1200,
        height: 630,
        alt: "TorontoGuessr",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "How well do you know Toronto? · TorontoGuessr",
    description:
      "Drop into Toronto Street View, read the city, and pin your guess across five rounds.",
    images: ["/TorontoGuessrThumbnail.webp"],
  },
  icons: {
    icon: "/favicon.ico",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f4" },
    { media: "(prefers-color-scheme: dark)", color: "#111822" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${fraunces.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Warm up Google Maps origins before the game page needs them. */}
        <link rel="preconnect" href="https://maps.googleapis.com" />
        <link rel="preconnect" href="https://maps.gstatic.com" />
        <link
          rel="dns-prefetch"
          href="https://streetviewpixels-pa.googleapis.com"
        />
        <script
          async
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1882742970007273"
          crossOrigin="anonymous"
        ></script>
        <script
          defer
          src="https://cloud.umami.is/script.js"
          data-website-id="aabe665b-45c4-4c8e-98fb-e0d6265a3509"
        ></script>
      </head>
      <body className="font-sans">
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
          disableTransitionOnChange
        >
          <MapThemeProvider>
            <AppShell>{children}</AppShell>
          </MapThemeProvider>
        </ThemeProvider>
        <SpeedInsights />
      </body>
    </html>
  );
}
