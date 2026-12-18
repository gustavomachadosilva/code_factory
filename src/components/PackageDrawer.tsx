import { useState } from "react";
import {
  CheckCircle2,
  Cpu,
  GitBranch,
  Maximize2,
  Minimize2,
  Play,
  Trash2,
  X,
} from "lucide-react";
import { AgentChat } from "@/components/AgentChat";
import { DiffViewer } from "@/components/DiffViewer";
import { useFactoryStore } from "@/stores/useFactoryStore";
import { getModelsForRunner, STAGE_LABELS, type Package } from "@/types/factory";

const MINI_STAGES = ["triage", "architect", "coder", "qa", "pr_ship"] as const;

interface PackageDrawerProps {
  pkg: Package;
}

export function PackageDrawer({ pkg }: PackageDrawerProps) {
  const {
    clis,
    stationConfigs,
    drawerExpanded,
    setDrawerExpanded,
    selectPackage,
    startPackage,
    approvePackageStep,
    updatePackageModel,
    deletePackage,
    diffByPackage,
    loadPackageDiff,
  } = useFactoryStore();

  const [activeTab, setActiveTab] = useState<"chat" | "diff">("chat");
  const diff = diffByPackage[pkg.id];

  const stationCfg = stationConfigs.find(
    (s) => s.repoId === pkg.repoId && s.stationKey === (pkg.stage === "intake" ? "triage" : pkg.stage),
  );
  const effectiveRunner = pkg.runnerOverride ?? stationCfg?.runnerId ?? "agy";
  const runnerModels = getModelsForRunner(clis, effectiveRunner);

  const currentStageIdx = MINI_STAGES.indexOf(pkg.stage as (typeof MINI_STAGES)[number]);
  const issueBadge = pkg.githubIssueNumber ? `#${pkg.githubIssueNumber}` : "LOCAL";

  const statusPill =
    pkg.status === "running"
      ? { label: "EXECUTANDO", cls: "bg-cyan-500/15 border-cyan-400/40 text-cyan-300" }
      : pkg.status === "waiting_human"
        ? {
            label:
              pkg.humanReason === "question"
                ? "AGUARDANDO RESPOSTA (?)"
                : pkg.humanReason === "gate"
                  ? "AGUARDANDO GATE"
                  : pkg.humanReason === "error"
                    ? "ERRO / INTERVENÇÃO"
                    : "PRONTO P/ REVISÃO",
            cls: "bg-amber-500/15 border-amber-400/45 text-amber-300",
          }
        : pkg.status === "done"
          ? { label: "CONCLUÍDO", cls: "bg-emerald-500/15 border-emerald-400/40 text-emerald-300" }
          : { label: pkg.status.toUpperCase(), cls: "bg-slate-500/15 border-slate-500/35 text-slate-300" };

  return (
    <div
      className={
        drawerExpanded
          ? "fixed inset-0 top-14 left-16 z-40 bg-[#0B0D12] flex flex-col"
          : "w-[460px] max-w-[50vw] shrink-0 h-full border-l border-[#232B3A] bg-[#131720] flex flex-col shadow-2xl"
      }
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#1F2633] bg-[#0F1219] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 shrink-0">
              {issueBadge}
            </span>
            <h3 className="text-sm font-semibold text-slate-100 truncate">{pkg.title}</h3>
          </div>
          <div className="mt-1 flex items-center gap-2 flex-wrap">
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${statusPill.cls}`}>
              {statusPill.label}
            </span>
            {pkg.branchName && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400">
                <GitBranch className="w-3 h-3 text-cyan-400" />
                {pkg.branchName}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            title={drawerExpanded ? "Recolher para Drawer" : "Expandir Workspace"}
            onClick={() => setDrawerExpanded(!drawerExpanded)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#1B2230] cursor-pointer"
          >
            {drawerExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            title="Fechar"
            onClick={() => void selectPackage(null)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#1B2230] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mini 5-stage Belt Progress + Quick Actions */}
      <div className="px-4 py-3 border-b border-[#1F2633] bg-[#10141D] space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-1">
          {MINI_STAGES.map((stageKey, idx) => {
            const isCurrent = pkg.stage === stageKey;
            const isPast = pkg.stage === "done" || (currentStageIdx >= 0 && idx < currentStageIdx);
            return (
              <div key={stageKey} className="flex-1 flex flex-col items-center gap-1">
                <div className="w-full flex items-center">
                  <div
                    className={`h-0.5 flex-1 ${
                      idx === 0 ? "opacity-0" : isPast || isCurrent ? "bg-cyan-400/60" : "bg-[#1F2633]"
                    }`}
                  />
                  <span
                    className={`w-2.5 h-2.5 rounded-full border ${
                      isCurrent
                        ? pkg.status === "waiting_human"
                          ? "bg-amber-400 border-amber-300 shadow-[0_0_8px_rgba(245,158,11,0.7)]"
                          : "bg-cyan-400 border-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.7)]"
                        : isPast
                          ? "bg-emerald-400 border-emerald-300"
                          : "bg-[#0B0D12] border-[#334155]"
                    }`}
                  />
                  <div
                    className={`h-0.5 flex-1 ${
                      idx === MINI_STAGES.length - 1
                        ? "opacity-0"
                        : isPast
                          ? "bg-cyan-400/60"
                          : "bg-[#1F2633]"
                    }`}
                  />
                </div>
                <span
                  className={`text-[10px] font-mono ${
                    isCurrent ? "text-cyan-300 font-semibold" : isPast ? "text-emerald-300" : "text-slate-500"
                  }`}
                >
                  {STAGE_LABELS[stageKey]?.replace(/^\d\.\s*/, "") ?? stageKey}
                </span>
              </div>
            );
          })}
        </div>

        {/* Summary + Per-Package Runner/Model Selector */}
        <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">{pkg.summary || pkg.title}</p>

        <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#0B0D12] border border-[#1F2633] px-2.5 py-1.5">
          <Cpu className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <select
            aria-label="CLI deste pacote"
            value={pkg.runnerOverride ?? ""}
            onChange={(e) => {
              const nextRunner = e.target.value || null;
              void updatePackageModel(pkg.id, nextRunner, null);
            }}
            className="rounded bg-[#131720] border border-[#232B3A] px-2 py-1 text-[11px] font-mono text-cyan-300 focus:outline-none focus:border-cyan-400 cursor-pointer"
          >
            <option value="">CLI da estação ({stationCfg?.runnerId ?? "agy"})</option>
            <option value="agy">agy</option>
            <option value="claude">claude</option>
          </select>

          <select
            aria-label="Modelo deste pacote"
            value={pkg.modelOverride ?? ""}
            onChange={(e) => {
              const nextModel = e.target.value || null;
              void updatePackageModel(pkg.id, pkg.runnerOverride, nextModel);
            }}
            className="flex-1 min-w-[160px] rounded bg-[#131720] border border-[#232B3A] px-2 py-1 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-cyan-400 cursor-pointer"
          >
            <option value="">
              Modelo da estação ({stationCfg?.modelId === "default" ? "Padrão CLI" : stationCfg?.modelId ?? "Padrão"})
            </option>
            {runnerModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(pkg.status === "queued" ||
              pkg.status === "paused" ||
              (pkg.status === "waiting_human" && pkg.humanReason === "error")) && (
              <button
                type="button"
                onClick={() => void startPackage(pkg.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-400 text-[#0B0D12] text-xs font-semibold hover:bg-cyan-300 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {pkg.stage === "intake"
                  ? "Iniciar Esteira"
                  : pkg.humanReason === "error"
                    ? "Tentar Novamente"
                    : "Retomar"}
              </button>
            )}
            {pkg.status === "waiting_human" &&
              (pkg.humanReason === "gate" || pkg.humanReason === "review") && (
                <button
                  type="button"
                  onClick={() => void approvePackageStep(pkg.id)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-400 text-[#0B0D12] text-xs font-semibold hover:bg-emerald-300 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {pkg.humanReason === "review" ? "Aprovar & Concluir" : "Aprovar & Avançar"}
                </button>
              )}
          </div>

          <div className="flex items-center gap-1.5">
            {!drawerExpanded && (
              <div className="flex rounded-lg bg-[#0B0D12] border border-[#1F2633] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setActiveTab("chat")}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    activeTab === "chat" ? "bg-[#1A2130] text-cyan-300 font-medium" : "text-slate-400"
                  }`}
                >
                  Chat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("diff");
                    void loadPackageDiff(pkg.id);
                  }}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    activeTab === "diff" ? "bg-[#1A2130] text-cyan-300 font-medium" : "text-slate-400"
                  }`}
                >
                  Diff ({diff?.files.length ?? 0})
                </button>
              </div>
            )}

            <button
              type="button"
              title="Remover pacote e limpar worktree"
              onClick={() => void deletePackage(pkg.id)}
              className="p-1.5 rounded-lg bg-rose-500/10 border border-rose-400/25 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Body: Expanded Split OR Compact Single-Tab Drawer */}
      {drawerExpanded ? (
        <div className="flex-1 min-h-0 grid grid-cols-12">
          {/* Left Context & Diff Column */}
          <div className="col-span-5 border-r border-[#1F2633] flex flex-col min-h-0 bg-[#0E1118]">
            <div className="p-4 border-b border-[#1F2633] space-y-2 max-h-52 overflow-y-auto">
              <div className="text-[11px] uppercase tracking-wider font-mono text-slate-400">
                Descrição da Tarefa
              </div>
              <div className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                {pkg.body || pkg.summary || "Sem descrição detalhada."}
              </div>
            </div>
            <div className="flex-1 min-h-0">
              <DiffViewer diff={diff} onRefresh={() => void loadPackageDiff(pkg.id)} />
            </div>
          </div>

          {/* Right Continuous Chat Column */}
          <div className="col-span-7 flex flex-col min-h-0 bg-[#131720]">
            <AgentChat pkg={pkg} />
          </div>
        </div>
      ) : activeTab === "chat" ? (
        <div className="flex-1 min-h-0">
          <AgentChat pkg={pkg} />
        </div>
      ) : (
        <div className="flex-1 min-h-0">
          <DiffViewer diff={diff} onRefresh={() => void loadPackageDiff(pkg.id)} />
        </div>
      )}
    </div>
  );
}
