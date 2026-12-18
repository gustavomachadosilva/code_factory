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

export interface CliModelOption {
  id: string;
  label: string;
}

export interface CliStatus {
  id: string;
  label: string;
  installed: boolean;
  resolvedPath: string | null;
  customPath: string | null;
  version: string | null;
  authHint: string;
  availableModels: CliModelOption[];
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
  sessionCapTokens: number;
  sessionPercent: number;
  weekTotalTokens: number;
  weeklyCapTokens: number;
  weekPercent: number;
  dailyPoints: DailyTokenPoint[];
  byStation: StationTokenBreakdown[];
}

export interface Package {
  id: string;
  repoId: string;
  githubIssueNumber: number | null;
  githubUrl: string | null;
  title: string;
  body: string;
  summary: string;
  labels: string[];
  stage: string;
  status: string;
  humanReason: string | null;
  branchName: string | null;
  worktreePath: string | null;
  runnerOverride: string | null;
  modelOverride: string | null;
  retryCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  packageId: string;
  stationKey: string;
  senderRole: "human" | "agent" | "system" | string;
  kind: "text" | "tool" | "question" | "handoff" | "error" | string;
  content: Record<string, unknown>;
  createdAt: number;
}

export interface CreateManualPackageInput {
  repoId: string;
  title: string;
  body: string;
  labels?: string[];
  autoStart?: boolean;
  runnerOverride?: string | null;
  modelOverride?: string | null;
}

export interface GitHubSyncResult {
  fetchedCount: number;
  createdCount: number;
  skippedExisting: number;
  createdPackages: Package[];
}

export interface ModifiedFile {
  path: string;
  status: string;
  additions: number;
  deletions: number;
}

export interface PackageDiffResponse {
  branchName: string | null;
  worktreePath: string | null;
  files: ModifiedFile[];
  diffText: string;
}

export interface StreamChunkPayload {
  packageId: string;
  stationKey: string;
  text: string;
  reset: boolean;
}

export interface BootstrapState {
  beltPaused: boolean;
  keyStorageMode: string;
  repositories: Repository[];
  stationConfigs: StationConfig[];
  clis: CliStatus[];
  secrets: SecretListItem[];
  packages: Package[];
  tokenUsage: TokenUsageSummary;
}

export const STAGE_LABELS: Record<string, string> = {
  intake: "Intake",
  triage: "1. Triage",
  architect: "2. Architect",
  coder: "3. Coder",
  qa: "4. QA Test",
  pr_ship: "5. PR Ship",
  done: "Concluído",
  human_review: "Revisão Humana",
};

export function getModelsForRunner(clis: CliStatus[], runnerId: string): CliModelOption[] {
  const cli = clis.find((c) => c.id === runnerId);
  if (cli && cli.availableModels.length > 0) {
    return cli.availableModels;
  }
  return [{ id: "default", label: `Padrão (${runnerId})` }];
}

export const STATION_ACCESS_PRESETS: { label: string; value: string[] }[] = [
  { label: "Coder, QA", value: ["coder", "qa"] },
  { label: "Todas as estações", value: ["all"] },
  { label: "Intake, PR Ship", value: ["triage", "pr_ship"] },
  { label: "Apenas QA", value: ["qa"] },
  { label: "Apenas Coder", value: ["coder"] },
];

export function formatPercent(pct: number): string {
  if (!Number.isFinite(pct) || pct <= 0) return "0%";
  if (pct < 1) return `${pct.toFixed(1)}%`;
  return `${Math.min(100, Math.round(pct))}%`;
}

export function percentBarColor(pct: number): string {
  if (pct >= 90) return "bg-rose-400";
  if (pct >= 70) return "bg-amber-400";
  return "bg-cyan-400";
}

export function formatTokenCount(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(2)}M`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1)}k`;
  }
  return count.toLocaleString("pt-BR");
}
