export type NavSection = "factory" | "kanban" | "human" | "skills" | "vault";

export interface Repository {
  id: string;
  name: string;
  localPath: string;
  githubOwnerRepo: string | null;
  defaultBranch: string;
  intakeLabel: string;
  maxWorktrees: number;
  createdAt: number;
}

export interface RepoInspection {
  isGitRepo: boolean;
  rootPath: string;
  name: string;
  githubOwnerRepo: string | null;
  defaultBranch: string;
  error: string | null;
}

export interface AddRepositoryInput {
  localPath: string;
  name?: string;
  githubOwnerRepo?: string;
  intakeLabel?: string;
  maxWorktrees?: number;
}

export interface AddRepositoryResponse {
  repository: Repository;
  stationConfigs: StationConfig[];
}

export interface StationConfig {
  id: string;
  repoId: string;
  stationKey: string;
  displayName: string;
  runnerId: string;
  modelId: string;
  maxRetries: number;
  requireHumanGate: boolean;
  sortOrder: number;
}

export interface UpdateStationConfigInput {
  id: string;
  runnerId: string;
  modelId: string;
  maxRetries: number;
  requireHumanGate: boolean;
}

export interface SecretListItem {
  id: string;
  repoId: string | null;
  scopeLabel: string;
  name: string;
  maskedValue: string;
  allowedStations: string[];
  updatedAt: number;
}

export interface SaveSecretInput {
  id?: string;
  repoId: string | null;
  name: string;
  value: string;
  allowedStations: string[];
}

export interface EnvImportResult {
  importedCount: number;
  updatedCount: number;
  skippedLines: number;
  names: string[];
}

export interface CliStatus {
  id: string;
  label: string;
  installed: boolean;
  resolvedPath: string | null;
  customPath: string | null;
  version: string | null;
  authHint: string;
}

export interface DailyTokenPoint {
  dayLabel: string;
  dateIso: string;
  totalTokens: number;
  isToday: boolean;
}

export interface StationTokenBreakdown {
  stationKey: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface TokenUsageSummary {
  sessionId: string;
  sessionStartedAt: number;
  sessionInputTokens: number;
  sessionOutputTokens: number;
  sessionTotalTokens: number;
  weekTotalTokens: number;
  weeklyCapTokens: number;
  dailyPoints: DailyTokenPoint[];
  byStation: StationTokenBreakdown[];
}

export interface BootstrapState {
  beltPaused: boolean;
  keyStorageMode: string;
  repositories: Repository[];
  stationConfigs: StationConfig[];
  clis: CliStatus[];
  secrets: SecretListItem[];
  tokenUsage: TokenUsageSummary;
}

export const RUNNER_MODELS: Record<string, { label: string; models: string[] }> = {
  agy: {
    label: "Antigravity (agy)",
    models: ["gemini-2.5-pro", "gemini-2.5-flash", "claude-sonnet-4", "default"],
  },
  claude: {
    label: "Claude Code (claude)",
    models: ["claude-sonnet-4", "claude-opus-4", "claude-haiku-3.5", "default"],
  },
};

export const STATION_ACCESS_PRESETS: { label: string; value: string[] }[] = [
  { label: "Coder, QA", value: ["coder", "qa"] },
  { label: "Todas as estações", value: ["all"] },
  { label: "Intake, PR Ship", value: ["triage", "pr_ship"] },
  { label: "Apenas QA", value: ["qa"] },
  { label: "Apenas Coder", value: ["coder"] },
];

export function formatTokenCount(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(2)}M`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1)}k`;
  }
  return count.toLocaleString("pt-BR");
}
