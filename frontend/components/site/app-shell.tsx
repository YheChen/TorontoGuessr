import type { ReactNode } from "react";
import { AdConsent } from "@/components/site/ad-consent";
import { Navbar } from "@/components/site/navbar";
import { Footer } from "@/components/site/footer";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col">
      <a
        href="#main-content"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-4 focus-visible:top-4 focus-visible:z-60 focus-visible:rounded-lg focus-visible:bg-card focus-visible:px-4 focus-visible:py-2 focus-visible:text-sm focus-visible:font-medium focus-visible:shadow-elevated focus-visible:ring-2 focus-visible:ring-ring"
      >
        Skip to content
      </a>
      <Navbar />
      <main
        id="main-content"
        tabIndex={-1}
        className="relative z-10 flex flex-1 flex-col bg-background outline-hidden"
      >
        {children}
      </main>
      <Footer />
      <AdConsent />
    </div>
  );
}
