import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Eye, RotateCcw, Send } from "lucide-react";
import { AgentChat } from "@/components/AgentChat";
import { DiffViewer } from "@/components/DiffViewer";
import { useFactoryStore } from "@/stores/useFactoryStore";
import { STAGE_LABELS } from "@/types/factory";

export function HumanReviewView() {
  const {
    packages,
    activeRepoId,
    selectedPackageId,
    selectPackage,
    diffByPackage,
    loadPackageDiff,
    approvePackageStep,
    sendBackToCoder,
  } = useFactoryStore();

  const [filterReason, setFilterReason] = useState<string>("ALL");
  const [activeTab, setActiveTab] = useState<"diff" | "chat">("diff");
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");

  const waitingPackages = useMemo(
    () =>
      packages.filter((p) => {
        if (activeRepoId && p.repoId !== activeRepoId) return false;
        if (p.status !== "waiting_human") return false;
        if (filterReason === "ALL") return true;
        return p.humanReason === filterReason;
      }),
    [packages, activeRepoId, filterReason],
  );

  const activePkg =
    waitingPackages.find((p) => p.id === selectedPackageId) ?? waitingPackages[0] ?? null;

  useEffect(() => {
    if (activePkg && activePkg.id !== selectedPackageId) {
      void selectPackage(activePkg.id);
    }
  }, [activePkg, selectedPackageId, selectPackage]);

  const handleSendBack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePkg) return;
    await sendBackToCoder(activePkg.id, feedbackText);
    setFeedbackText("");
    setFeedbackOpen(false);
  };

  return (
    <div className="h-full flex min-h-0">
      {/* Left Queue Panel */}
      <aside className="w-80 shrink-0 border-r border-[#1F2633] bg-[#0E1118] flex flex-col">
        <div className="p-4 border-b border-[#1F2633] space-y-3">
          <div className="flex items-center justify-between">
            <h1 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Eye className="w-4 h-4 text-amber-400" />
              Fila de Revisão ({waitingPackages.length})
            </h1>
          </div>

          <div className="flex flex-wrap gap-1 text-[11px]">
            {[
              { id: "ALL", label: "Todos" },
              { id: "question", label: "Dúvidas (?)" },
              { id: "review", label: "Revisão" },
              { id: "gate", label: "Gates" },
              { id: "error", label: "Erros" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterReason(f.id)}
                className={`px-2.5 py-1 rounded-md border cursor-pointer ${
                  filterReason === f.id
                    ? "bg-amber-500/15 border-amber-400/45 text-amber-300 font-medium"
                    : "bg-[#131720] border-[#1F2633] text-slate-400 hover:text-slate-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {waitingPackages.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-slate-500">
              Fila limpa! Nenhum pacote precisando de intervenção humana no momento.
            </div>
          ) : (
            waitingPackages.map((pkg) => {
              const selected = activePkg?.id === pkg.id;
              return (
                <button
                  key={pkg.id}
                  type="button"
                  onClick={() => void selectPackage(pkg.id)}
                  className={`w-full text-left rounded-xl p-3 border transition cursor-pointer space-y-1.5 ${
                    selected
                      ? "bg-[#161B26] border-amber-400/70"
                      : "bg-[#131720] border-[#1F2633] hover:border-[#2E384D]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-cyan-300">
                      {pkg.githubIssueNumber ? `#${pkg.githubIssueNumber}` : "LOCAL"}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-amber-300 uppercase">
                      {pkg.humanReason ?? "review"}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-100 truncate">{pkg.title}</div>
                  <div className="text-[11px] text-slate-400 font-mono">
                    Estação: {STAGE_LABELS[pkg.stage] ?? pkg.stage}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Inspection Deck */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#0B0D12]">
        {!activePkg ? (
          <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
            Selecione um pacote na fila à esquerda para inspecionar diff ou responder dúvidas.
          </div>
        ) : (
          <>
            <div className="px-5 py-4 border-b border-[#1F2633] bg-[#10141D] flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-cyan-300">
                    {activePkg.githubIssueNumber ? `GH #${activePkg.githubIssueNumber}` : "LOCAL"}
                  </span>
                  <h2 className="text-sm font-semibold text-slate-100">{activePkg.title}</h2>
                </div>
                <p className="text-xs text-slate-400 mt-1">{activePkg.summary}</p>
              </div>

              <div className="flex rounded-lg bg-[#0B0D12] border border-[#1F2633] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("diff");
                    void loadPackageDiff(activePkg.id);
                  }}
                  className={`px-3 py-1 rounded-md cursor-pointer ${
                    activeTab === "diff"
                      ? "bg-amber-500/15 text-amber-300 font-medium"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Resumo &amp; Diff
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("chat")}
                  className={`px-3 py-1 rounded-md cursor-pointer ${
                    activeTab === "chat"
                      ? "bg-amber-500/15 text-amber-300 font-medium"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Chat Único
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0">
              {activeTab === "diff" ? (
                <DiffViewer
                  diff={diffByPackage[activePkg.id]}
                  onRefresh={() => void loadPackageDiff(activePkg.id)}
                />
              ) : (
                <AgentChat pkg={activePkg} />
              )}
            </div>

            {/* Bottom Control Deck */}
            <div className="px-5 py-3 border-t border-[#1F2633] bg-[#0F1219] space-y-2.5">
              {feedbackOpen && (
                <form onSubmit={handleSendBack} className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={feedbackText}
                    onChange={(e) => setFeedbackText(e.target.value)}
                    placeholder="Descreva o ajuste que o Coder Agent deve fazer..."
                    className="flex-1 rounded-lg bg-[#0B0D12] border border-amber-400/40 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-300"
                  />
                  <button
                    type="submit"
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-400 text-[#0B0D12] text-xs font-semibold hover:bg-amber-300 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Enviar ao Coder
                  </button>
                </form>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFeedbackOpen((v) => !v)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-300 text-xs font-medium hover:bg-amber-500/20 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Devolver para Coder (com feedback)
                </button>
                <button
                  type="button"
                  onClick={() => void approvePackageStep(activePkg.id)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-400 text-[#0B0D12] text-xs font-semibold hover:bg-emerald-300 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {activePkg.humanReason === "review" ? "Aprovar & Concluir" : "Aprovar & Retomar Esteira"}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
