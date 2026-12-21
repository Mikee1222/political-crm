export default function ContactsLoading() {
  return (
    <div className="space-y-4 p-6 animate-pulse">
      <div className="h-10 w-72 rounded-lg border border-[var(--border)] bg-[var(--bg-card)]" />
      <div className="space-y-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="h-14 rounded-lg border border-[var(--border)] bg-[var(--bg-card)]"
          />
        ))}
      </div>
    </div>
  );
}
