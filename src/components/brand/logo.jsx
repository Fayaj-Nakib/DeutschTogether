// Custom geometric wordmark: two overlapping forms (a dialogue, not a
// mascot) standing in for the earlier placeholder tree emoji. Single
// <path> pair rendered in currentColor so it tracks text color in both
// themes and inside colored surfaces (sidebar, hero) without extra props.
export function LogoMark({ className }) {
  return (
    <svg
      viewBox="0 0 28 28"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M14 2.2c6.1 0 10.2 4.1 10.2 9.4 0 5.1-3.8 9-9.3 9.5l-1 3.3-2.9-2.3c-5-.9-8.2-4.5-8.2-9.3C2.8 7.4 7.5 2.2 14 2.2Z"
        fill="currentColor"
        opacity="0.16"
      />
      <path
        d="M9.6 10.4c2.9-2.9 7.2-3.3 9.8-.7 2.6 2.6 2.1 6.9-.7 9.8-2.3 2.3-5.6 3-8.1 1.9l-3.1.9.9-3.1c-1.1-2.5-.4-5.8 1.9-8.1Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ className = "", markClassName = "size-6", withWordmark = true }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark className={`${markClassName} text-primary shrink-0`} />
      {withWordmark && (
        <span className="font-[var(--font-display)] text-lg font-medium tracking-tight">
          DeutschTogether
        </span>
      )}
    </span>
  );
}
