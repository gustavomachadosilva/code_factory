import { ArrowRight, Sparkles } from "lucide-react";
import { useFactoryStore } from "@/stores/useFactoryStore";

interface ComingSoonViewProps {
  title: string;
  phase: string;
  description: string;
}

export function ComingSoonView({ title, phase, description }: ComingSoonViewProps) {
  const setActiveNav = useFactoryStore((s) => s.setActiveNav);

  return (
    <div className="h-full factory-dot-grid flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl bg-[#131720]/95 border border-[#232B3A] p-7 text-center space-y-4">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 text-xs font-mono">
          <Sparkles className="w-3.5 h-3.5" />
          {phase}
        </div>
        <h2 className="text-base font-semibold text-slate-100">{title}</h2>
        <p className="text-xs text-slate-400 leading-relaxed">{description}</p>
        <div className="flex items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => setActiveNav("factory")}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1A2130] border border-[#2A3448] hover:border-cyan-400/50 text-xs text-slate-200 cursor-pointer"
          >
            Ir para Esteira
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveNav("vault")}
            className="px-3.5 py-2 rounded-lg bg-cyan-400 text-[#0B0D12] text-xs font-semibold hover:bg-cyan-300 cursor-pointer"
          >
            Cofre .env &amp; CLIs
          </button>
        </div>
      </div>
    </div>
  );
}
