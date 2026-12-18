import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  AddRepositoryInput,
  AddRepositoryResponse,
  BootstrapState,
  CliStatus,
  EnvImportResult,
  RepoInspection,
  SaveSecretInput,
  SecretListItem,
  StationConfig,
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

  pickDirectory: async (): Promise<string | null> => {
    const selected = await open({ directory: true, multiple: false, title: "Selecionar repositório Git" });
    return typeof selected === "string" ? selected : null;
  },

  pickEnvFile: async (): Promise<string | null> => {
    const selected = await open({ directory: false, multiple: false, title: "Selecionar arquivo .env" });
    return typeof selected === "string" ? selected : null;
  },
};
