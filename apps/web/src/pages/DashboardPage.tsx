export default function DashboardPage() {
  return (
    <div>
      <h1 className="text-2xl font-bold mb-1">Dashboard</h1>
      <p className="text-zinc-400 text-sm mb-8">Operations overview</p>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {[
          { label: 'Labor Cost %',    value: '—',  accent: 'text-amber-400' },
          { label: 'Food Cost %',     value: '—',  accent: 'text-amber-400' },
          { label: 'Waste This Week', value: '—',  accent: 'text-red-400'   },
          { label: 'Open POs',        value: '—',  accent: 'text-zinc-100'  },
        ].map(({ label, value, accent }) => (
          <div key={label} className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
            <p className="text-xs text-zinc-500 uppercase tracking-wide mb-2">{label}</p>
            <p className={`text-3xl font-bold ${accent}`}>{value}</p>
          </div>
        ))}
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
        <p className="text-zinc-500 text-sm">Connect Supabase to load live operations data.</p>
      </div>
    </div>
  );
}
