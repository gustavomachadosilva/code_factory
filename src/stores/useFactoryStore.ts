import { create } from "zustand";
import { factoryApi, isTauriRuntime } from "@/lib/tauri";
import type {
  AddRepositoryInput,
  ChatMessage,
  CliStatus,
  CreateManualPackageInput,
  EnvImportResult,
  NavSection,
  Package,
  PackageDiffResponse,
  Repository,
  SaveSecretInput,
  SecretListItem,
  StationConfig,
  StreamChunkPayload,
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
  createPackageModalOpen: boolean;

  beltPaused: boolean;
  keyStorageMode: string;
  repositories: Repository[];
  stationConfigs: StationConfig[];
  clis: CliStatus[];
  secrets: SecretListItem[];
  packages: Package[];
  tokenUsage: TokenUsageSummary | null;

  selectedPackageId: string | null;
  drawerExpanded: boolean;
  chatByPackage: Record<string, ChatMessage[]>;
  liveStreamByPackage: Record<string, string>;
  diffByPackage: Record<string, PackageDiffResponse>;
  syncingGitHub: boolean;

  setActiveNav: (nav: NavSection) => void;
  setActiveRepoId: (repoId: string | null) => void;
  setAddRepoModalOpen: (open: boolean) => void;
  setCreatePackageModalOpen: (open: boolean) => void;
  setDrawerExpanded: (expanded: boolean) => void;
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
  setTokenCaps: (sessionCap: number, weeklyCap: number) => Promise<void>;

  // Phase 2 actions
  selectPackage: (packageId: string | null) => Promise<void>;
  loadPackageChat: (packageId: string) => Promise<void>;
  loadPackageDiff: (packageId: string) => Promise<void>;
  createManualPackage: (input: CreateManualPackageInput) => Promise<Package | null>;
  updatePackageModel: (
    packageId: string,
    runnerOverride: string | null,
    modelOverride: string | null,
  ) => Promise<void>;
  syncGitHubIssues: (repoId: string) => Promise<void>;
  startPackage: (packageId: string) => Promise<void>;
  pausePackage: (packageId: string) => Promise<void>;
  approvePackageStep: (packageId: string) => Promise<void>;
  sendPackageMessage: (packageId: string, text: string, interruptIfRunning?: boolean) => Promise<void>;
  sendBackToCoder: (packageId: string, feedback: string) => Promise<void>;
  deletePackage: (packageId: string) => Promise<void>;

  // Event receivers
  onPackageUpdated: (pkg: Package) => void;
  onChatMessage: (msg: ChatMessage) => void;
  onStreamChunk: (payload: StreamChunkPayload) => void;
  onTokenUsageUpdated: (usage: TokenUsageSummary) => void;
}

const DEMO_FALLBACK_USAGE: TokenUsageSummary = {
  sessionId: "browser-preview",
  sessionStartedAt: Math.floor(Date.now() / 1000),
  sessionInputTokens: 0,
  sessionOutputTokens: 0,
  sessionTotalTokens: 0,
  sessionCapTokens: 500_000,
  sessionPercent: 0,
  weekTotalTokens: 0,
  weeklyCapTokens: 5_000_000,
  weekPercent: 0,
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
  createPackageModalOpen: false,

  beltPaused: false,
  keyStorageMode: "macOS Keychain",
  repositories: [],
  stationConfigs: [],
  clis: [],
  secrets: [],
  packages: [],
  tokenUsage: null,

  selectedPackageId: null,
  drawerExpanded: false,
  chatByPackage: {},
  liveStreamByPackage: {},
  diffByPackage: {},
  syncingGitHub: false,

  setActiveNav: (activeNav) => set({ activeNav }),
  setActiveRepoId: (activeRepoId) => set({ activeRepoId, selectedPackageId: null }),
  setAddRepoModalOpen: (addRepoModalOpen) => set({ addRepoModalOpen }),
  setCreatePackageModalOpen: (createPackageModalOpen) => set({ createPackageModalOpen }),
  setDrawerExpanded: (drawerExpanded) => set({ drawerExpanded }),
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
        packages: data.packages,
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
          packages: state.packages.filter((p) => p.repoId !== repoId),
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

  setTokenCaps: async (sessionCap, weeklyCap) => {
    try {
      const tokenUsage = await factoryApi.setTokenCaps(sessionCap, weeklyCap);
      set({ tokenUsage });
      get().showToast("Limites de sessão e semana atualizados");
    } catch (err) {
      set({ error: String(err) });
    }
  },

  // Phase 2 Actions
  selectPackage: async (packageId) => {
    set({ selectedPackageId: packageId });
    if (!packageId) {
      set({ drawerExpanded: false });
      return;
    }
    await Promise.all([get().loadPackageChat(packageId), get().loadPackageDiff(packageId)]);
  },

  loadPackageChat: async (packageId) => {
    if (!isTauriRuntime()) return;
    try {
      const messages = await factoryApi.listPackageChat(packageId);
      set((state) => ({
        chatByPackage: { ...state.chatByPackage, [packageId]: messages },
      }));
    } catch (err) {
      set({ error: String(err) });
    }
  },

  loadPackageDiff: async (packageId) => {
    if (!isTauriRuntime()) return;
    try {
      const diff = await factoryApi.getPackageDiff(packageId);
      set((state) => ({
        diffByPackage: { ...state.diffByPackage, [packageId]: diff },
      }));
    } catch (err) {
      set({ error: String(err) });
    }
  },

  createManualPackage: async (input) => {
    set({ error: null });
    try {
      const pkg = await factoryApi.createManualPackage(input);
      get().onPackageUpdated(pkg);
      set({ createPackageModalOpen: false, selectedPackageId: pkg.id });
      await get().loadPackageChat(pkg.id);
      get().showToast(`Pacote "${pkg.title}" criado`);
      return pkg;
    } catch (err) {
      set({ error: String(err) });
      return null;
    }
  },

  updatePackageModel: async (packageId, runnerOverride, modelOverride) => {
    set({ error: null });
    try {
      const updated = await factoryApi.updatePackageModel(packageId, runnerOverride, modelOverride);
      get().onPackageUpdated(updated);
      get().showToast("Modelo do pacote atualizado");
    } catch (err) {
      set({ error: String(err) });
    }
  },

  syncGitHubIssues: async (repoId) => {
    set({ syncingGitHub: true, error: null });
    try {
      const result = await factoryApi.syncGitHubIssues(repoId);
      for (const pkg of result.createdPackages) {
        get().onPackageUpdated(pkg);
      }
      set({ syncingGitHub: false });
      get().showToast(
        result.createdCount > 0
          ? `${result.createdCount} nova(s) issue(s) adicionada(s) à esteira`
          : `Sincronizado (${result.fetchedCount} encontrada(s), nenhuma nova)`,
      );
    } catch (err) {
      set({ syncingGitHub: false, error: String(err) });
    }
  },

  startPackage: async (packageId) => {
    set({ error: null });
    try {
      const pkg = await factoryApi.startPackage(packageId);
      get().onPackageUpdated(pkg);
      get().showToast(`Pacote iniciado na estação ${pkg.stage}`);
    } catch (err) {
      set({ error: String(err) });
    }
  },

  pausePackage: async (packageId) => {
    try {
      const pkg = await factoryApi.pausePackage(packageId);
      get().onPackageUpdated(pkg);
      get().showToast("Pacote pausado");
    } catch (err) {
      set({ error: String(err) });
    }
  },

  approvePackageStep: async (packageId) => {
    set({ error: null });
    try {
      const pkg = await factoryApi.approvePackageStep(packageId);
      get().onPackageUpdated(pkg);
      get().showToast(
        pkg.status === "done" ? "Pacote aprovado e concluído!" : `Avançando para ${pkg.stage}`,
      );
    } catch (err) {
      set({ error: String(err) });
    }
  },

  sendPackageMessage: async (packageId, text, interruptIfRunning = true) => {
    set({ error: null });
    try {
      const msg = await factoryApi.sendPackageMessage(packageId, text, interruptIfRunning);
      get().onChatMessage(msg);
    } catch (err) {
      set({ error: String(err) });
    }
  },

  sendBackToCoder: async (packageId, feedback) => {
    set({ error: null });
    try {
      const pkg = await factoryApi.sendBackToCoder(packageId, feedback);
      get().onPackageUpdated(pkg);
      get().showToast("Pacote devolvido para a estação Coder");
    } catch (err) {
      set({ error: String(err) });
    }
  },

  deletePackage: async (packageId) => {
    try {
      await factoryApi.deletePackage(packageId, true);
      set((state) => ({
        packages: state.packages.filter((p) => p.id !== packageId),
        selectedPackageId: state.selectedPackageId === packageId ? null : state.selectedPackageId,
      }));
      get().showToast("Pacote e worktree removidos");
    } catch (err) {
      set({ error: String(err) });
    }
  },

  onPackageUpdated: (pkg) => {
    set((state) => {
      const exists = state.packages.some((p) => p.id === pkg.id);
      const packages = exists
        ? state.packages.map((p) => (p.id === pkg.id ? pkg : p))
        : [pkg, ...state.packages];
      return { packages };
    });
    if (get().selectedPackageId === pkg.id && pkg.status !== "running") {
      void get().loadPackageDiff(pkg.id);
    }
  },

  onChatMessage: (msg) => {
    set((state) => {
      const existing = state.chatByPackage[msg.packageId] ?? [];
      if (existing.some((m) => m.id === msg.id)) {
        return state;
      }
      return {
        chatByPackage: {
          ...state.chatByPackage,
          [msg.packageId]: [...existing, msg],
        },
      };
    });
  },

  onStreamChunk: (payload) => {
    set((state) => ({
      liveStreamByPackage: {
        ...state.liveStreamByPackage,
        [payload.packageId]: payload.reset
          ? ""
          : (state.liveStreamByPackage[payload.packageId] ?? "") + payload.text,
      },
    }));
  },

  onTokenUsageUpdated: (tokenUsage) => set({ tokenUsage }),
}));
