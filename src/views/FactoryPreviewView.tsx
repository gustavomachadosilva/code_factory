import { useMemo } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Code2,
  FolderPlus,
  GitPullRequest,
  Inbox,
  Layers,
  Settings2,
} from "lucide-react";
import { useFactoryStore } from "@/stores/useFactoryStore";

const STATION_META: Record<string, { icon: typeof Inbox; accent: string }> = {
  triage: { icon: Inbox, accent: "text-cyan-300 border-cyan-400/35" },
  architect: { icon: Layers, accent: "text-violet-300 border-violet-400/35" },
  coder: { icon: Code2, accent: "text-cyan-300 border-cyan-400/45" },
  qa: { icon: CheckCircle2, accent: "text-emerald-300 border-emerald-400/35" },
  pr_ship: { icon: GitPullRequest, accent: "text-amber-300 border-amber-400/35" },
};

export function FactoryPreviewView() {
  const {
    repositories,
    activeRepoId,
    stationConfigs,
    beltPaused,
    setAddRepoModalOpen,
    setActiveNav,
  } = useFactoryStore();

  const activeRepo = repositories.find((r) => r.id === activeRepoId) ?? null;

  const stations = useMemo(
    () =>
      stationConfigs
        .filter((s) => s.repoId === activeRepoId)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [stationConfigs, activeRepoId],
  );

  if (!activeRepo) {
    return (
      <div className="h-full factory-dot-grid flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#131720]/95 border border-[#232B3A] p-7 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center text-cyan-400">
            <Bot className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-100">Monte sua primeira Esteira</h2>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Conecte um repositório Git local para inicializar as 5 estações de agentes (
              <span className="font-mono text-slate-300">Triage → Architect → Coder → QA → PR</span>) com{" "}
              <span className="font-mono text-cyan-300">agy</span> ou{" "}
              <span className="font-mono text-cyan-300">claude</span>.
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setAddRepoModalOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-400 text-[#0B0D12] text-xs font-semibold hover:bg-cyan-300 transition cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" />
              Conectar Repositório
            </button>
            <button
              type="button"
              onClick={() => setActiveNav("vault")}
              className="px-4 py-2 rounded-lg bg-[#1A2130] border border-[#2A3448] hover:border-cyan-400/50 text-xs text-slate-200 cursor-pointer"
            >
              Abrir Cofre .env
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full factory-dot-grid p-6 overflow-auto flex flex-col justify-between gap-6">
      {/* Repo Status Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono px-2.5 py-1 rounded-md bg-[#131720] border border-[#232B3A] text-cyan-300">
            {activeRepo.githubOwnerRepo ?? activeRepo.name}
          </span>
          <span className="text-xs text-slate-400 font-mono">
            intake: <span className="text-slate-200">{activeRepo.intakeLabel}</span> · max worktrees:{" "}
            <span className="text-slate-200">{activeRepo.maxWorktrees}</span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => setActiveNav("vault")}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131720] border border-[#232B3A] hover:border-cyan-400/50 text-xs text-slate-200 cursor-pointer"
        >
          <Settings2 className="w-3.5 h-3.5 text-cyan-400" />
          Configurar Modelos &amp; .env
        </button>
      </div>

      {/* Schematic Conveyor Floor (Option B) */}
      <div className="flex-1 flex flex-col items-center justify-center gap-8 min-w-[820px]">
        {/* Main Horizontal Conveyor Track + 5 Stations */}
        <div className="relative w-full max-w-5xl">
          {/* Glowing SVG Conveyor Line behind cards */}
          <svg
            viewBox="0 0 1000 120"
            className="w-full h-24 absolute top-1/2 -translate-y-1/2 pointer-events-none"
            preserveAspectRatio="none"
          >
            <line x1="20" y1="60" x2="980" y2="60" stroke="#162230" strokeWidth="14" strokeLinecap="round" />
            <line
              x1="20"
              y1="60"
              x2="980"
              y2="60"
              stroke={beltPaused ? "#475569" : "#22D3EE"}
              strokeWidth="2.5"
              strokeDasharray="10 14"
              className={beltPaused ? "" : "animate-belt-flow"}
            />
          </svg>

          <div className="relative z-10 grid grid-cols-5 gap-4">
            {stations.map((st) => {
              const meta = STATION_META[st.stationKey] ?? STATION_META.coder;
              const Icon = meta.icon;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setActiveNav("vault")}
                  className="text-left rounded-xl bg-[#131720]/95 border border-[#232B3A] hover:border-cyan-400/60 p-4 space-y-3 shadow-lg transition group cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`w-8 h-8 rounded-lg bg-[#0B0D12] border flex items-center justify-center ${meta.accent}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#0B0D12] border border-[#232B3A] text-slate-400">
                      {beltPaused ? "PAUSED" : "IDLE"}
                    </span>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-slate-100 group-hover:text-cyan-300 transition">
                      {st.displayName}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/10 border border-cyan-400/30 text-cyan-300">
                        {st.runnerId}
                      </span>
                      <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[#0B0D12] border border-[#1F2633] text-slate-300 truncate max-w-[120px]">
                        {st.modelId}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#1F2633] flex items-center justify-between text-[11px] text-slate-500 font-mono">
                    <span>max retry: {st.maxRetries}</span>
                    {st.requireHumanGate && (
                      <span className="text-amber-300">Gate</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Visual Loop Indicator (QA -> Coder) & Human Review Bay */}
        <div className="w-full max-w-5xl grid grid-cols-12 gap-4 items-start">
          <div className="col-span-7 rounded-xl bg-[#131720]/90 border border-amber-400/35 p-4 shadow-[0_0_24px_rgba(245,158,11,0.06)]">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-semibold tracking-wide uppercase text-amber-300">
                  Human Review Queue (0)
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                Alertas (?) · Retry Limit · PR Ready
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Nenhuma issue aguardando revisão humana. Na <span className="text-slate-200">Fase 2</span>, as
              issues do GitHub com label <code className="font-mono text-cyan-300">{activeRepo.intakeLabel}</code>{" "}
              entrarão automaticamente aqui sempre que um agente abrir uma dúvida (<code className="font-mono text-amber-300">?</code>) ou concluir um PR.
            </p>
          </div>

          <div className="col-span-5 rounded-xl bg-[#131720]/90 border border-rose-400/25 p-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-semibold tracking-wide uppercase text-rose-300">
                QA → Coder Retry Loop
              </span>
              <span className="text-[11px] font-mono text-slate-400">Circuit Breaker Ativo</span>
            </div>
            <p className="text-xs text-slate-400">
              Falhas de teste retornam automaticamente da estação <span className="text-slate-200">4. QA Test</span>{" "}
              para <span className="text-slate-200">3. Coder</span> até atingir o limite configurado de tentativas.
            </p>
          </div>
        </div>
      </div>

      {/* Bottom Compact Status Bar */}
      <div className="flex items-center justify-between text-xs text-slate-500 font-mono border-t border-[#1F2633] pt-3">
        <span>FASE 1 ATIVA · FUNDAÇÃO &amp; COFRE .ENV PRONTOS</span>
        <span>PRÓXIMA FASE: GIT WORKTREES + STREAMING AGY/CLAUDE + CHAT ÚNICO</span>
      </div>
    </div>
  );
}
