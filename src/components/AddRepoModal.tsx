import { useState } from "react";
import { CheckCircle2, FolderOpen, GitBranch, X } from "lucide-react";
import { factoryApi, isTauriRuntime } from "@/lib/tauri";
import { useFactoryStore } from "@/stores/useFactoryStore";
import type { RepoInspection } from "@/types/factory";

export function AddRepoModal() {
  const { addRepoModalOpen, setAddRepoModalOpen, addRepository } = useFactoryStore();

  const [localPath, setLocalPath] = useState("");
  const [inspection, setInspection] = useState<RepoInspection | null>(null);
  const [name, setName] = useState("");
  const [githubOwnerRepo, setGithubOwnerRepo] = useState("");
  const [intakeLabel, setIntakeLabel] = useState("factory:ready");
  const [maxWorktrees, setMaxWorktrees] = useState(4);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  if (!addRepoModalOpen) return null;

  const inspectPath = async (targetPath: string) => {
    setLocalPath(targetPath);
    setLocalError(null);
    if (!targetPath.trim() || !isTauriRuntime()) return;

    try {
      const result = await factoryApi.inspectLocalRepo(targetPath.trim());
      setInspection(result);
      if (result.isGitRepo) {
        setName(result.name);
        setGithubOwnerRepo(result.githubOwnerRepo ?? "");
      } else {
        setLocalError(result.error ?? "A pasta selecionada não é um repositório Git válido");
      }
    } catch (err) {
      setLocalError(String(err));
    }
  };

  const handleBrowse = async () => {
    if (!isTauriRuntime()) {
      setLocalError("Seletor nativo disponível apenas executando no app Tauri.");
      return;
    }
    const picked = await factoryApi.pickDirectory();
    if (picked) {
      await inspectPath(picked);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!localPath.trim()) {
      setLocalError("Selecione ou informe a pasta do repositório Git.");
      return;
    }
    setSubmitting(true);
    setLocalError(null);
    try {
      await addRepository({
        localPath: localPath.trim(),
        name: name.trim() || undefined,
        githubOwnerRepo: githubOwnerRepo.trim() || undefined,
        intakeLabel: intakeLabel.trim() || "factory:ready",
        maxWorktrees,
      });
      setLocalPath("");
      setInspection(null);
      setName("");
      setGithubOwnerRepo("");
    } catch (err) {
      setLocalError(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#131720] border border-[#232B3A] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1F2633] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Conectar Repositório Git Local</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              As 5 estações padrão serão criadas automaticamente para este repositório.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddRepoModalOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#1B2230] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">Pasta local do repositório</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={localPath}
                onChange={(e) => setLocalPath(e.target.value)}
                onBlur={() => {
                  if (localPath.trim()) void inspectPath(localPath);
                }}
                placeholder="/Users/voce/Documents/meu-projeto"
                className="flex-1 rounded-lg bg-[#0B0D12] border border-[#232B3A] px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={handleBrowse}
                className="px-3 py-2 rounded-lg bg-[#1A2130] border border-[#2A3448] hover:border-cyan-400/60 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
                Escolher
              </button>
            </div>
          </div>

          {inspection?.isGitRepo && (
            <div className="rounded-lg bg-emerald-500/10 border border-emerald-400/30 px-3 py-2 text-xs text-emerald-200 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                Repositório Git detectado
              </span>
              <span className="font-mono text-emerald-300 flex items-center gap-1">
                <GitBranch className="w-3 h-3" />
                {inspection.defaultBranch}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Nome de exibição</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="code_factory"
                className="w-full rounded-lg bg-[#0B0D12] border border-[#232B3A] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">GitHub (owner/repo)</label>
              <input
                type="text"
                value={githubOwnerRepo}
                onChange={(e) => setGithubOwnerRepo(e.target.value)}
                placeholder="gustavomachadosilva/code_factory"
                className="w-full rounded-lg bg-[#0B0D12] border border-[#232B3A] px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Label de entrada na esteira</label>
              <input
                type="text"
                value={intakeLabel}
                onChange={(e) => setIntakeLabel(e.target.value)}
                placeholder="factory:ready"
                className="w-full rounded-lg bg-[#0B0D12] border border-[#232B3A] px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Worktrees simultâneos: <span className="font-mono text-cyan-300">{maxWorktrees}</span>
              </label>
              <input
                type="range"
                min={1}
                max={8}
                value={maxWorktrees}
                onChange={(e) => setMaxWorktrees(Number(e.target.value))}
                className="w-full accent-cyan-400 mt-2"
              />
            </div>
          </div>

          {localError && (
            <div className="rounded-lg bg-rose-500/10 border border-rose-400/30 px-3 py-2 text-xs text-rose-200">
              {localError}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddRepoModalOpen(false)}
              className="px-3.5 py-2 rounded-lg text-xs text-slate-300 hover:bg-[#1B2230] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-cyan-400 text-[#0B0D12] text-xs font-semibold hover:bg-cyan-300 disabled:opacity-50 transition cursor-pointer"
            >
              {submitting ? "Conectando..." : "Conectar Repositório"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
