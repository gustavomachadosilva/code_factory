import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bot,
  HelpCircle,
  Send,
  Square,
  Wrench,
} from "lucide-react";
import { useFactoryStore } from "@/stores/useFactoryStore";
import { STAGE_LABELS, type Package } from "@/types/factory";

interface AgentChatProps {
  pkg: Package;
}

export function AgentChat({ pkg }: AgentChatProps) {
  const { chatByPackage, liveStreamByPackage, sendPackageMessage, pausePackage } =
    useFactoryStore();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const messages = chatByPackage[pkg.id] ?? [];
  const liveStream = liveStreamByPackage[pkg.id] ?? "";
  const isRunning = pkg.status === "running";

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, liveStream]);

  const handleSend = async (textToSend?: string) => {
    const content = (textToSend ?? draft).trim();
    if (!content || sending) return;
    setSending(true);
    if (!textToSend) setDraft("");
    try {
      await sendPackageMessage(pkg.id, content, true);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void handleSend();
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Scrollable Single Continuous Timeline */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
        {messages.length === 0 && !liveStream && (
          <div className="py-10 text-center text-xs text-slate-500 space-y-1.5">
            <p className="text-slate-400">Chat único deste pacote ainda sem mensagens.</p>
            <p>
              Inicie o pacote na esteira ou envie um prompt abaixo para orientar o agente antes mesmo de começar.
            </p>
          </div>
        )}

        {messages.map((msg) => {
          if (msg.kind === "handoff") {
            const fromKey = String(msg.content.fromStation ?? msg.stationKey);
            const toKey = String(msg.content.toStation ?? "");
            const summary = String(msg.content.summary ?? "");
            return (
              <div key={msg.id} className="py-1">
                <div className="flex items-center gap-2 text-[11px] font-mono text-cyan-300/90">
                  <div className="flex-1 h-px bg-[#1F2633]" />
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-400/25">
                    <span>{STAGE_LABELS[fromKey] ?? fromKey}</span>
                    <ArrowRight className="w-3 h-3" />
                    <span>{STAGE_LABELS[toKey] ?? toKey}</span>
                  </span>
                  <div className="flex-1 h-px bg-[#1F2633]" />
                </div>
                {summary && (
                  <p className="text-[11px] text-slate-400 text-center mt-1.5 px-4">{summary}</p>
                )}
              </div>
            );
          }

          if (msg.kind === "tool") {
            const label = String(msg.content.label ?? "Tool");
            return (
              <div key={msg.id} className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0B0D12] border border-[#1F2633]">
                  <Wrench className="w-3 h-3 text-cyan-400" />
                  <span>{label}</span>
                </span>
              </div>
            );
          }

          if (msg.kind === "error") {
            const text = String(msg.content.text ?? "Erro desconhecido");
            return (
              <div
                key={msg.id}
                className="rounded-xl bg-rose-500/10 border border-rose-400/35 p-3 text-xs text-rose-200 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="whitespace-pre-wrap break-words">{text}</div>
              </div>
            );
          }

          if (msg.kind === "question") {
            const question = String(msg.content.question ?? "");
            const options = Array.isArray(msg.content.options)
              ? msg.content.options.map(String)
              : [];
            return (
              <div
                key={msg.id}
                className="rounded-xl bg-amber-500/10 border border-amber-400/45 p-3.5 space-y-2.5 shadow-[0_0_20px_rgba(245,158,11,0.08)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                    <HelpCircle className="w-4 h-4" />
                    Pergunta do Agente · {STAGE_LABELS[msg.stationKey] ?? msg.stationKey}
                  </span>
                </div>
                <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap">{question}</p>
                {options.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        disabled={sending}
                        onClick={() => void handleSend(opt)}
                        className="px-2.5 py-1 rounded-lg bg-[#0B0D12] border border-amber-400/40 hover:bg-amber-400 hover:text-[#0B0D12] text-xs font-medium text-amber-200 transition cursor-pointer"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          // Standard text message (human or agent)
          const text = String(msg.content.text ?? "");
          if (msg.senderRole === "human") {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-xl rounded-tr-sm bg-cyan-500/15 border border-cyan-400/35 px-3.5 py-2.5 text-xs text-slate-100 whitespace-pre-wrap break-words">
                  {text}
                </div>
              </div>
            );
          }

          const runnerId = msg.content.runnerId ? String(msg.content.runnerId) : null;
          const modelId = msg.content.modelId ? String(msg.content.modelId) : null;
          return (
            <div key={msg.id} className="space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Bot className="w-3.5 h-3.5 text-cyan-400" />
                <span className="font-medium text-slate-300">
                  {STAGE_LABELS[msg.stationKey] ?? msg.stationKey}
                </span>
                {runnerId && (
                  <span className="font-mono px-1.5 py-0.2 rounded bg-[#0B0D12] border border-[#1F2633] text-cyan-300">
                    {runnerId}
                  </span>
                )}
                {modelId && (
                  <span className="font-mono text-slate-500">{modelId}</span>
                )}
              </div>
              <div className="rounded-xl rounded-tl-sm bg-[#0F131C] border border-[#1F2633] px-3.5 py-2.5 text-xs text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                {text}
              </div>
            </div>
          );
        })}

        {/* Live Streaming Output */}
        {(isRunning || liveStream) && (
          <div className="rounded-xl bg-[#0F131C] border border-cyan-400/40 p-3 space-y-1.5 shadow-[0_0_20px_rgba(34,211,238,0.08)]">
            <div className="flex items-center gap-2 text-[11px] font-mono text-cyan-300">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              <span>{STAGE_LABELS[pkg.stage] ?? pkg.stage} executando ao vivo...</span>
            </div>
            {liveStream && (
              <div className="text-xs text-slate-200 font-mono whitespace-pre-wrap break-words max-h-64 overflow-y-auto">
                {liveStream}
              </div>
            )}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Bottom Prompt Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-[#1F2633] bg-[#0F1219] space-y-2 shrink-0"
      >
        <div className="flex gap-2">
          <textarea
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={
              pkg.humanReason === "question"
                ? "Responda à dúvida do agente para destravar a esteira..."
                : isRunning
                  ? "Enviar instrução para interromper e redirecionar o agente..."
                  : "Envie um prompt, pergunte algo ou dê novas instruções para este pacote..."
            }
            className="flex-1 resize-none rounded-lg bg-[#0B0D12] border border-[#232B3A] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500 font-mono">
            Enter envia · Shift+Enter quebra linha
          </span>
          <div className="flex items-center gap-1.5">
            {isRunning && (
              <button
                type="button"
                onClick={() => void pausePackage(pkg.id)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-400/35 text-rose-300 text-xs font-medium hover:bg-rose-500/20 cursor-pointer"
              >
                <Square className="w-3 h-3" />
                Pausar
              </button>
            )}
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-400 text-[#0B0D12] text-xs font-semibold hover:bg-cyan-300 disabled:opacity-40 transition cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {isRunning ? "Direcionar" : "Enviar"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
