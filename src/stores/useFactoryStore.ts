import { create } from "zustand";
import { factoryApi, isTauriRuntime } from "@/lib/tauri";
import type {
  AddRepositoryInput,
  CliStatus,
  EnvImportResult,
  NavSection,
  Repository,
  SaveSecretInput,
  SecretListItem,
  StationConfig,
  TokenUsageSummary,
  UpdateStationConfigInput,
} from "@/types/factory";

interface FactoryStore {
  initialized: boolean;
  loading: boolean;
  isDesktop: boolean;
  error: string | null;
  toast: string | null;

  activeNav: NavSection;
  activeRepoId: string | null;
  addRepoModalOpen: boolean;

  beltPaused: boolean;
  keyStorageMode: string;
  repositories: Repository[];
  stationConfigs: StationConfig[];
  clis: CliStatus[];
  secrets: SecretListItem[];
  tokenUsage: TokenUsageSummary | null;

  setActiveNav: (nav: NavSection) => void;
  setActiveRepoId: (repoId: string | null) => void;
  setAddRepoModalOpen: (open: boolean) => void;
  clearError: () => void;
  showToast: (message: string) => void;

  bootstrap: () => Promise<void>;
  toggleBeltPause: () => Promise<void>;
  addRepository: (input: AddRepositoryInput) => Promise<void>;
  removeRepository: (repoId: string) => Promise<void>;
  updateStationConfig: (input: UpdateStationConfigInput) => Promise<void>;
  saveSecret: (input: SaveSecretInput) => Promise<void>;
  deleteSecret: (secretId: string) => Promise<void>;
  importEnvText: (raw: string, repoId: string | null, stations: string[]) => Promise<EnvImportResult | null>;
  importEnvFile: (filePath: string, repoId: string | null, stations: string[]) => Promise<EnvImportResult | null>;
  refreshClis: () => Promise<void>;
  setCliPath: (cliId: string, customPath: string | null) => Promise<void>;
  setWeeklyTokenCap: (cap: number) => Promise<void>;
}

const DEMO_FALLBACK_USAGE: TokenUsageSummary = {
  sessionId: "browser-preview",
  sessionStartedAt: Math.floor(Date.now() / 1000),
  sessionInputTokens: 0,
  sessionOutputTokens: 0,
  sessionTotalTokens: 0,
  weekTotalTokens: 0,
  weeklyCapTokens: 5_000_000,
  dailyPoints: ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((dayLabel, idx) => ({
    dayLabel,
    dateIso: `2026-12-${11 + idx}`,
    totalTokens: 0,
    isToday: idx === 6,
  })),
  byStation: [],
};

export const useFactoryStore = create<FactoryStore>((set, get) => ({
  initialized: false,
  loading: false,
  isDesktop: isTauriRuntime(),
  error: null,
  toast: null,

  activeNav: "vault",
  activeRepoId: null,
  addRepoModalOpen: false,

  beltPaused: false,
  keyStorageMode: "macOS Keychain",
  repositories: [],
  stationConfigs: [],
  clis: [],
  secrets: [],
  tokenUsage: null,

  setActiveNav: (activeNav) => set({ activeNav }),
  setActiveRepoId: (activeRepoId) => set({ activeRepoId }),
  setAddRepoModalOpen: (addRepoModalOpen) => set({ addRepoModalOpen }),
  clearError: () => set({ error: null }),
  showToast: (toast) => {
    set({ toast });
    window.setTimeout(() => {
      if (get().toast === toast) {
        set({ toast: null });
      }
    }, 3500);
  },

  bootstrap: async () => {
    if (!isTauriRuntime()) {
      set({
        initialized: true,
        loading: false,
        isDesktop: false,
        tokenUsage: DEMO_FALLBACK_USAGE,
      });
      return;
    }

    set({ loading: true, error: null });
    try {
      const data = await factoryApi.getBootstrapState();
      const firstRepoId = data.repositories[0]?.id ?? null;
      set({
        initialized: true,
        loading: false,
        isDesktop: true,
        beltPaused: data.beltPaused,
        keyStorageMode: data.keyStorageMode,
        repositories: data.repositories,
        stationConfigs: data.stationConfigs,
        clis: data.clis,
        secrets: data.secrets,
        tokenUsage: data.tokenUsage,
        activeRepoId: get().activeRepoId ?? firstRepoId,
        activeNav: data.repositories.length > 0 ? "factory" : "vault",
      });
    } catch (err) {
      set({ loading: false, initialized: true, error: String(err) });
    }
  },

  toggleBeltPause: async () => {
    const next = !get().beltPaused;
    if (!isTauriRuntime()) {
      set({ beltPaused: next });
      return;
    }
    try {
      const updated = await factoryApi.toggleBeltPause(next);
      set({ beltPaused: updated });
      get().showToast(updated ? "Esteira pausada (emergência)" : "Esteira pronta para operar");
    } catch (err) {
      set({ error: String(err) });
    }
  },

  addRepository: async (input) => {
    set({ error: null });
    try {
      const res = await factoryApi.addRepository(input);
      set((state) => ({
        repositories: [...state.repositories, res.repository],
        stationConfigs: [...state.stationConfigs, ...res.stationConfigs],
        activeRepoId: res.repository.id,
        addRepoModalOpen: false,
      }));
      get().showToast(`Repositório ${res.repository.name} conectado`);
    } catch (err) {
      set({ error: String(err) });
      throw err;
    }
  },

  removeRepository: async (repoId) => {
    try {
      await factoryApi.removeRepository(repoId);
      set((state) => {
        const remaining = state.repositories.filter((r) => r.id !== repoId);
        return {
          repositories: remaining,
          stationConfigs: state.stationConfigs.filter((s) => s.repoId !== repoId),
          secrets: state.secrets.filter((s) => s.repoId !== repoId),
          activeRepoId: state.activeRepoId === repoId ? (remaining[0]?.id ?? null) : state.activeRepoId,
        };
      });
      get().showToast("Repositório removido");
    } catch (err) {
      set({ error: String(err) });
    }
  },

  updateStationConfig: async (input) => {
    try {
      const updated = await factoryApi.updateStationConfig(input);
      set((state) => ({
        stationConfigs: state.stationConfigs.map((s) => (s.id === updated.id ? updated : s)),
      }));
      get().showToast(`${updated.displayName} atualizada (${updated.runnerId} · ${updated.modelId})`);
    } catch (err) {
      set({ error: String(err) });
    }
  },

  saveSecret: async (input) => {
    try {
      await factoryApi.saveSecret(input);
      const secrets = await factoryApi.listSecrets();
      set({ secrets });
      get().showToast(`Token ${input.name.toUpperCase()} salvo com criptografia`);
    } catch (err) {
      set({ error: String(err) });
      throw err;
    }
  },

  deleteSecret: async (secretId) => {
    try {
      await factoryApi.deleteSecret(secretId);
      set((state) => ({ secrets: state.secrets.filter((s) => s.id !== secretId) }));
      get().showToast("Token removido do cofre");
    } catch (err) {
      set({ error: String(err) });
    }
  },

  importEnvText: async (raw, repoId, stations) => {
    try {
      const result = await factoryApi.importEnvText(raw, repoId, stations);
      const secrets = await factoryApi.listSecrets();
      set({ secrets });
      get().showToast(
        `${result.importedCount} novos e ${result.updatedCount} atualizados no Cofre .env`,
      );
      return result;
    } catch (err) {
      set({ error: String(err) });
      return null;
    }
  },

  importEnvFile: async (filePath, repoId, stations) => {
    try {
      const result = await factoryApi.importEnvFile(filePath, repoId, stations);
      const secrets = await factoryApi.listSecrets();
      set({ secrets });
      get().showToast(
        `Arquivo .env importado (${result.importedCount} novos, ${result.updatedCount} atualizados)`,
      );
      return result;
    } catch (err) {
      set({ error: String(err) });
      return null;
    }
  },

  refreshClis: async () => {
    try {
      const clis = await factoryApi.detectClis();
      set({ clis });
      get().showToast("CLIs reescaneadas");
    } catch (err) {
      set({ error: String(err) });
    }
  },

  setCliPath: async (cliId, customPath) => {
    try {
      const clis = await factoryApi.setCliPath(cliId, customPath);
      set({ clis });
      get().showToast(`Caminho de ${cliId} atualizado`);
    } catch (err) {
      set({ error: String(err) });
    }
  },

  setWeeklyTokenCap: async (cap) => {
    try {
      const tokenUsage = await factoryApi.setWeeklyTokenCap(cap);
      set({ tokenUsage });
      get().showToast("Teto semanal de tokens atualizado");
    } catch (err) {
      set({ error: String(err) });
    }
  },
}));
