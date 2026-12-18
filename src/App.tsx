import { useEffect } from "react";
import { X } from "lucide-react";
import { AddRepoModal } from "@/components/AddRepoModal";
import { SidebarNav } from "@/components/SidebarNav";
import { BrowserPreviewBanner, TopHud } from "@/components/TopHud";
import { useFactoryStore } from "@/stores/useFactoryStore";
import { ComingSoonView } from "@/views/ComingSoonView";
import { FactoryPreviewView } from "@/views/FactoryPreviewView";
import { TokensVaultView } from "@/views/TokensVaultView";

export function App() {
  const { activeNav, bootstrap, initialized, error, clearError, toast } = useFactoryStore();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#0B0D12] text-[#E6EDF3] flex flex-col">
      <TopHud />
      <BrowserPreviewBanner />

      {error && (
        <div className="bg-rose-500/15 border-b border-rose-400/35 px-4 py-2 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={clearError}
            className="p-1 rounded hover:bg-rose-500/20 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 flex">
        <SidebarNav />
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto">
          {!initialized ? (
            <div className="h-full flex items-center justify-center text-xs font-mono text-slate-400">
              Inicializando Code Factory...
            </div>
          ) : activeNav === "factory" ? (
            <FactoryPreviewView />
          ) : activeNav === "vault" ? (
            <TokensVaultView />
          ) : activeNav === "human" ? (
            <ComingSoonView
              title="Sala de Revisão Humana"
              phase="Fase 2 & 3"
              description="Aqui ficarão centralizados todos os pacotes com dúvidas (?) dos agentes, limites de retry atingidos e PRs prontos para revisão de diff e merge."
            />
          ) : activeNav === "skills" ? (
            <ComingSoonView
              title="Oficina de Skills & Loadout"
              phase="Fase 3"
              description="Cartuchos de Skills plugáveis em cada estação (Triagem, Arquiteto, Coder, QA) e regras automáticas por label do GitHub."
            />
          ) : (
            <ComingSoonView
              title="Visão Kanban + Telemetria"
              phase="Fase 4"
              description="Espelho Kanban em tempo real da esteira principal com métricas de vazão, tempo de ciclo e slots de worktrees ativos."
            />
          )}
        </main>
      </div>

      <AddRepoModal />

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-lg bg-[#131720] border border-cyan-400/40 text-xs text-cyan-200 shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
