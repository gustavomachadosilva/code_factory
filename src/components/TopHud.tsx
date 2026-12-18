import { Factory, FolderPlus, Kanban, Pause, Play, ShieldAlert } from "lucide-react";
import { useFactoryStore } from "@/stores/useFactoryStore";
import { formatPercent, formatTokenCount, percentBarColor } from "@/types/factory";

export function TopHud() {
  const {
    activeNav,
    setActiveNav,
    repositories,
    activeRepoId,
    setActiveRepoId,
    setAddRepoModalOpen,
    tokenUsage,
    beltPaused,
    toggleBeltPause,
  } = useFactoryStore();

  const sessionTokens = tokenUsage?.sessionTotalTokens ?? 0;
  const sessionCap = tokenUsage?.sessionCapTokens ?? 500_000;
  const sessionPct = tokenUsage?.sessionPercent ?? 0;
  const weekTokens = tokenUsage?.weekTotalTokens ?? 0;
  const weekCap = tokenUsage?.weeklyCapTokens ?? 5_000_000;
  const weekPct = tokenUsage?.weekPercent ?? 0;

  return (
    <header className="h-14 shrink-0 border-b border-[#1F2633] bg-[#0F1219]/95 px-4 flex items-center justify-between gap-3">
      {/* Brand + Repo Selector */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => setActiveNav("factory")}
          className="flex items-center gap-2.5 group cursor-pointer"
        >
          <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center text-cyan-400 group-hover:bg-cyan-500/20 transition">
            <Factory className="w-4 h-4" />
          </div>
          <span className="font-semibold text-sm tracking-tight text-slate-100 whitespace-nowrap">
            Code Factory
          </span>
        </button>

        <div className="h-5 w-px bg-[#1F2633]" />

        <div className="flex items-center gap-1.5 min-w-0">
          {repositories.length > 0 ? (
            <select
              aria-label="Repositório ativo"
              value={activeRepoId ?? ""}
              onChange={(e) => setActiveRepoId(e.target.value || null)}
              className="max-w-[220px] truncate rounded-lg bg-[#131720] border border-[#232B3A] px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-400 cursor-pointer"
            >
              {repositories.map((repo) => (
                <option key={repo.id} value={repo.id}>
                  {repo.githubOwnerRepo ?? repo.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-slate-400 px-2">Nenhum repositório</span>
          )}

          <button
            type="button"
            onClick={() => setAddRepoModalOpen(true)}
            title="Conectar repositório Git local"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#131720] border border-[#232B3A] hover:border-cyan-400/60 text-xs text-slate-200 transition cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden md:inline">Repo</span>
          </button>
        </div>
      </div>

      {/* Center View Toggle: Factory | Kanban */}
      <div className="hidden lg:flex items-center p-1 rounded-lg bg-[#131720] border border-[#1F2633]">
        <button
          type="button"
          onClick={() => setActiveNav("factory")}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
            activeNav === "factory"
              ? "bg-cyan-500/15 text-cyan-300 border border-cyan-400/35"
              : "text-slate-400 hover:text-slate-200 border border-transparent"
          }`}
        >
          <Factory className="w-3.5 h-3.5" />
          Factory
        </button>
        <button
          type="button"
          onClick={() => setActiveNav("kanban")}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
            activeNav === "kanban"
              ? "bg-cyan-500/15 text-cyan-300 border border-cyan-400/35"
              : "text-slate-400 hover:text-slate-200 border border-transparent"
          }`}
        >
          <Kanban className="w-3.5 h-3.5" />
          Kanban
        </button>
      </div>

      {/* Right Telemetry HUD + Emergency Stop */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setActiveNav("vault")}
          title={`Sessão atual: ${formatPercent(sessionPct)} (${formatTokenCount(sessionTokens)} / ${formatTokenCount(sessionCap)} tokens)`}
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#131720] border border-[#232B3A] hover:border-cyan-400/50 transition text-xs cursor-pointer"
        >
          <span className={`w-2 h-2 rounded-full ${percentBarColor(sessionPct)}`} />
          <span className="text-slate-400 hidden sm:inline">Sessão:</span>
          <span className="font-mono font-semibold text-slate-100 tabular-nums">
            {formatPercent(sessionPct)}
          </span>
          <div className="w-10 h-1.5 rounded-full bg-[#1F2633] overflow-hidden hidden md:block">
            <div
              className={`h-full rounded-full transition-all ${percentBarColor(sessionPct)}`}
              style={{ width: `${Math.min(100, sessionPct)}%` }}
            />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveNav("vault")}
          title={`Semana: ${formatPercent(weekPct)} (${formatTokenCount(weekTokens)} / ${formatTokenCount(weekCap)} tokens)`}
          className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#131720] border border-[#232B3A] hover:border-cyan-400/50 transition text-xs cursor-pointer"
        >
          <span className="text-slate-400">Semana:</span>
          <span className="font-mono font-semibold text-slate-100 tabular-nums">
            {formatPercent(weekPct)}
          </span>
          <div className="w-12 h-1.5 rounded-full bg-[#1F2633] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${percentBarColor(weekPct)}`}
              style={{ width: `${Math.min(100, weekPct)}%` }}
            />
          </div>
        </button>

        <button
          type="button"
          onClick={toggleBeltPause}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
            beltPaused
              ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/20"
              : "bg-rose-500/15 border-rose-400/40 text-rose-300 hover:bg-rose-500/20"
          }`}
        >
          {beltPaused ? (
            <>
              <Play className="w-3.5 h-3.5" />
              Retomar
            </>
          ) : (
            <>
              {beltPaused ? null : <Pause className="w-3.5 h-3.5" />}
              <span className="hidden md:inline">Pausar Esteira</span>
              <span className="md:hidden">STOP</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}

export function BrowserPreviewBanner() {
  const isDesktop = useFactoryStore((s) => s.isDesktop);
  if (isDesktop) return null;

  return (
    <div className="bg-amber-500/10 border-b border-amber-400/30 px-4 py-2 text-xs text-amber-200 flex items-center gap-2">
      <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
      <span>
        Visualizando em modo navegador (Vite). Execute <code className="font-mono">npm run tauri dev</code> para
        ativar SQLite, Keychain do macOS, Cofre .env criptografado e detecção das CLIs locais.
      </span>
    </div>
  );
}
