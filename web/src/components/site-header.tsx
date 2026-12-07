"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { copy } from "@/copy";
import { GITHUB_URL } from "@/lib/links";
import { LogoMark } from "./logo";

const links = [
  { href: "/#how", label: copy.nav.how },
  { href: "/proof", label: copy.nav.proof },
  { href: "/agent", label: copy.nav.agent },
] as const;

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const current = (href: string) => (href === "/proof" || href === "/agent") && pathname.startsWith(href);

  return (
    <header className="sticky top-0 z-30 bg-void/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-5 md:px-8">
        <Link href="/" className="heading flex items-center gap-2.5 text-[22px] leading-none" aria-label={`${copy.brand.name} home`}>
          <LogoMark />
          {copy.brand.name}
        </Link>
        <nav aria-label={copy.nav.primary} className="hidden items-center gap-7 md:flex">
          {links.map((link) => (
            <Link key={link.href} href={link.href} aria-current={current(link.href) ? "page" : undefined} className="text-[15px] text-ash transition-colors hover:text-quartz aria-[current=page]:text-quartz">
              {link.label}
            </Link>
          ))}
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="text-[15px] text-ash transition-colors hover:text-quartz">
            {copy.nav.github}
            <span className="sr-only"> {copy.footer.external}</span>
          </a>
          <Link href="/proof#live" className="btn btn-solid">
            {copy.nav.run}
          </Link>
        </nav>
        <button
          ref={button}
          type="button"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-pewter md:hidden"
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? copy.nav.closeMenu : copy.nav.openMenu}
          onClick={() => setOpen((value) => !value)}
        >
          <span aria-hidden className="relative block h-3 w-4">
            <span className={`absolute left-0 h-px w-4 bg-quartz transition-transform duration-200 ${open ? "top-1.5 rotate-45" : "top-0"}`} />
            <span className={`absolute left-0 h-px w-4 bg-quartz transition-transform duration-200 ${open ? "top-1.5 -rotate-45" : "top-3"}`} />
          </span>
        </button>
      </div>
      <nav id="mobile-menu" aria-label={copy.nav.primary} hidden={!open} className="border-t border-edge bg-void px-5 pb-6 md:hidden">
        <ul className="flex flex-col">
          {links.map((link) => (
            <li key={link.href} className="border-b border-edge">
              <Link href={link.href} onClick={() => setOpen(false)} aria-current={current(link.href) ? "page" : undefined} className="flex min-h-14 items-center text-[17px] aria-[current=page]:underline">
                {link.label}
              </Link>
            </li>
          ))}
          <li className="border-b border-edge">
            <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="flex min-h-14 items-center text-[17px]">
              {copy.nav.github}
              <span className="sr-only"> {copy.footer.external}</span>
            </a>
          </li>
        </ul>
        <Link href="/proof#live" onClick={() => setOpen(false)} className="btn btn-solid mt-6 w-full">
          {copy.nav.run}
        </Link>
      </nav>
    </header>
  );
}
