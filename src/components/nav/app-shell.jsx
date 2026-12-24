"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  LayoutDashboard,
  BookOpen,
  Repeat2,
  Layers,
  Users,
  ClipboardCheck,
  TrendingUp,
  Library,
  Settings,
  ShieldCheck,
  Menu,
  Moon,
  Sun,
} from "lucide-react";
import { useTheme } from "next-themes";
import { Logo } from "@/components/brand/logo";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/learn", label: "Learn", icon: BookOpen },
  { href: "/practice", label: "Practice", icon: Repeat2 },
  { href: "/vocabulary", label: "Vocabulary", icon: Layers },
  { href: "/grammar", label: "Grammar", icon: BookOpen },
  { href: "/groups", label: "Study Groups", icon: Users },
  { href: "/assessments", label: "Assessments", icon: ClipboardCheck },
  { href: "/progress", label: "Progress", icon: TrendingUp },
  { href: "/resources", label: "Resources", icon: Library },
  { href: "/settings", label: "Settings", icon: Settings },
];

// The four destinations a learner reaches for most often, surfaced as a
// thumb-reach bottom bar on small screens (section 10). Everything else
// -- including these same four -- stays reachable through the existing
// "Open navigation" sheet, so no destination is bottom-bar-exclusive.
const BOTTOM_NAV_ITEMS = [
  { href: "/dashboard", label: "Today", icon: LayoutDashboard },
  { href: "/learn", label: "Learn", icon: BookOpen },
  { href: "/practice", label: "Practice", icon: Repeat2 },
  { href: "/groups", label: "Groups", icon: Users },
];

export function AppShell({ children }) {
  const pathname = usePathname();
  const { profile, isAdmin, signOut } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();

  const items = isAdmin ? [...NAV_ITEMS, { href: "/admin", label: "Admin", icon: ShieldCheck }] : NAV_ITEMS;

  async function handleSignOut() {
    await signOut();
    router.push("/login");
  }

  return (
    <div className="flex min-h-dvh">
      <a href="#main-content" className="skip-link">Skip to content</a>
      <aside className="hidden md:flex w-60 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground">
        <SidebarContent items={items} pathname={pathname} />
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="flex items-center justify-between border-b px-4 py-3 md:px-6">
          <div className="flex items-center gap-2">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open navigation">
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-64 p-0 bg-sidebar text-sidebar-foreground">
                <SheetTitle className="sr-only">Navigation</SheetTitle>
                <SidebarContent items={items} pathname={pathname} onNavigate={() => setOpen(false)} />
              </SheetContent>
            </Sheet>
            <Logo className="md:hidden" markClassName="size-5" />
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Toggle dark mode"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            >
              <Sun className="size-5 dark:hidden" />
              <Moon className="size-5 hidden dark:block" />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="flex items-center gap-2 px-2" aria-label="Account menu">
                  <Avatar className="size-7">
                    <AvatarFallback>{(profile?.display_name || "?").slice(0, 1).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="hidden sm:inline text-sm">{profile?.display_name || "Learner"}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <Link href="/settings">Settings</Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleSignOut}>Log out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="app-content flex-1 w-full max-w-6xl mx-auto p-4 pb-[calc(11rem+env(safe-area-inset-bottom))] md:p-8 md:pb-8 lg:p-10 bg-background">{children}</main>

        {/* Hidden while the full nav sheet is open: otherwise "Learn" and
            "Practice" would exist twice in the accessibility tree at once
            (sheet + bottom bar), which is both a confusing duplicate
            landmark for screen reader users and breaks getByRole("link")
            lookups in tests that open the sheet before navigating. */}
        {!open && <BottomNav pathname={pathname} onMore={() => setOpen(true)} />}
      </div>
    </div>
  );
}

function SidebarContent({ items, pathname, onNavigate }) {
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5">
        <Logo markClassName="size-6" />
      </div>
      <nav className="flex-1 px-3 space-y-1">
        {items.map((item) => {
          const active = pathname === item.href || pathname?.startsWith(item.href + "/");
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
              className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                active
                  ? "bg-sidebar-primary text-sidebar-primary-foreground"
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              }`}
            >
              <Icon className="size-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/**
 * Thumb-reach tab bar for small screens: the four most-used destinations
 * plus a "More" trigger that opens the same sheet as the header's
 * hamburger (no parallel nav implementation to keep in sync). Fixed above
 * a 72px hosting-badge clearance with safe-area padding for notched/gesture-bar
 * phones and installed-PWA mode. Hidden at md+ where the sidebar takes
 * over.
 */
function BottomNav({ pathname, onMore }) {
  return (
    <nav
      aria-label="Primary"
      className="atelier-glass md:hidden fixed inset-x-0 bottom-[72px] z-40 flex items-stretch justify-around px-1 pt-1.5"
      style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}
    >
      {BOTTOM_NAV_ITEMS.map((item) => {
        const active = pathname === item.href || pathname?.startsWith(item.href + "/");
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`flex min-w-14 flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[0.7rem] font-medium transition-colors ${
              active ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <Icon className="size-5" />
            {item.label}
          </Link>
        );
      })}
      <button
        type="button"
        onClick={onMore}
        className="flex min-w-14 flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[0.7rem] font-medium text-muted-foreground"
      >
        <Menu className="size-5" />
        More
      </button>
    </nav>
  );
}
