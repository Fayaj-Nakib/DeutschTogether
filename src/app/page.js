"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { BookOpen, Users, Repeat2, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/logo";

export default function LandingPage() {
  const { session, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && session) {
      router.replace("/dashboard");
    }
  }, [loading, session, router]);

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main-content" className="skip-link">Skip to content</a>
      <header className="flex flex-wrap gap-3 items-center justify-between px-5 sm:px-10 py-5 border-b border-border/70">
        <Logo />
        <nav className="flex items-center gap-2">
          <Button asChild variant="ghost">
            <Link href="/login">Log in</Link>
          </Button>
          <Button asChild className="bg-terracotta text-terracotta-foreground hover:bg-terracotta/90">
            <Link href="/signup">Get started</Link>
          </Button>
        </nav>
      </header>

      <main id="main-content" className="flex-1">
        <section className="mx-auto max-w-6xl px-6 py-14 sm:py-24 grid gap-12 lg:grid-cols-[1.25fr_1fr] lg:items-center">
          <div>
            <p className="eyebrow mb-5">German A1 · At your pace · With people you know</p>
            <h1 className="font-[var(--font-display)] text-4xl sm:text-6xl font-medium tracking-tight leading-[1.08] text-balance">
              Small steps.<br />Real conversations.
            </h1>
            <p className="mt-6 text-lg text-muted-foreground leading-relaxed max-w-xl">
              Introduce yourself, order a coffee, make a plan. Learn German through original lessons,
              remember it with spaced practice, and use it with your own study partners.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row gap-3 items-start">
              <Button asChild size="lg" className="bg-terracotta text-terracotta-foreground hover:bg-terracotta/90">
                <Link href="/signup">Create your free account</Link>
              </Button>
              <Button asChild size="lg" variant="outline"><Link href="/login">I already have an account</Link></Button>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">Free and non-commercial. Private beta: an invitation is required to sign up.</p>
          </div>
          <aside aria-label="An example of your learning journey" className="atelier-panel p-7 sm:p-9 space-y-7 bg-secondary/60">
            <div>
              <p className="eyebrow mb-2">A skill you can use</p>
              <p lang="de" className="text-serif-de text-3xl tracking-tight text-primary">Einen Kaffee, bitte.</p>
              <p className="mt-2 text-muted-foreground">A coffee, please.</p>
            </div>
            <ol className="space-y-5">
              {[
                ["01", "Meet it in context", "Listen to a short exchange and notice the useful phrases."],
                ["02", "Try it yourself", "Practice with support, then make your own response."],
                ["03", "Make it stick", "Revisit what needs practice and try a conversation together."],
              ].map(([number, title, detail]) => <li key={number} className="flex gap-4 border-t border-primary/15 pt-4"><span className="atelier-index">{number}</span><div><h2 className="font-semibold">{title}</h2><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{detail}</p></div></li>)}
            </ol>
          </aside>
        </section>

        <section className="border-t border-border/70 bg-secondary/30">
          <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
            <p className="eyebrow mb-3">Why it works</p>
            <div className="grid gap-x-10 gap-y-10 sm:grid-cols-2">
              <FeatureItem
                icon={<BookOpen className="size-5" />}
                title="Mastery-gated curriculum"
                description="A self-paced A1 roadmap of short, original lessons across speaking, listening, reading, writing, grammar and vocabulary -- you move on once you've actually demonstrated a skill, not just clicked through it."
              />
              <FeatureItem
                icon={<Repeat2 className="size-5" />}
                title="Spaced repetition"
                description="Review vocabulary, grammar patterns and demonstrated skills at spaced intervals. Recurring difficulties receive extra attention in your next session."
              />
              <FeatureItem
                icon={<Users className="size-5" />}
                title="Private study groups"
                description="Invite-only groups for people who already know each other, with structured 45-minute partner sessions."
              />
              <FeatureItem
                icon={<ShieldCheck className="size-5" />}
                title="Private by default"
                description="No public profile search, no stranger discovery, no ads. Your mistakes and answers stay yours unless you choose to share them."
              />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t px-6 py-6 text-sm text-muted-foreground text-center">
        DeutschTogether is a free, non-commercial educational project. Not affiliated with the
        Goethe-Institut, Deutsche Welle, or any linked resource.
      </footer>
    </div>
  );
}

function FeatureItem({ icon, title, description }) {
  return (
    <div className="flex gap-4">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-primary/20 text-primary">
        {icon}
      </div>
      <div>
        <h3 className="font-medium">{title}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}
