import { Cpu, Eye, Factory, Kanban, KeyRound } from "lucide-react";
import { useFactoryStore } from "@/stores/useFactoryStore";
import type { NavSection } from "@/types/factory";

interface NavItem {
  id: NavSection;
  label: string;
  icon: typeof Factory;
  badge?: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: "factory", label: "Chão de Fábrica", icon: Factory },
  { id: "kanban", label: "Kanban", icon: Kanban },
  { id: "human", label: "Revisão Humana", icon: Eye, badge: "F2" },
  { id: "skills", label: "Oficina de Skills", icon: Cpu, badge: "F3" },
  { id: "vault", label: "Cofre .env & Uso", icon: KeyRound },
];

export function SidebarNav() {
  const { activeNav, setActiveNav, clis } = useFactoryStore();
  const readyRunners = clis.filter((c) => (c.id === "agy" || c.id === "claude") && c.installed).length;

  return (
    <aside className="w-16 shrink-0 border-r border-[#1F2633] bg-[#0D1017] py-3 flex flex-col items-center justify-between">
      <nav className="flex flex-col items-center gap-2 w-full px-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={item.label}
              onClick={() => setActiveNav(item.id)}
              className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition cursor-pointer ${
                active
                  ? "bg-cyan-500/15 text-cyan-300 border border-cyan-400/40 shadow-[0_0_16px_rgba(34,211,238,0.14)]"
                  : "text-slate-400 hover:text-slate-200 hover:bg-[#151A25] border border-transparent"
              }`}
            >
              <Icon className="w-5 h-5" />
              {item.badge && (
                <span className="absolute -top-1 -right-1 text-[10px] font-mono px-1 py-0.2 rounded bg-[#1A2130] border border-[#2B3548] text-slate-400">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom CLI readiness pill */}
      <button
        type="button"
        onClick={() => setActiveNav("vault")}
        title={`${readyRunners} CLI(s) de agente detectada(s)`}
        className="flex flex-col items-center gap-1 px-2 py-2 rounded-lg hover:bg-[#151A25] transition cursor-pointer"
      >
        <span
          className={`w-2.5 h-2.5 rounded-full ${
            readyRunners > 0 ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]" : "bg-amber-400"
          }`}
        />
        <span className="text-[10px] font-mono text-slate-400">{readyRunners}/2 CLI</span>
      </button>
    </aside>
  );
}
