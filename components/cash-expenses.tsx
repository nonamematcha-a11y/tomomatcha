"use client";

/* =============================================================================
 * Gastos en efectivo
 * -----------------------------------------------------------------------------
 * Cuando sale dinero del cajón durante el día (una compra de último momento,
 * un pago a proveedor) se anota aquí con su concepto. El efectivo esperado del
 * cierre y del cambio de turno lo resta, así el corte cuadra sin llevar los
 * gastos aparte en un Excel.
 *
 * Se usa en Corte de caja y en la ventana de Cerrar día, para que quien cierra
 * vea y pueda anotar el gasto justo antes de contar. Con el día cerrado ya no
 * se agrega ni se quita nada: movería un corte ya guardado.
 * ===========================================================================*/

import { useState } from "react";
import { deleteExpense, registerExpense } from "@/lib/actions";
import { useDerived, useStore } from "@/lib/store";
import { cashPart } from "@/lib/types";
import { money, time } from "@/lib/format";
import { Button, Input, cx, numericText } from "@/components/ui";

export function CashExpenses({ closed, compact }: { closed: boolean; compact?: boolean }) {
  const { state, submit, busy, currency, tz } = useStore();
  const [amount, setAmount] = useState("");
  const [concept, setConcept] = useState("");
  const [adding, setAdding] = useState(false);

  const list = state.todayExpenses;
  const total = Math.round(list.reduce((s, e) => s + e.amount, 0) * 100) / 100;
  const amountNum = Number(amount) || 0;
  const valid = amountNum > 0 && concept.trim().length > 0;

  // Lo que debería haber en el cajón ahora mismo, con la misma cuenta del
  // corte. Gastar más que eso casi siempre es un cero de más: se avisa y se
  // pide un segundo toque, sin prohibirlo (puede haber cambio sin registrar).
  const { todayOrders } = useDerived();
  const inDrawer =
    Math.round(
      ((state.todayShifts[0]?.openingFloat ?? 0) +
        todayOrders.reduce((s, o) => s + cashPart(o), 0) -
        total) *
        100,
    ) / 100;
  const tooMuch = amountNum > 0 && amountNum > inDrawer;
  const [confirmed, setConfirmed] = useState(false);

  const save = async () => {
    if (!valid) return;
    if (tooMuch && !confirmed) {
      setConfirmed(true);
      return;
    }
    const ok = await submit(() => registerExpense(amountNum, concept.trim()), {
      title: "Gasto registrado",
      detail: `${money(amountNum, currency)} · ${concept.trim()}`,
    });
    if (ok !== null) {
      setAmount("");
      setConcept("");
      setAdding(false);
      setConfirmed(false);
    }
  };

  return (
    <div className={cx("rounded-2xl border border-line bg-white", compact ? "px-4 py-3" : "p-5")}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-extrabold text-ink">
          <span aria-hidden>🧾</span> Gastos en efectivo
          {total > 0 ? (
            <span className="ml-2 font-bold text-danger">−{money(total, currency)}</span>
          ) : null}
        </p>
        {!closed && !adding ? (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="focus-ring rounded-full border-2 border-line px-3 py-1 text-xs font-extrabold text-ink hover:border-matcha"
          >
            + Registrar gasto
          </button>
        ) : null}
      </div>

      {list.length === 0 && !adding ? (
        <p className="mt-1 text-xs text-muted">
          Si hoy salió dinero del cajón para pagar algo, anótalo aquí para que el corte cuadre.
        </p>
      ) : null}

      {list.length > 0 ? (
        <ul className="mt-2 divide-y divide-line">
          {list.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 text-sm text-ink">
                <span className="block truncate font-bold">{e.concept}</span>
                <span className="text-[11px] text-muted">
                  {time(e.createdAt, tz)} · {e.createdBy}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-sm font-extrabold tabular-nums text-ink">
                  −{money(e.amount, currency)}
                </span>
                {!closed ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      submit(() => deleteExpense(e.id), {
                        title: "Gasto quitado",
                        detail: e.concept,
                      })
                    }
                    className="focus-ring rounded-full px-2 py-1 text-xs font-extrabold text-muted hover:text-danger"
                    aria-label={`Quitar el gasto ${e.concept}`}
                  >
                    Quitar
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {adding ? (
        <div className="mt-3 space-y-2">
          <Input
            type="text"
            autoFocus
            maxLength={120}
            placeholder="¿En qué se gastó? Ej. hielo, garrafón"
            aria-label="Concepto del gasto"
            value={concept}
            onChange={(ev) => setConcept(ev.target.value)}
          />
          <div className="flex gap-2">
            <div className="relative flex-1">
              <span
                aria-hidden
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-extrabold text-muted"
              >
                $
              </span>
              <Input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="Monto"
                aria-label="Monto del gasto"
                value={amount}
                onChange={(ev) => {
                  const text = numericText(ev.target.value);
                  if (text !== null) {
                    setAmount(text);
                    setConfirmed(false);
                  }
                }}
                className="!pl-8"
              />
            </div>
            <Button variant="ghost" onClick={() => {
                setAdding(false);
                setConfirmed(false);
              }}>
              Cancelar
            </Button>
            <Button disabled={!valid || busy} onClick={save}>
              {tooMuch && confirmed ? "Sí, guardar" : "Guardar"}
            </Button>
          </div>
          {tooMuch ? (
            <p className="text-xs font-bold text-danger">
              Es más de lo que debería haber en el cajón ({money(inDrawer, currency)}). Revisa el
              monto{confirmed ? "; si es correcto, toca «Sí, guardar»." : "."}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
