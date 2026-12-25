import type React from "react";
import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { MapThemeProvider } from "@/components/site/map-theme";
import { AppShell } from "@/components/site/app-shell";
import { SpeedInsights } from "@/components/site/speed-insights";
import { ADS_ENABLED, ADSENSE_CLIENT } from "@/lib/ads";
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
        width: 1280,
        height: 853,
        alt: "The Toronto sign at Nathan Phillips Square",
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
  // Lets AdSense confirm who owns the site. Its script would do that too, but
  // that only loads once a visitor allows ads (components/site/ad-consent.tsx).
  other: ADS_ENABLED ? { "google-adsense-account": ADSENSE_CLIENT } : {},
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
        {/* Counts visits without cookies, so it does not wait for consent. The
            hash is left out because a sign-in link carries its tokens there. */}
        <script
          defer
          src="https://cloud.umami.is/script.js"
          data-website-id="aabe665b-45c4-4c8e-98fb-e0d6265a3509"
          data-exclude-hash="true"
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
