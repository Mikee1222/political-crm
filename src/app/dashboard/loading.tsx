export default function DashboardLoading() {
  return (
    <div className="space-y-6 p-6 animate-pulse">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-28 rounded-xl border border-[var(--border)] bg-[var(--bg-card)]"
          />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="h-64 rounded-xl border border-[var(--border)] bg-[var(--bg-card)]" />
        <div className="h-64 rounded-xl border border-[var(--border)] bg-[var(--bg-card)]" />
      </div>
    </div>
  );
}
