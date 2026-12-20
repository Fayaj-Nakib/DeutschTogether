"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { BookOpen, Users, Repeat2, ShieldCheck } from "lucide-react";

export default function LandingPage() {
  const { session, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && session) {
      router.replace("/dashboard");
    }
  }, [loading, session, router]);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between px-6 py-4 border-b">
        <div className="flex items-center gap-2 font-semibold text-lg">
          <span aria-hidden className="text-2xl">🌳</span>
          DeutschTogether
        </div>
        <nav className="flex items-center gap-2">
          <Button asChild variant="ghost">
            <Link href="/login">Log in</Link>
          </Button>
          <Button asChild>
            <Link href="/signup">Get started</Link>
          </Button>
        </nav>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-3xl px-6 py-16 text-center">
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-balance">
            Learn German together, at your own pace.
          </h1>
          <p className="mt-4 text-lg text-muted-foreground text-balance">
            A free, non-commercial German learning app built for individual study and small
            private study groups. A complete, mastery-gated A1 curriculum today, spaced-repetition
            vocabulary and grammar review, and real partner practice sessions &mdash; no ads, no
            payments, no stranger matching.
          </p>
          <div className="mt-8 flex items-center justify-center gap-3">
            <Button asChild size="lg">
              <Link href="/signup">Create your free account</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/login">I already have an account</Link>
            </Button>
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-6 pb-20 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FeatureCard
            icon={<BookOpen className="size-5" />}
            title="Mastery-gated curriculum"
            description="A self-paced A1 roadmap of short, original lessons across speaking, listening, reading, writing, grammar and vocabulary -- you move on once you've actually demonstrated a skill, not just clicked through it."
          />
          <FeatureCard
            icon={<Repeat2 className="size-5" />}
            title="Spaced repetition"
            description="A documented SM-2 flashcard scheduler brings weak vocabulary and grammar patterns you keep getting wrong back right when you're about to forget them."
          />
          <FeatureCard
            icon={<Users className="size-5" />}
            title="Private study groups"
            description="Invite-only groups for people who already know each other, with structured 45-minute partner sessions."
          />
          <FeatureCard
            icon={<ShieldCheck className="size-5" />}
            title="Private by default"
            description="No public profile search, no stranger discovery, no ads. Your mistakes and answers stay yours unless you choose to share them."
          />
        </section>
      </main>

      <footer className="border-t px-6 py-6 text-sm text-muted-foreground text-center">
        DeutschTogether is a free, non-commercial educational project. Not affiliated with the
        Goethe-Institut, Deutsche Welle, or any linked resource.
      </footer>
    </div>
  );
}

function FeatureCard({ icon, title, description }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground mb-2">
          {icon}
        </div>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <CardDescription>{description}</CardDescription>
      </CardContent>
    </Card>
  );
}
