import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 text-center gap-6">
      <Logo />
      <div className="space-y-2 max-w-sm">
        <p className="eyebrow">Error 404</p>
        <h1 className="font-[var(--font-display)] text-3xl font-semibold">
          This page wandered off
        </h1>
        <p className="text-muted-foreground">
          The page you&apos;re looking for doesn&apos;t exist, or may have moved.
        </p>
      </div>
      <Button asChild>
        <Link href="/">Back to DeutschTogether</Link>
      </Button>
    </div>
  );
}
