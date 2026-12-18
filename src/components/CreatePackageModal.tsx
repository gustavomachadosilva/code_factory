import { useState } from "react";
import { PackagePlus, Play, X } from "lucide-react";
import { useFactoryStore } from "@/stores/useFactoryStore";
import { getModelsForRunner } from "@/types/factory";

export function CreatePackageModal() {
  const {
    createPackageModalOpen,
    setCreatePackageModalOpen,
    activeRepoId,
    clis,
    createManualPackage,
  } = useFactoryStore();

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [runnerOverride, setRunnerOverride] = useState<string>("");
  const [modelOverride, setModelOverride] = useState<string>("");
  const [autoStart, setAutoStart] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  if (!createPackageModalOpen || !activeRepoId) return null;

  const modelChoices = getModelsForRunner(clis, runnerOverride || "agy");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await createManualPackage({
        repoId: activeRepoId,
        title: title.trim(),
        body: body.trim(),
        labels: ["manual"],
        autoStart,
        runnerOverride: runnerOverride || null,
        modelOverride: modelOverride || null,
      });
      setTitle("");
      setBody("");
      setRunnerOverride("");
      setModelOverride("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#131720] border border-[#232B3A] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1F2633] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PackagePlus className="w-4 h-4 text-cyan-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Novo Pacote na Esteira</h2>
              <p className="text-xs text-slate-400">
                Crie uma tarefa manual (ou sincronize issues do GitHub) para rodar no worktree isolado.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCreatePackageModalOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#1B2230] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Título da tarefa / issue</label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Adicionar botão de exportar métricas em CSV"
              className="w-full rounded-lg bg-[#0B0D12] border border-[#232B3A] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">Descrição e critérios de aceite</label>
            <textarea
              rows={5}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Descreva o contexto, arquivos relevantes ou dúvidas que o agente deve considerar..."
              className="w-full rounded-lg bg-[#0B0D12] border border-[#232B3A] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">CLI do pacote (opcional)</label>
              <select
                value={runnerOverride}
                onChange={(e) => {
                  setRunnerOverride(e.target.value);
                  setModelOverride("");
                }}
                className="w-full rounded-lg bg-[#0B0D12] border border-[#232B3A] px-2.5 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-400 cursor-pointer"
              >
                <option value="">Usar padrão de cada estação</option>
                <option value="agy">Antigravity (agy)</option>
                <option value="claude">Claude Code (claude)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Modelo do pacote (opcional)</label>
              <select
                value={modelOverride}
                onChange={(e) => setModelOverride(e.target.value)}
                className="w-full rounded-lg bg-[#0B0D12] border border-[#232B3A] px-2.5 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-400 cursor-pointer"
              >
                <option value="">Usar padrão da estação</option>
                {modelChoices.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoStart}
              onChange={(e) => setAutoStart(e.target.checked)}
              className="accent-cyan-400 cursor-pointer"
            />
            <span>Criar git worktree e iniciar imediatamente na estação 1. Triage</span>
          </label>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreatePackageModalOpen(false)}
              className="px-3.5 py-2 rounded-lg text-xs text-slate-300 hover:bg-[#1B2230] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-400 text-[#0B0D12] text-xs font-semibold hover:bg-cyan-300 disabled:opacity-50 transition cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {submitting ? "Criando..." : autoStart ? "Criar & Iniciar" : "Adicionar na Doca"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
