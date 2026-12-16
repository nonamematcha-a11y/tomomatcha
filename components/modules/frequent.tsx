"use client";

/* =============================================================================
 * Clientes frecuentes
 * -----------------------------------------------------------------------------
 * TOMO quería saber qué pide normalmente quien viene seguido y armar un top de
 * clientes. Ya se pedía el nombre al cobrar («¿A nombre de?»), así que no hace
 * falta otra captura: esta pantalla agrupa los tickets de los últimos meses
 * por ese nombre y muestra visitas, gasto, lo que más pide y lo de la última
 * vez. Por eso conviene escribir nombre y apellido: «Sofía» sola junta a
 * todas las Sofías.
 *
 * Es una consulta aparte (no vive en el estado de la app): se pide al abrir la
 * pantalla y con «Actualizar».
 * ===========================================================================*/

import { useCallback, useEffect, useState } from "react";
import { frequentCustomers } from "@/lib/actions";
import { useStore } from "@/lib/store";
import { money, shortDate } from "@/lib/format";
import { FREQUENT_DAYS, type FrequentCustomer } from "@/lib/types";
import { Button, Card, EmptyState, Input, PageHeader, cx } from "@/components/ui";

function plain(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function FrequentModule() {
  const { currency, tz } = useStore();
  const [list, setList] = useState<FrequentCustomer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const r = await frequentCustomers();
    if (r.ok) setList(r.data);
    else setError(r.error);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const q = plain(search.trim());
  const shown = (list ?? []).filter((c) => !q || plain(c.name).includes(q));
  const regulars = (list ?? []).filter((c) => c.visits >= 2).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Clientes"
        title="Clientes frecuentes"
        actions={
          <Button variant="ghost" disabled={loading} onClick={() => void load()}>
            {loading ? "Cargando…" : "Actualizar"}
          </Button>
        }
      />

      <p className="text-sm leading-6 text-muted">
        Sale del nombre que se escribe al cobrar en «¿A nombre de?», de los últimos{" "}
        {FREQUENT_DAYS} días. Pide nombre y apellido para no juntar a dos personas con el mismo
        nombre.
      </p>

      <Input
        type="search"
        placeholder="Buscar por nombre"
        aria-label="Buscar cliente por nombre"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {error ? (
        <Card>
          <p className="text-sm font-bold text-danger">{error}</p>
        </Card>
      ) : list === null ? (
        <p className="text-sm text-muted">Cargando clientes…</p>
      ) : list.length === 0 ? (
        <EmptyState
          emoji="🧾"
          title="Aún no hay tickets con nombre"
          desc="En cuanto se cobre escribiendo «¿A nombre de?», el cliente aparece aquí."
        />
      ) : (
        <>
          <p className="text-xs font-bold text-muted">
            {list.length} nombres · {regulars} con dos visitas o más
          </p>
          {shown.length === 0 ? (
            <p className="text-sm text-muted">Nadie con ese nombre.</p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {shown.slice(0, 100).map((c, i) => (
                <li key={c.name + c.lastVisit}>
                  <Card>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-base font-extrabold uppercase text-ink">
                          {!q && i < 3 ? <span aria-hidden>{["🥇", "🥈", "🥉"][i]} </span> : null}
                          {c.name}
                        </p>
                        <p className="text-xs text-muted">
                          Última vez {shortDate(c.lastVisit, tz)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="display text-2xl tabular-nums text-ink">{c.visits}</p>
                        <p className="text-[11px] font-bold text-muted">
                          {c.visits === 1 ? "visita" : "visitas"} · {money(c.spent, currency)}
                        </p>
                      </div>
                    </div>
                    {c.favorites.length ? (
                      <div className="mt-3">
                        <p className="eyebrow">Lo que más pide</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {c.favorites.map((f, j) => (
                            <span
                              key={f.name}
                              className={cx(
                                "rounded-full px-3 py-1 text-xs font-extrabold",
                                j === 0 ? "bg-matcha-deep text-paper" : "bg-cream text-ink",
                              )}
                            >
                              {f.qty}× {f.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    {c.lastOrder.length ? (
                      <p className="mt-3 text-xs text-muted">
                        <strong className="text-ink">Última vez:</strong>{" "}
                        {c.lastOrder.map((it) => `${it.qty}× ${it.name}`).join(", ")}
                      </p>
                    ) : null}
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
