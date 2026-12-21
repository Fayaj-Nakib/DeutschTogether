import { Logo } from "@/components/brand/logo";

/**
 * Shared chrome for every auth/account-recovery screen: a quiet brand
 * panel on large screens (so login/signup/forgot/reset stop looking like
 * an unbranded centered card dropped on a gray backdrop) and a plain
 * single-column form panel everywhere else. Deliberately does not touch
 * any form markup -- each page still owns its own <Card> content.
 */
export function AuthLayout({ eyebrow, title, blurb, children }) {
  return (
    <div className="min-h-dvh grid lg:grid-cols-[1fr_1.1fr]">
      <div className="hidden lg:flex flex-col justify-between p-10 bg-primary text-primary-foreground">
        <Logo markClassName="size-6 shrink-0" />
        <div className="max-w-sm">
          {eyebrow && <p className="eyebrow text-primary-foreground/65 mb-3">{eyebrow}</p>}
          {title && <p lang="de" className="text-serif-de text-3xl leading-snug">{title}</p>}
          {blurb && <p className="mt-4 text-primary-foreground/80 text-sm leading-relaxed max-w-xs">{blurb}</p>}
        </div>
        <p className="text-xs text-primary-foreground/55">Free and non-commercial. Private beta.</p>
      </div>
      <div className="flex items-center justify-center p-6 sm:p-10 bg-background">
        <div className="w-full max-w-md">
          <div className="lg:hidden mb-8"><Logo /></div>
          {children}
        </div>
      </div>
    </div>
  );
}
