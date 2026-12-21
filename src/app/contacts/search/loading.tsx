export default function SearchLoading() {
  return (
    <div className="space-y-4 p-6 animate-pulse">
      <div className="h-12 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-card)]" />
      <div className="space-y-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-14 rounded-lg border border-[var(--border)] bg-[var(--bg-card)]"
          />
        ))}
      </div>
    </div>
  );
}
