import { useEffect } from "react";
import { X } from "lucide-react";
import { AddRepoModal } from "@/components/AddRepoModal";
import { CreatePackageModal } from "@/components/CreatePackageModal";
import { SidebarNav } from "@/components/SidebarNav";
import { BrowserPreviewBanner, TopHud } from "@/components/TopHud";
import { factoryApi, isTauriRuntime } from "@/lib/tauri";
import { useFactoryStore } from "@/stores/useFactoryStore";
import { ComingSoonView } from "@/views/ComingSoonView";
import { FactoryFloorView } from "@/views/FactoryFloorView";
import { HumanReviewView } from "@/views/HumanReviewView";
import { TokensVaultView } from "@/views/TokensVaultView";

export function App() {
  const {
    activeNav,
    bootstrap,
    initialized,
    error,
    clearError,
    toast,
    onPackageUpdated,
    onChatMessage,
    onStreamChunk,
    onTokenUsageUpdated,
  } = useFactoryStore();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cleanup: (() => void) | undefined;
    void factoryApi
      .subscribeEvents({
        onPackageUpdated,
        onChatMessage,
        onStreamChunk,
        onTokenUsageUpdated,
      })
      .then((unlisten) => {
        cleanup = unlisten;
      });
    return () => {
      cleanup?.();
    };
  }, [onPackageUpdated, onChatMessage, onStreamChunk, onTokenUsageUpdated]);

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
            <FactoryFloorView />
          ) : activeNav === "human" ? (
            <HumanReviewView />
          ) : activeNav === "vault" ? (
            <TokensVaultView />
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
      <CreatePackageModal />

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-lg bg-[#131720] border border-cyan-400/40 text-xs text-cyan-200 shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
