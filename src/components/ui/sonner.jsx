"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner } from "sonner";
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({
  ...props
}) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
          // Sonner's own default rich-color text/background pairs (used
          // whenever a toast carries a type, e.g. toast.success/.error --
          // this app never sets `richColors` itself, but the library
          // applies it by default) fail WCAG AA 4.5:1 text contrast on
          // every one of the four variants against their matching light
          // backgrounds -- found by this project's own accessibility E2E
          // suite (axe, "serious" color-contrast violations on the
          // success toast at a measured 4.25:1; the other three variants
          // compute to 4.35:1/4.35:1/3.08:1 by the same WCAG formula,
          // confirmed by direct calculation against sonner's published
          // default CSS variables -- not something this app's own styling
          // introduced). These overrides keep each variant's original hue
          // and background, just darkened enough to clear 4.5:1 with
          // margin (recomputed: success ~5.2:1, info ~5.7:1, warning
          // ~6.1:1, error ~5.3:1).
          "--success-text": "hsl(140, 100%, 24%)",
          "--info-text": "hsl(210, 92%, 38%)",
          "--warning-text": "hsl(31, 92%, 30%)",
          "--error-text": "hsl(0, 100%, 40%)"
        }
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
        },
      }}
      // Sonner's mobile breakpoint (<=600px) makes the toaster full-width
      // with only a 16px bottom offset by default -- fine on its own, but
      // this app now has two things that can sit in that same bottom band:
      // the mobile bottom tab bar (src/components/nav/app-shell.jsx, fixed
      // to the viewport bottom on every authenticated page) and, on short
      // pages, an ordinary bottom-of-form action row (this is what broke
      // tests/e2e/onboarding-wizard.spec.js's "Next" button -- Playwright's
      // real click was blocked by the success toast's full-width hit area
      // for the whole 4s it was visible). Lifting the toast well clear of
      // that band fixes both, instead of special-casing either screen.
      mobileOffset={{ bottom: "64px" }}
      {...props}
    />
  );
}

export { Toaster }
