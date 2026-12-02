import { ArrowDownLeft, ArrowUpRight, Eye, EyeOff, Layers } from "lucide-react";
import { cn } from "@/lib/utils";
import { COMPONENTS, GROUPS, IO_GROUPS } from "../inventory";
import { useMedtrack } from "../store";

export function ComponentsPanel() {
  const selected = useMedtrack((s) => s.selected);
  const ioFilter = useMedtrack((s) => s.ioFilter);
  const hidden = useMedtrack((s) => s.hidden);
  const select = useMedtrack((s) => s.select);
  const toggleIoFilter = useMedtrack((s) => s.toggleIoFilter);
  const toggleGroup = useMedtrack((s) => s.toggleGroup);

  const activeIoIds = ioFilter ? IO_GROUPS[ioFilter].ids : [];

  return (
    <div className="flex flex-col gap-3.5">
      <section className="panel animate-panel-enter p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="panel-title">Clasificación E/S (I/O)</h2>
          {ioFilter && (
            <button
              onClick={() => toggleIoFilter(ioFilter)}
              className="font-mono text-[0.7rem] text-accent hover:underline"
            >
              Ver todo
            </button>
          )}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Resalta simultáneamente las señales de entrada o los actuadores de salida.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            onClick={() => toggleIoFilter("entradas")}
            aria-pressed={ioFilter === "entradas"}
            className={cn(
              "interactive-row flex items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium",
              ioFilter === "entradas"
                ? "border-[#0A84FF] bg-[#0A84FF] text-[#F5F5F7] shadow-[0_4px_14px_rgba(10,132,255,0.4)]"
                : "border-[#F5F5F7]/10 bg-[#F5F5F7]/10 text-[#F5F5F7]/85 hover:bg-[#F5F5F7]/15",
            )}
          >
            <ArrowDownLeft className="size-4" />
            Entradas
          </button>
          <button
            onClick={() => toggleIoFilter("salidas")}
            aria-pressed={ioFilter === "salidas"}
            className={cn(
              "interactive-row flex items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium",
              ioFilter === "salidas"
                ? "border-[#FF9F0A] bg-[#FF9F0A] text-black shadow-[0_4px_14px_rgba(255,159,10,0.4)]"
                : "border-[#F5F5F7]/10 bg-[#F5F5F7]/10 text-[#F5F5F7]/85 hover:bg-[#F5F5F7]/15",
            )}
          >
            <ArrowUpRight className="size-4" />
            Salidas
          </button>
        </div>
        {ioFilter && (
          <p className="mt-2.5 rounded border border-border/70 bg-secondary/35 px-2.5 py-1.5 font-mono text-[0.68rem] leading-snug text-muted-foreground">
            {IO_GROUPS[ioFilter].subtitle}
          </p>
        )}
      </section>

      <section className="panel animate-panel-enter p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="panel-title">Capas del prototipo</h2>
          <Layers className="size-4 text-muted-foreground" />
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Alterna subsistemas para inspeccionar el montaje interno.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {GROUPS.map((g) => (
            <button
              key={g.id}
              onClick={() => toggleGroup(g.id)}
              aria-pressed={!hidden[g.id]}
              className={cn(
                "interactive-row inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium",
                hidden[g.id]
                  ? "border-border/60 bg-background/40 text-muted-foreground line-through"
                  : "border-accent/40 bg-accent/10 text-foreground hover:border-accent",
              )}
            >
              {hidden[g.id] ? (
                <EyeOff className="size-3.5 text-muted-foreground" />
              ) : (
                <Eye className="size-3.5 text-accent" />
              )}
              {g.label}
            </button>
          ))}
        </div>
      </section>

      <section className="panel animate-panel-enter p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="panel-title">Inventario de hardware</h2>
          {(selected || ioFilter) && (
            <button
              onClick={() => select(null)}
              className="font-mono text-[0.7rem] text-accent hover:underline"
            >
              Limpiar selección
            </button>
          )}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Enfoca cualquier sensor o actuador dentro de la escena 3D.
        </p>
        <div className="mt-3 space-y-3.5">
          {GROUPS.map((g) => {
            const items = COMPONENTS.filter((c) => c.group === g.id);
            if (!items.length) return null;
            return (
              <div key={g.id}>
                <p className="mb-1.5 font-mono text-[0.7rem] font-medium text-muted-foreground">
                  {g.label}
                </p>
                <ul className="space-y-1">
                  {items.map((c) => {
                    const active = selected === c.id;
                    const inIoGroup = activeIoIds.includes(c.id);
                    const isSalida = ioFilter === "salidas" && inIoGroup;
                    return (
                      <li key={c.id}>
                        <button
                          onClick={() => {
                            if (hidden[c.group]) toggleGroup(c.group);
                            select(active ? null : c.id, !active);
                          }}
                          className={cn(
                            "interactive-row flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs font-medium",
                            active
                              ? "border-accent bg-accent/15 text-foreground shadow-glow"
                              : isSalida
                                ? "border-warning/80 bg-warning/15 text-foreground"
                                : inIoGroup
                                  ? "border-accent/80 bg-accent/15 text-foreground"
                                  : "border-transparent bg-secondary/35 text-secondary-foreground hover:border-border hover:bg-secondary/75",
                          )}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span
                              className={cn(
                                "size-1.5 shrink-0 rounded-full",
                                active || (inIoGroup && !isSalida)
                                  ? "bg-accent"
                                  : isSalida
                                    ? "bg-warning"
                                    : "bg-muted-foreground/60",
                              )}
                            />
                            <span className="truncate">{c.name}</span>
                          </span>
                          {c.qty > 1 && (
                            <span className="shrink-0 font-mono text-[0.7rem] tabular-nums text-muted-foreground">
                              ×{c.qty}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
