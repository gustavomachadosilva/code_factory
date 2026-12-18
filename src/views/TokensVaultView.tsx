import { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  FileUp,
  FolderPlus,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
} from "lucide-react";
import { factoryApi, isTauriRuntime } from "@/lib/tauri";
import { useFactoryStore } from "@/stores/useFactoryStore";
import {
  formatPercent,
  formatTokenCount,
  getModelsForRunner,
  percentBarColor,
  STATION_ACCESS_PRESETS,
  type StationConfig,
} from "@/types/factory";

export function TokensVaultView() {
  const {
    repositories,
    activeRepoId,
    setAddRepoModalOpen,
    stationConfigs,
    updateStationConfig,
    clis,
    refreshClis,
    setCliPath,
    secrets,
    saveSecret,
    deleteSecret,
    importEnvText,
    importEnvFile,
    tokenUsage,
    setTokenCaps,
    keyStorageMode,
    showToast,
  } = useFactoryStore();

  // Token form state
  const [tokenName, setTokenName] = useState("");
  const [tokenValue, setTokenValue] = useState("");
  const [scopeRepoId, setScopeRepoId] = useState<string>("GLOBAL");
  const [stationPresetIdx, setStationPresetIdx] = useState<number>(0);

  // Vault filters & reveal state
  const [filterScope, setFilterScope] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [revealedMap, setRevealedMap] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Import .env paste drawer
  const [importOpen, setImportOpen] = useState(false);
  const [envPaste, setEnvPaste] = useState("");

  // CLI custom path drafts
  const [cliDrafts, setCliDrafts] = useState<Record<string, string>>({});

  // Quota cap edit (session in k, week in M)
  const [editingCap, setEditingCap] = useState(false);
  const [sessionCapK, setSessionCapK] = useState(
    String(Math.round((tokenUsage?.sessionCapTokens ?? 500_000) / 1_000)),
  );
  const [capMillions, setCapMillions] = useState(
    String(((tokenUsage?.weeklyCapTokens ?? 5_000_000) / 1_000_000).toFixed(1)),
  );

  const activeRepoStations = useMemo(
    () =>
      stationConfigs
        .filter((s) => s.repoId === activeRepoId)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [stationConfigs, activeRepoId],
  );

  const filteredSecrets = useMemo(() => {
    return secrets.filter((s) => {
      const matchScope =
        filterScope === "ALL"
          ? true
          : filterScope === "GLOBAL"
            ? s.repoId === null
            : s.repoId === filterScope;
      const matchSearch = s.name.toLowerCase().includes(searchQuery.toLowerCase());
      return matchScope && matchSearch;
    });
  }, [secrets, filterScope, searchQuery]);

  const handleSaveSecret = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenName.trim() || !tokenValue.trim()) return;
    await saveSecret({
      repoId: scopeRepoId === "GLOBAL" ? null : scopeRepoId,
      name: tokenName.trim(),
      value: tokenValue.trim(),
      allowedStations: STATION_ACCESS_PRESETS[stationPresetIdx]?.value ?? ["all"],
    });
    setTokenName("");
    setTokenValue("");
  };

  const handleToggleReveal = async (secretId: string) => {
    if (revealedMap[secretId]) {
      setRevealedMap((prev) => {
        const next = { ...prev };
        delete next[secretId];
        return next;
      });
      return;
    }
    if (!isTauriRuntime()) return;
    const plain = await factoryApi.revealSecret(secretId);
    setRevealedMap((prev) => ({ ...prev, [secretId]: plain }));
  };

  const handleCopySecret = async (secretId: string) => {
    if (!isTauriRuntime()) return;
    const plain = revealedMap[secretId] ?? (await factoryApi.revealSecret(secretId));
    await navigator.clipboard.writeText(plain);
    setCopiedId(secretId);
    showToast("Token copiado para a área de transferência");
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const handleImportEnvFile = async () => {
    if (!isTauriRuntime()) return;
    const path = await factoryApi.pickEnvFile();
    if (!path) return;
    await importEnvFile(
      path,
      scopeRepoId === "GLOBAL" ? null : scopeRepoId,
      STATION_ACCESS_PRESETS[stationPresetIdx]?.value ?? ["coder", "qa"],
    );
  };

  const handleImportPaste = async () => {
    if (!envPaste.trim()) return;
    await importEnvText(
      envPaste,
      scopeRepoId === "GLOBAL" ? null : scopeRepoId,
      STATION_ACCESS_PRESETS[stationPresetIdx]?.value ?? ["coder", "qa"],
    );
    setEnvPaste("");
    setImportOpen(false);
  };

  const handleStationChange = (station: StationConfig, patch: Partial<StationConfig>) => {
    const nextRunner = patch.runnerId ?? station.runnerId;
    let nextModel = patch.modelId ?? station.modelId;
    if (patch.runnerId && patch.runnerId !== station.runnerId) {
      nextModel = getModelsForRunner(clis, nextRunner)[0]?.id ?? "default";
    }
    void updateStationConfig({
      id: station.id,
      runnerId: nextRunner,
      modelId: nextModel,
      maxRetries: patch.maxRetries ?? station.maxRetries,
      requireHumanGate: patch.requireHumanGate ?? station.requireHumanGate,
    });
  };

  const dailyPoints = tokenUsage?.dailyPoints ?? [];
  const maxDaily = Math.max(1, ...dailyPoints.map((d) => d.totalTokens));
  const sessionPct = tokenUsage?.sessionPercent ?? 0;
  const weekPct = tokenUsage?.weekPercent ?? 0;

  return (
    <div className="p-5 sm:p-6 max-w-6xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-slate-100">
            Tokens, Cofre .env, CLIs &amp; Consumo
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Monitoramento da cota dos seus planos mensais, modelos por estação e credenciais criptografadas.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-400/30 text-emerald-300">
          <Lock className="w-3.5 h-3.5" />
          <span>AES-256-GCM · {keyStorageMode}</span>
        </div>
      </div>

      {/* Top Grid: Token Consumption + Active Models per Station */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Token Consumption Card */}
        <section className="rounded-xl bg-[#131720] border border-[#1F2633] p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Uso da Cota (%)</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Porcentagem consumida na sessão atual e nos últimos 7 dias
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditingCap((v) => !v)}
              className="text-xs px-2.5 py-1 rounded-md bg-[#0B0D12] border border-[#232B3A] text-slate-300 hover:border-cyan-400/50 cursor-pointer"
            >
              Calibrar limites
            </button>
          </div>

          {editingCap && (
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-lg bg-[#0B0D12] border border-cyan-400/30 text-xs">
              <label className="flex items-center gap-1.5 text-slate-300">
                <span>Sessão (k):</span>
                <input
                  type="number"
                  step="50"
                  min="10"
                  max="50000"
                  value={sessionCapK}
                  onChange={(e) => setSessionCapK(e.target.value)}
                  className="w-20 rounded bg-[#131720] border border-[#232B3A] px-2 py-1 font-mono text-slate-100"
                />
              </label>
              <label className="flex items-center gap-1.5 text-slate-300">
                <span>Semana (M):</span>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="100"
                  value={capMillions}
                  onChange={(e) => setCapMillions(e.target.value)}
                  className="w-20 rounded bg-[#131720] border border-[#232B3A] px-2 py-1 font-mono text-slate-100"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  const sCap = Math.round(Number(sessionCapK) * 1_000);
                  const wCap = Math.round(Number(capMillions) * 1_000_000);
                  if (sCap > 0 && wCap > 0) void setTokenCaps(sCap, wCap);
                  setEditingCap(false);
                }}
                className="px-2.5 py-1 rounded bg-cyan-400 text-[#0B0D12] font-semibold cursor-pointer"
              >
                Salvar
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-[#0B0D12] border border-[#1F2633] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Sessão Atual</span>
                <span className="font-mono text-[11px] text-slate-500">
                  {formatTokenCount(tokenUsage?.sessionCapTokens ?? 500_000)}
                </span>
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-100">
                {formatPercent(sessionPct)}
              </div>
              <div className="w-full h-1.5 rounded-full bg-[#131720] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${percentBarColor(sessionPct)}`}
                  style={{ width: `${Math.min(100, sessionPct)}%` }}
                />
              </div>
            </div>

            <div className="rounded-lg bg-[#0B0D12] border border-[#1F2633] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Semana (7d)</span>
                <span className="font-mono text-[11px] text-slate-500">
                  {formatTokenCount(tokenUsage?.weeklyCapTokens ?? 5_000_000)}
                </span>
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-100">
                {formatPercent(weekPct)}
              </div>
              <div className="w-full h-1.5 rounded-full bg-[#131720] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${percentBarColor(weekPct)}`}
                  style={{ width: `${Math.min(100, weekPct)}%` }}
                />
              </div>
            </div>
          </div>

          {/* 7-day SVG Bar Chart */}
          <div className="space-y-1.5">
            <svg viewBox="0 0 420 96" className="w-full h-24" role="img" aria-label="Consumo semanal">
              <line x1="8" y1="74" x2="412" y2="74" stroke="#1F2633" strokeWidth="1" />
              {dailyPoints.map((pt, i) => {
                const x = 18 + i * 56;
                const barH = pt.totalTokens === 0 ? 4 : Math.max(8, Math.round((pt.totalTokens / maxDaily) * 56));
                const y = 74 - barH;
                return (
                  <g key={pt.dateIso}>
                    <rect
                      x={x}
                      y={y}
                      width="36"
                      height={barH}
                      rx="4"
                      fill={pt.isToday ? "#22D3EE" : "#334155"}
                      opacity={pt.totalTokens === 0 ? 0.45 : 0.9}
                    />
                    <text
                      x={x + 18}
                      y="90"
                      textAnchor="middle"
                      fill={pt.isToday ? "#E6EDF3" : "#94A3B8"}
                      fontSize="11"
                    >
                      {pt.dayLabel}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* Station Runner & Model Matrix */}
        <section className="rounded-xl bg-[#131720] border border-[#1F2633] p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Modelos &amp; CLIs por Estação</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Escolha qual CLI (plano mensal) e modelo cada estação da esteira utiliza
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400">
              {activeRepoStations.length} estações
            </span>
          </div>

          {activeRepoStations.length === 0 ? (
            <div className="flex-1 rounded-lg bg-[#0B0D12] border border-dashed border-[#273144] p-6 flex flex-col items-center justify-center text-center gap-3">
              <p className="text-xs text-slate-400 max-w-xs">
                Conecte um repositório Git local para configurar o runner (<code className="font-mono">agy</code> ou{" "}
                <code className="font-mono">claude</code>) e o modelo de cada uma das 5 estações.
              </p>
              <button
                type="button"
                onClick={() => setAddRepoModalOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-400 text-[#0B0D12] text-xs font-semibold hover:bg-cyan-300 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Conectar Primeiro Repositório
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {activeRepoStations.map((st) => {
                const models = getModelsForRunner(clis, st.runnerId);
                const selectedModelId = models.some((m) => m.id === st.modelId)
                  ? st.modelId
                  : (models[0]?.id ?? "default");
                return (
                  <div
                    key={st.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0B0D12] border border-[#1F2633]"
                  >
                    <div className="flex items-center gap-2 min-w-[110px]">
                      <span className="w-2 h-2 rounded-full bg-cyan-400" />
                      <span className="text-xs font-medium text-slate-200">{st.displayName}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`CLI da estação ${st.displayName}`}
                        value={st.runnerId}
                        onChange={(e) => handleStationChange(st, { runnerId: e.target.value })}
                        className="rounded-md bg-[#131720] border border-[#232B3A] px-2 py-1 text-xs font-mono text-cyan-300 focus:outline-none focus:border-cyan-400 cursor-pointer"
                      >
                        <option value="agy">agy</option>
                        <option value="claude">claude</option>
                      </select>

                      <select
                        aria-label={`Modelo da estação ${st.displayName}`}
                        value={selectedModelId}
                        onChange={(e) => handleStationChange(st, { modelId: e.target.value })}
                        className="max-w-[190px] rounded-md bg-[#131720] border border-[#232B3A] px-2 py-1 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-400 cursor-pointer"
                      >
                        {models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>

                      <label
                        title="Exigir aprovação humana antes de avançar"
                        className="flex items-center gap-1 text-xs text-slate-400 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={st.requireHumanGate}
                          onChange={(e) =>
                            handleStationChange(st, { requireHumanGate: e.target.checked })
                          }
                          className="accent-amber-400 cursor-pointer"
                        />
                        <span>Gate</span>
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="pt-2 border-t border-[#1F2633] flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              Proteção anti-API ativa (chaves pagas de LLM são isoladas ao rodar CLIs).
            </span>
          </div>
        </section>
      </div>

      {/* Local CLIs Detection Strip */}
      <section className="rounded-xl bg-[#131720] border border-[#1F2633] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">CLIs Locais Detectadas</h2>
          </div>
          <button
            type="button"
            onClick={() => void refreshClis()}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0D12] border border-[#232B3A] hover:border-cyan-400/50 text-xs text-slate-200 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
            Reescanear
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {clis.map((cli) => {
            const draft = cliDrafts[cli.id] ?? cli.customPath ?? "";
            return (
              <div
                key={cli.id}
                className="rounded-lg bg-[#0B0D12] border border-[#1F2633] p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-100">{cli.label}</span>
                  <span
                    className={`text-[11px] font-mono px-2 py-0.5 rounded-full border ${
                      cli.installed
                        ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-300"
                        : "bg-amber-500/15 border-amber-400/35 text-amber-300"
                    }`}
                  >
                    {cli.installed ? "Detectada" : "Não encontrada"}
                  </span>
                </div>

                <div className="text-[11px] font-mono text-slate-400 truncate" title={cli.resolvedPath ?? ""}>
                  {cli.resolvedPath ?? "Configure o caminho absoluto do binário abaixo"}
                </div>
                {cli.version && (
                  <div className="text-[11px] font-mono text-cyan-300/90 truncate">{cli.version}</div>
                )}

                <p className="text-[11px] text-slate-500 leading-relaxed">{cli.authHint}</p>

                <div className="flex gap-1.5 pt-1">
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setCliDrafts((p) => ({ ...p, [cli.id]: e.target.value }))}
                    placeholder={`/caminho/para/${cli.id}`}
                    className="flex-1 min-w-0 rounded bg-[#131720] border border-[#232B3A] px-2 py-1 text-[11px] font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => void setCliPath(cli.id, draft.trim() || null)}
                    className="px-2.5 py-1 rounded bg-[#1A2130] border border-[#2A3448] hover:border-cyan-400/50 text-[11px] text-slate-200 cursor-pointer shrink-0"
                  >
                    Aplicar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Main Encrypted .env Vault */}
      <section className="rounded-xl bg-[#131720] border border-[#1F2633] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <KeyRound className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Cofre de Tokens &amp; Variáveis (.env)</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Cadastre tokens por nome e valor ou importe seus arquivos .env locais. Valores ficam ocultos nos logs e no chat.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleImportEnvFile}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B0D12] border border-[#232B3A] hover:border-cyan-400/50 text-xs text-slate-200 cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5 text-cyan-400" />
              Arquivo .env
            </button>
            <button
              type="button"
              onClick={() => setImportOpen((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-[#0B0D12] border border-[#232B3A] hover:border-cyan-400/50 text-xs text-slate-200 cursor-pointer"
            >
              Colar .env
            </button>
          </div>
        </div>

        {/* Collapsible .env paste box */}
        {importOpen && (
          <div className="rounded-lg bg-[#0B0D12] border border-cyan-400/35 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">Colar linhas KEY=VALUE do seu .env</span>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Fechar
              </button>
            </div>
            <textarea
              rows={4}
              value={envPaste}
              onChange={(e) => setEnvPaste(e.target.value)}
              placeholder={"DATABASE_URL=postgres://...\nSTRIPE_TEST_KEY=sk_test_...\nGITHUB_TOKEN=ghp_..."}
              className="w-full rounded-lg bg-[#131720] border border-[#232B3A] p-2.5 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">
                Será importado no escopo selecionado abaixo ({scopeRepoId === "GLOBAL" ? "Global" : "Repositório"}).
              </span>
              <button
                type="button"
                onClick={handleImportPaste}
                className="px-3.5 py-1.5 rounded-lg bg-cyan-400 text-[#0B0D12] text-xs font-semibold hover:bg-cyan-300 cursor-pointer"
              >
                Importar para o Cofre
              </button>
            </div>
          </div>
        )}

        {/* Inline Quick-Add Form */}
        <form
          onSubmit={handleSaveSecret}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 p-3 rounded-lg bg-[#0B0D12] border border-[#1F2633]"
        >
          <div className="sm:col-span-3">
            <label className="block text-[11px] text-slate-400 mb-1">Nome do Token</label>
            <input
              type="text"
              required
              value={tokenName}
              onChange={(e) => setTokenName(e.target.value)}
              placeholder="EX: STRIPE_TEST_KEY"
              className="w-full rounded-lg bg-[#131720] border border-[#232B3A] px-2.5 py-1.5 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-[11px] text-slate-400 mb-1">Valor / Token</label>
            <input
              type="password"
              required
              value={tokenValue}
              onChange={(e) => setTokenValue(e.target.value)}
              placeholder="Cole o segredo aqui..."
              className="w-full rounded-lg bg-[#131720] border border-[#232B3A] px-2.5 py-1.5 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">Escopo</label>
            <select
              value={scopeRepoId}
              onChange={(e) => setScopeRepoId(e.target.value)}
              className="w-full rounded-lg bg-[#131720] border border-[#232B3A] px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-400 cursor-pointer"
            >
              <option value="GLOBAL">Global</option>
              {repositories.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.githubOwnerRepo ?? r.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3 flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <label className="block text-[11px] text-slate-400 mb-1">Estações</label>
              <select
                value={stationPresetIdx}
                onChange={(e) => setStationPresetIdx(Number(e.target.value))}
                className="w-full rounded-lg bg-[#131720] border border-[#232B3A] px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-400 cursor-pointer"
              >
                {STATION_ACCESS_PRESETS.map((p, idx) => (
                  <option key={p.label} value={idx}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-cyan-400 text-[#0B0D12] text-xs font-semibold hover:bg-cyan-300 transition cursor-pointer shrink-0"
            >
              + Salvar
            </button>
          </div>
        </form>

        {/* Scope Filters + Search */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto text-xs">
            <button
              type="button"
              onClick={() => setFilterScope("ALL")}
              className={`px-3 py-1.5 rounded-lg border font-medium cursor-pointer ${
                filterScope === "ALL"
                  ? "bg-cyan-500/15 border-cyan-400/40 text-cyan-300"
                  : "bg-[#0B0D12] border-[#1F2633] text-slate-400 hover:text-slate-200"
              }`}
            >
              Todos ({secrets.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterScope("GLOBAL")}
              className={`px-3 py-1.5 rounded-lg border font-medium cursor-pointer ${
                filterScope === "GLOBAL"
                  ? "bg-cyan-500/15 border-cyan-400/40 text-cyan-300"
                  : "bg-[#0B0D12] border-[#1F2633] text-slate-400 hover:text-slate-200"
              }`}
            >
              Global
            </button>
            {repositories.map((repo) => (
              <button
                key={repo.id}
                type="button"
                onClick={() => setFilterScope(repo.id)}
                className={`px-3 py-1.5 rounded-lg border font-medium font-mono cursor-pointer ${
                  filterScope === repo.id
                    ? "bg-cyan-500/15 border-cyan-400/40 text-cyan-300"
                    : "bg-[#0B0D12] border-[#1F2633] text-slate-400 hover:text-slate-200"
                }`}
              >
                {repo.name}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar token..."
            className="w-full sm:w-52 rounded-lg bg-[#0B0D12] border border-[#232B3A] px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>

        {/* Secrets Table */}
        <div className="overflow-x-auto rounded-lg border border-[#1F2633]">
          <table className="w-full text-left border-collapse min-w-[620px]">
            <thead>
              <tr className="bg-[#0B0D12] border-b border-[#1F2633] text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 px-3 font-medium">Nome</th>
                <th className="py-2.5 px-3 font-medium">Token</th>
                <th className="py-2.5 px-3 font-medium">Escopo</th>
                <th className="py-2.5 px-3 font-medium">Estações</th>
                <th className="py-2.5 px-3 font-medium text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2633] text-xs">
              {filteredSecrets.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Nenhum token salvo ainda. Cadastre um acima ou clique em{" "}
                    <span className="text-slate-300">Arquivo .env</span> para importar.
                  </td>
                </tr>
              ) : (
                filteredSecrets.map((secret) => {
                  const revealed = revealedMap[secret.id];
                  return (
                    <tr key={secret.id} className="hover:bg-[#171C28]/70 transition">
                      <td className="py-2.5 px-3 font-mono font-medium text-slate-100">{secret.name}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-400">
                        <span className="select-all">{revealed ?? secret.maskedValue}</span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[11px] font-mono ${
                            secret.repoId === null
                              ? "bg-cyan-500/10 border-cyan-400/30 text-cyan-300"
                              : "bg-amber-500/10 border-amber-400/30 text-amber-300"
                          }`}
                        >
                          {secret.scopeLabel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="inline-block px-2 py-0.5 rounded bg-[#0B0D12] border border-[#232B3A] text-[11px] font-mono text-slate-300">
                          {secret.allowedStations.join(", ")}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleToggleReveal(secret.id)}
                            title={revealed ? "Ocultar" : "Revelar"}
                            className="p-1.5 rounded bg-[#0B0D12] border border-[#232B3A] hover:border-cyan-400/50 text-slate-300 cursor-pointer"
                          >
                            {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopySecret(secret.id)}
                            title="Copiar"
                            className="p-1.5 rounded bg-[#0B0D12] border border-[#232B3A] hover:border-cyan-400/50 text-slate-300 cursor-pointer"
                          >
                            {copiedId === secret.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteSecret(secret.id)}
                            title="Remover"
                            className="p-1.5 rounded bg-rose-500/10 border border-rose-400/30 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
