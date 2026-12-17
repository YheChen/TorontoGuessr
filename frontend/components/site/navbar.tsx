"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/site/brand-mark";
import { AccountMenu } from "@/components/site/account-menu";
import { ThemeToggle } from "@/components/theme-toggle";

const links = [
  { href: "/", label: "Home" },
  { href: "/lobby", label: "Multiplayer" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/stats", label: "Stats" },
  { href: "/about", label: "About" },
];

export function Navbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: Event) {
      if (
        event.target instanceof Node &&
        !header.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    const desktop = window.matchMedia("(min-width: 1024px)");
    const close = () => setOpen(false);
    desktop.addEventListener("change", close);
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      desktop.removeEventListener("change", close);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open]);

  const navigation = links.map(({ href, label }) => {
    const active =
      pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        onClick={() => setOpen(false)}
        className={cn(
          "flex items-center py-3 text-sm font-semibold transition-colors hover:text-primary lg:border-b-2 lg:pt-3.5",
          active ? "border-primary text-primary" : "border-transparent",
        )}
      >
        {label}
      </Link>
    );
  });

  return (
    <header ref={header} className="sticky top-0 z-50 border-b bg-background">
      <div className="container flex h-[63px] items-center justify-between gap-2">
        <Link
          href="/"
          aria-label="TorontoGuessr home"
          onClick={() => setOpen(false)}
          className="flex"
        >
          <BrandMark className="text-xl sm:text-[1.4rem]" />
        </Link>
        <nav aria-label="Main" className="hidden h-full gap-7 lg:flex xl:gap-9">
          {navigation}
        </nav>
        <div className="flex items-center gap-1 sm:gap-3">
          <ThemeToggle className="hidden lg:inline-flex" />
          <AccountMenu />
          <Button
            variant="ghost"
            size="icon"
            ref={trigger}
            className="lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-controls="mobile-navigation"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </Button>
        </div>
      </div>
      <nav
        id="mobile-navigation"
        aria-label="Mobile"
        hidden={!open}
        className="absolute inset-x-0 top-full max-h-[calc(100dvh-4rem)] overflow-y-auto border-y bg-background shadow-elevated lg:hidden"
      >
        <div className="container divide-y py-2">
          {navigation}
          <div className="flex items-center justify-between py-2 text-sm font-semibold">
            Colour theme
            <ThemeToggle />
          </div>
        </div>
      </nav>
    </header>
  );
}
