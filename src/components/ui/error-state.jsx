import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shared "a request actually failed" state, with an optional retry -- the
 * counterpart to an empty-but-successful result, which callers render
 * themselves (e.g. "No words found."). Never used for the loading state. */
export function ErrorState({ message, onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 rounded-md border border-dashed px-4 py-10 text-center">
      <AlertTriangle className="size-6 text-destructive" />
      <p className="max-w-sm text-sm text-muted-foreground">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
