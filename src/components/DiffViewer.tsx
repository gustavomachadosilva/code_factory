import { FileCode2, GitBranch, RefreshCw } from "lucide-react";
import type { PackageDiffResponse } from "@/types/factory";

interface DiffViewerProps {
  diff: PackageDiffResponse | undefined;
  onRefresh: () => void;
}

export function DiffViewer({ diff, onRefresh }: DiffViewerProps) {
  if (!diff || !diff.worktreePath) {
    return (
      <div className="p-6 text-center text-xs text-slate-500 space-y-2">
        <p>Este pacote ainda não possui um git worktree ativo.</p>
        <p>Inicie o pacote na esteira para isolar a branch e acompanhar o diff em tempo real.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Diff Header */}
      <div className="px-4 py-2.5 border-b border-[#1F2633] flex items-center justify-between gap-2 bg-[#0F1219]">
        <div className="flex items-center gap-2 min-w-0">
          <GitBranch className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="text-xs font-mono text-cyan-300 truncate">
            {diff.branchName ?? "worktree"}
          </span>
          <span className="text-[11px] font-mono text-slate-500">
            ({diff.files.length} arquivo{diff.files.length === 1 ? "" : "s"})
          </span>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="flex items-center gap-1 px-2 py-1 rounded bg-[#131720] border border-[#232B3A] hover:border-cyan-400/50 text-[11px] text-slate-300 cursor-pointer"
        >
          <RefreshCw className="w-3 h-3" />
          Atualizar
        </button>
      </div>

      {/* Modified Files Strip */}
      {diff.files.length > 0 && (
        <div className="px-4 py-2 border-b border-[#1F2633] flex flex-wrap gap-1.5 bg-[#0D1017]">
          {diff.files.map((f) => (
            <span
              key={f.path}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#131720] border border-[#232B3A] text-[11px] font-mono text-slate-200"
            >
              <FileCode2 className="w-3 h-3 text-slate-400" />
              <span>{f.path}</span>
              <span className="text-emerald-400">+{f.additions}</span>
              <span className="text-rose-400">-{f.deletions}</span>
            </span>
          ))}
        </div>
      )}

      {/* Unified Diff Body */}
      <div className="flex-1 min-h-0 overflow-auto p-3 font-mono text-[11px] leading-relaxed bg-[#0B0D12]">
        {!diff.diffText.trim() ? (
          <div className="py-10 text-center text-slate-500">
            Nenhuma alteração de código no worktree até o momento.
          </div>
        ) : (
          diff.diffText.split("\n").map((line, idx) => {
            let lineClass = "text-slate-300";
            if (line.startsWith("+") && !line.startsWith("+++")) {
              lineClass = "bg-emerald-500/10 text-emerald-300";
            } else if (line.startsWith("-") && !line.startsWith("---")) {
              lineClass = "bg-rose-500/10 text-rose-300";
            } else if (line.startsWith("@@")) {
              lineClass = "bg-cyan-500/10 text-cyan-300 font-semibold";
            } else if (line.startsWith("diff --git")) {
              lineClass = "text-amber-300 font-semibold pt-2";
            }
            return (
              <div key={idx} className={`px-2 whitespace-pre-wrap break-all ${lineClass}`}>
                {line || " "}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
