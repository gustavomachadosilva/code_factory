import { useMemo } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Code2,
  FolderPlus,
  GitPullRequest,
  HelpCircle,
  Inbox,
  Layers,
  PackagePlus,
  Play,
  RefreshCw,
} from "lucide-react";
import { PackageDrawer } from "@/components/PackageDrawer";
import { useFactoryStore } from "@/stores/useFactoryStore";
import { STAGE_LABELS, type Package } from "@/types/factory";

const STATION_META: Record<string, { icon: typeof Inbox; accent: string }> = {
  triage: { icon: Inbox, accent: "text-cyan-300 border-cyan-400/35" },
  architect: { icon: Layers, accent: "text-violet-300 border-violet-400/35" },
  coder: { icon: Code2, accent: "text-cyan-300 border-cyan-400/45" },
  qa: { icon: CheckCircle2, accent: "text-emerald-300 border-emerald-400/35" },
  pr_ship: { icon: GitPullRequest, accent: "text-amber-300 border-amber-400/35" },
};

export function FactoryFloorView() {
  const {
    repositories,
    activeRepoId,
    stationConfigs,
    packages,
    selectedPackageId,
    selectPackage,
    beltPaused,
    syncingGitHub,
    syncGitHubIssues,
    startPackage,
    setAddRepoModalOpen,
    setCreatePackageModalOpen,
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

  const repoPackages = useMemo(
    () => packages.filter((p) => p.repoId === activeRepoId),
    [packages, activeRepoId],
  );

  const intakePackages = useMemo(
    () => repoPackages.filter((p) => p.stage === "intake"),
    [repoPackages],
  );

  const humanQueuePackages = useMemo(
    () => repoPackages.filter((p) => p.status === "waiting_human"),
    [repoPackages],
  );

  const selectedPackage = useMemo(
    () => packages.find((p) => p.id === selectedPackageId) ?? null,
    [packages, selectedPackageId],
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
    <div className="h-full flex min-h-0 overflow-hidden">
      {/* Main Conveyor Canvas */}
      <div className="flex-1 min-w-0 h-full factory-dot-grid p-5 overflow-auto flex flex-col justify-between gap-5">
        {/* Top Action Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-xs font-mono px-2.5 py-1 rounded-md bg-[#131720] border border-[#232B3A] text-cyan-300">
              {activeRepo.githubOwnerRepo ?? activeRepo.name}
            </span>
            <span className="text-xs text-slate-400 font-mono">
              label: <span className="text-slate-200">{activeRepo.intakeLabel}</span> · max worktrees:{" "}
              <span className="text-slate-200">{activeRepo.maxWorktrees}</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={syncingGitHub}
              onClick={() => void syncGitHubIssues(activeRepo.id)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131720] border border-[#232B3A] hover:border-cyan-400/50 text-xs text-slate-200 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${syncingGitHub ? "animate-spin" : ""}`} />
              {syncingGitHub ? "Sincronizando..." : "Sincronizar Issues"}
            </button>
            <button
              type="button"
              onClick={() => setCreatePackageModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-400 text-[#0B0D12] text-xs font-semibold hover:bg-cyan-300 cursor-pointer"
            >
              <PackagePlus className="w-3.5 h-3.5" />
              Novo Pacote
            </button>
          </div>
        </div>

        {/* Intake Dock Strip (Queued Issues waiting to enter Belt) */}
        <div className="rounded-xl bg-[#11151E]/90 border border-[#1F2633] p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Doca de Entrada · Intake ({intakePackages.length})
            </span>
            <span className="text-[11px] text-slate-500">
              Clique em Iniciar para abrir o git worktree e despachar na esteira
            </span>
          </div>

          {intakePackages.length === 0 ? (
            <div className="text-xs text-slate-500 py-1">
              Nenhum pacote na doca. Clique em <span className="text-slate-300">Sincronizar Issues</span> ou{" "}
              <span className="text-slate-300">Novo Pacote</span> para colocar uma tarefa na esteira.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {intakePackages.map((pkg) => (
                <div
                  key={pkg.id}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B0D12] border transition ${
                    selectedPackageId === pkg.id ? "border-cyan-400" : "border-[#232B3A]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void selectPackage(pkg.id)}
                    className="text-left text-xs text-slate-200 hover:text-cyan-300 cursor-pointer flex items-center gap-1.5"
                  >
                    <span className="font-mono text-cyan-400">
                      {pkg.githubIssueNumber ? `#${pkg.githubIssueNumber}` : "LOCAL"}
                    </span>
                    <span className="max-w-[200px] truncate">{pkg.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void startPackage(pkg.id)}
                    title="Iniciar pacote na esteira"
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 hover:bg-cyan-400 hover:text-[#0B0D12] text-[11px] font-medium transition cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    Iniciar
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Schematic Conveyor Floor (Option B) */}
        <div className="flex-1 flex flex-col items-center justify-center gap-6 min-w-[780px]">
          <div className="relative w-full">
            <svg
              viewBox="0 0 1000 120"
              className="w-full h-24 absolute top-14 pointer-events-none"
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

            <div className="relative z-10 grid grid-cols-5 gap-3">
              {stations.map((st) => {
                const meta = STATION_META[st.stationKey] ?? STATION_META.coder;
                const Icon = meta.icon;
                const stationPackages = repoPackages.filter((p) => p.stage === st.stationKey);
                const hasRunning = stationPackages.some((p) => p.status === "running");
                const hasQuestion = stationPackages.some(
                  (p) => p.status === "waiting_human" && p.humanReason === "question",
                );

                return (
                  <div
                    key={st.id}
                    className={`relative rounded-xl bg-[#131720]/95 border p-3.5 space-y-3 shadow-lg transition ${
                      hasQuestion
                        ? "border-amber-400/65 shadow-[0_0_24px_rgba(245,158,11,0.16)]"
                        : hasRunning
                          ? "border-cyan-400/70 shadow-[0_0_24px_rgba(34,211,238,0.16)]"
                          : "border-[#232B3A]"
                    }`}
                  >
                    {hasQuestion && (
                      <span
                        title="Agente aguardando resposta humana"
                        className="absolute -top-2.5 -right-2.5 w-6 h-6 rounded-full bg-amber-400 text-[#0B0D12] font-bold text-xs flex items-center justify-center shadow-lg animate-bounce"
                      >
                        ?
                      </span>
                    )}

                    <div className="flex items-center justify-between gap-1.5">
                      <div
                        className={`w-7 h-7 rounded-lg bg-[#0B0D12] border flex items-center justify-center ${meta.accent}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                          hasRunning
                            ? "bg-cyan-500/15 border-cyan-400/40 text-cyan-300"
                            : hasQuestion
                              ? "bg-amber-500/15 border-amber-400/40 text-amber-300"
                              : "bg-[#0B0D12] border-[#232B3A] text-slate-400"
                        }`}
                      >
                        {hasRunning ? "ACTIVE" : hasQuestion ? "WAITING" : beltPaused ? "PAUSED" : "IDLE"}
                      </span>
                    </div>

                    <div>
                      <div className="text-xs font-semibold text-slate-100">{st.displayName}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/10 border border-cyan-400/25 text-cyan-300">
                          {st.runnerId}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#0B0D12] border border-[#1F2633] text-slate-400 truncate max-w-[100px]">
                          {st.modelId}
                        </span>
                      </div>
                    </div>

                    {/* Live Packages inside this Station */}
                    <div className="space-y-1.5 pt-2 border-t border-[#1F2633] min-h-[54px]">
                      {stationPackages.length === 0 ? (
                        <div className="text-[11px] font-mono text-slate-600 py-2 text-center">
                          Aguardando pacote
                        </div>
                      ) : (
                        stationPackages.map((pkg) => (
                          <StationPackageChip
                            key={pkg.id}
                            pkg={pkg}
                            selected={selectedPackageId === pkg.id}
                            onClick={() => void selectPackage(pkg.id)}
                          />
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Human Review Queue Bay */}
          <div className="w-full rounded-xl bg-[#131720]/95 border border-amber-400/40 p-4 shadow-[0_0_24px_rgba(245,158,11,0.08)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-semibold tracking-wide uppercase text-amber-300">
                  Human Review Queue ({humanQueuePackages.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveNav("human")}
                className="text-xs text-amber-300 hover:text-amber-200 underline cursor-pointer"
              >
                Abrir Sala de Revisão Humana
              </button>
            </div>

            {humanQueuePackages.length === 0 ? (
              <p className="text-xs text-slate-400">
                Nenhuma pendência humana no momento. Pacotes com dúvidas (<code className="font-mono text-amber-300">?</code>),
                portões de aprovação ou código pronto para revisão aparecem automaticamente aqui.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {humanQueuePackages.map((pkg) => (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => void selectPackage(pkg.id)}
                    className={`text-left rounded-lg bg-[#0B0D12] border p-3 space-y-1.5 transition cursor-pointer ${
                      selectedPackageId === pkg.id
                        ? "border-amber-400"
                        : "border-[#232B3A] hover:border-amber-400/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-cyan-300">
                        {pkg.githubIssueNumber ? `#${pkg.githubIssueNumber}` : "LOCAL"} ·{" "}
                        {STAGE_LABELS[pkg.stage] ?? pkg.stage}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 uppercase">
                        {pkg.humanReason ?? "review"}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-slate-100 truncate">{pkg.title}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right Slide-Over Package Summary + Single Chat Drawer */}
      {selectedPackage && <PackageDrawer pkg={selectedPackage} />}
    </div>
  );
}

function StationPackageChip({
  pkg,
  selected,
  onClick,
}: {
  pkg: Package;
  selected: boolean;
  onClick: () => void;
}) {
  const isQuestion = pkg.status === "waiting_human" && pkg.humanReason === "question";
  const isRunning = pkg.status === "running";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left rounded-lg px-2.5 py-2 border transition cursor-pointer space-y-1 ${
        selected
          ? "bg-cyan-500/15 border-cyan-400"
          : isQuestion
            ? "bg-amber-500/10 border-amber-400/45 hover:border-amber-300"
            : "bg-[#0B0D12] border-[#232B3A] hover:border-cyan-400/50"
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-[11px] font-mono text-cyan-300">
          {pkg.githubIssueNumber ? `#${pkg.githubIssueNumber}` : "LOCAL"}
        </span>
        {isRunning && <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />}
        {isQuestion && <HelpCircle className="w-3.5 h-3.5 text-amber-400" />}
      </div>
      <div className="text-[11px] font-medium text-slate-100 truncate">{pkg.title}</div>
    </button>
  );
}
