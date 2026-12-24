import { Geist, Geist_Mono, Fraunces } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/providers/auth-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { ServiceWorkerRegister } from "@/components/providers/sw-register";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Editorial display face for headings and German example sentences --
// loaded for latin + latin-ext only (covers German umlauts/ß) and limited
// to the weights actually used, to keep the self-hosted woff2 payload small.
const fraunces = Fraunces({
  variable: "--font-display",
  subsets: ["latin", "latin-ext"],
  weight: "variable",
  style: ["normal", "italic"],
  axes: ["opsz"],
  display: "swap",
});

export const metadata = {
  title: "DeutschTogether - Learn German Together",
  description:
    "Learn German A1 through original lessons, spaced vocabulary and grammar review, and private partner practice. Free and self-paced.",
  manifest: "/manifest.webmanifest",
};

export const viewport = {
  themeColor: "#1F3A30",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <AuthProvider>
            <TooltipProvider>
              {children}
              {/* bottom-center, not top-center: sonner's own mobile media
                  query forces the toast element to full viewport width
                  below 600px, which made a top-center toast visually and
                  functionally cover the header's "Account menu" button on
                  the mobile-viewport E2E project -- a real interaction bug
                  a mobile user hitting "Change password" then immediately
                  reaching for the account menu would also hit, not just a
                  test artifact (confirmed via Playwright's own actionability
                  trace: the toast's <li> element was reported as
                  "intercepting pointer events" over the button). The mobile
                  offset keeps notifications above the bottom navigation
                  and its hosting-badge clearance. */}
              <Toaster position="bottom-center" mobileOffset={{ bottom: "160px" }} />
              <ServiceWorkerRegister />
            </TooltipProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
