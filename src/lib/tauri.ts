import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  AddRepositoryInput,
  AddRepositoryResponse,
  BootstrapState,
  ChatMessage,
  CliStatus,
  CreateManualPackageInput,
  EnvImportResult,
  GitHubSyncResult,
  Package,
  PackageDiffResponse,
  RepoInspection,
  SaveSecretInput,
  SecretListItem,
  StationConfig,
  StreamChunkPayload,
  TokenUsageSummary,
  UpdateStationConfigInput,
} from "@/types/factory";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export const factoryApi = {
  getBootstrapState: () => invoke<BootstrapState>("get_bootstrap_state"),
  toggleBeltPause: (paused: boolean) => invoke<boolean>("toggle_belt_pause", { paused }),

  inspectLocalRepo: (path: string) => invoke<RepoInspection>("inspect_local_repo", { path }),
  addRepository: (input: AddRepositoryInput) =>
    invoke<AddRepositoryResponse>("add_repository", { input }),
  removeRepository: (repoId: string) => invoke<void>("remove_repository", { repoId }),

  updateStationConfig: (input: UpdateStationConfigInput) =>
    invoke<StationConfig>("update_station_config", { input }),

  listSecrets: () => invoke<SecretListItem[]>("list_secrets"),
  saveSecret: (input: SaveSecretInput) => invoke<SecretListItem>("save_secret", { input }),
  revealSecret: (secretId: string) => invoke<string>("reveal_secret", { secretId }),
  deleteSecret: (secretId: string) => invoke<void>("delete_secret", { secretId }),
  importEnvText: (rawContent: string, repoId: string | null, allowedStations: string[]) =>
    invoke<EnvImportResult>("import_env_text", { rawContent, repoId, allowedStations }),
  importEnvFile: (filePath: string, repoId: string | null, allowedStations: string[]) =>
    invoke<EnvImportResult>("import_env_file", { filePath, repoId, allowedStations }),

  detectClis: () => invoke<CliStatus[]>("detect_clis"),
  setCliPath: (cliId: string, customPath: string | null) =>
    invoke<CliStatus[]>("set_cli_path", { cliId, customPath }),
  setWeeklyTokenCap: (weeklyCapTokens: number) =>
    invoke<TokenUsageSummary>("set_weekly_token_cap", { weeklyCapTokens }),
  setTokenCaps: (sessionCapTokens: number, weeklyCapTokens: number) =>
    invoke<TokenUsageSummary>("set_token_caps", { sessionCapTokens, weeklyCapTokens }),

  // Phase 2: Packages, GitHub Sync, Chat & Diff
  listPackages: (repoId?: string) => invoke<Package[]>("list_packages", { repoId: repoId ?? null }),
  createManualPackage: (input: CreateManualPackageInput) =>
    invoke<Package>("create_manual_package", { input }),
  updatePackageModel: (
    packageId: string,
    runnerOverride: string | null,
    modelOverride: string | null,
  ) => invoke<Package>("update_package_model", { packageId, runnerOverride, modelOverride }),
  syncGitHubIssues: (repoId: string) => invoke<GitHubSyncResult>("sync_github_issues", { repoId }),
  startPackage: (packageId: string) => invoke<Package>("start_package", { packageId }),
  pausePackage: (packageId: string) => invoke<Package>("pause_package", { packageId }),
  approvePackageStep: (packageId: string) => invoke<Package>("approve_package_step", { packageId }),
  sendPackageMessage: (packageId: string, text: string, interruptIfRunning = true) =>
    invoke<ChatMessage>("send_package_message", { packageId, text, interruptIfRunning }),
  sendBackToCoder: (packageId: string, feedback: string) =>
    invoke<Package>("send_back_to_coder", { packageId, feedback }),
  listPackageChat: (packageId: string) => invoke<ChatMessage[]>("list_package_chat", { packageId }),
  getPackageDiff: (packageId: string) => invoke<PackageDiffResponse>("get_package_diff", { packageId }),
  deletePackage: (packageId: string, cleanupWorktree = true) =>
    invoke<void>("delete_package", { packageId, cleanupWorktree }),

  pickDirectory: async (): Promise<string | null> => {
    const selected = await open({ directory: true, multiple: false, title: "Selecionar repositório Git" });
    return typeof selected === "string" ? selected : null;
  },

  pickEnvFile: async (): Promise<string | null> => {
    const selected = await open({ directory: false, multiple: false, title: "Selecionar arquivo .env" });
    return typeof selected === "string" ? selected : null;
  },

  subscribeEvents: async (handlers: {
    onPackageUpdated: (pkg: Package) => void;
    onChatMessage: (msg: ChatMessage) => void;
    onStreamChunk: (chunk: StreamChunkPayload) => void;
    onTokenUsageUpdated: (usage: TokenUsageSummary) => void;
  }): Promise<UnlistenFn> => {
    const unlisteners = await Promise.all([
      listen<Package>("factory:package_updated", (e) => handlers.onPackageUpdated(e.payload)),
      listen<ChatMessage>("factory:chat_message", (e) => handlers.onChatMessage(e.payload)),
      listen<StreamChunkPayload>("factory:stream_chunk", (e) => handlers.onStreamChunk(e.payload)),
      listen<TokenUsageSummary>("factory:token_usage_updated", (e) =>
        handlers.onTokenUsageUpdated(e.payload),
      ),
    ]);
    return () => {
      for (const unlisten of unlisteners) {
        unlisten();
      }
    };
  },
};
