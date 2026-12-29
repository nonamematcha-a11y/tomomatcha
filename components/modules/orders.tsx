"use client";

import Link from "next/link";
import { useState } from "react";
import { cancelOrder, deleteOrder, moveOrder } from "@/lib/actions";
import { useDerived, useStore } from "@/lib/store";
import { recountNotice } from "@/lib/recount";
import { dayKey, minutesSince, money, time } from "@/lib/format";
import {
  ORDER_FLOW,
  PAYMENT_META,
  SERVICE_META,
  STATUS_META,
  type Order,
  type OrderStatus, cardPart, cashPart, discountAmount, groupExtras} from "@/lib/types";
import { Icons } from "@/components/icons";
import {
  Badge,
  Button,
  Card,
  ConfirmButton,
  EmptyState,
  PageHeader,
  cx,
} from "@/components/ui";


const EMPTY_COPY: Record<OrderStatus, string> = {
  nuevo: "Nada por hacer. Al cobrar, el pedido aparece aquí.",
  preparando: "Sin pedidos en preparación.",
  listo: "Sin pedidos listos por entregar.",
  entregado: "Aún no hay entregas hoy.",
  cancelado: "Sin cancelaciones.",
};

const DELIVERED_CAP = 6;

/**
 * Tablero tipo semáforo (pedido de Alejandro, 29/11): cada columna tiene su
 * color de la marca en el borde de las tarjetas y en su encabezado, nunca en
 * el fondo. Por hacer en Naranja 01 y Entregado en Tomo verde
 * tenue (ya no pide atención). El rojo queda reservado para el pedido que
 * lleva demasiado: desde WAIT_LATE_MIN minutos el borde se vuelve rojo y la
 * etiqueta muestra ⚠.
 */
const WAIT_WARN_MIN = 10;
const WAIT_LATE_MIN = 20;

const LANE: Record<
  OrderStatus,
  { border: string; dot: string; badge: string }
> = {
  nuevo: { border: "border-[#CF4E2E]", dot: "bg-[#CF4E2E]", badge: "bg-[#CF4E2E] text-white" },
  preparando: { border: "border-[#CF4E2E]", dot: "bg-[#CF4E2E]", badge: "bg-[#CF4E2E] text-white" },
  listo: { border: "border-[#EAB832]", dot: "bg-[#EAB832]", badge: "bg-[#EAB832] text-ink" },
  entregado: { border: "border-[#5A7D61]/45", dot: "bg-[#5A7D61]", badge: "bg-[#5A7D61] text-white" },
  cancelado: { border: "border-line", dot: "bg-muted", badge: "bg-cream text-muted" },
};

/* ------------------------------ Tarjeta de pedido ----------------------------- */

function OrderCard({ order }: { order: Order }) {
  const { state, tz, currency, submit, busy } = useStore();
  const delivered = order.status === "entregado";
  const waited = minutesSince(order.createdAt);
  const isAdmin = state.role === "admin";
  const [moreOpen, setMoreOpen] = useState(false);

  const late = !delivered && order.status !== "cancelado" && waited >= WAIT_LATE_MIN;

  return (
    <Card
      className={cx(
        "animate-rise border-2",
        late ? "border-[3px] border-danger" : LANE[order.status].border,
        delivered && "opacity-85",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-extrabold text-ink">
          #{order.folio}
          <span className="ml-2 text-xs font-bold text-muted">
            {time(order.createdAt, tz)}
          </span>
        </p>
        {delivered ? (
          order.deliveredAt ? (
            <Badge tone="neutral">✔ {time(order.deliveredAt, tz)}</Badge>
          ) : null
        ) : (
          late ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-danger px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-white">
              <span aria-hidden>⚠</span> {waitText(waited)}
            </span>
          ) : (
            <Badge tone={waited >= WAIT_WARN_MIN ? "amber" : "neutral"}>
              hace {waitText(waited)}
            </Badge>
          )
        )}
      </div>

      {/* El nombre va primero y resaltado: es lo que se grita en barra al entregar. */}
      {order.customerName ? (
        <p className="mt-2 break-words rounded-xl bg-[#EAB832] px-3 py-2 text-xl font-extrabold uppercase leading-tight tracking-wide text-ink">
          {order.customerName}
        </p>
      ) : null}

      <p className="mt-2">
        <Badge tone={order.serviceMode === "llevar" ? "ink" : "matcha"}>
          {SERVICE_META[order.serviceMode].emoji}{" "}
          {SERVICE_META[order.serviceMode].label}
        </Badge>
      </p>

      <div className="mt-3 space-y-2.5">
        {order.items.map((item, idx) => {
          // Desglose con los precios guardados al cobrar: base, leche y extras.
          // La leche no guarda su cargo aparte; es lo que queda de los
          // modificadores después de restar los extras.
          const extras = item.modifiers.extras ?? [];
          const extrasSum = extras.reduce((sum, e) => sum + e.price, 0);
          const milkCharge = Math.max(
            Math.round((item.modsPrice - extrasSum) * 100) / 100,
            0,
          );
          const breakdown: { label: string; amount: string }[] = [
            { label: item.name, amount: money(item.unitPrice, currency) },
          ];
          if (item.modifiers.milkName) {
            breakdown.push({
              label: `Leche ${item.modifiers.milkName}`,
              amount: milkCharge > 0 ? `+${money(milkCharge, currency)}` : "sin costo",
            });
          }
          for (const extra of groupExtras(extras)) {
            breakdown.push({ label: extra.label, amount: `+${money(extra.amount, currency)}` });
          }
          const details: string[] = [];
          if (item.modifiers.sweetness !== undefined) {
            details.push(
              item.modifiers.sweetness === 0
                ? "Sin azúcar"
                : `${item.modifiers.sweetness}% dulzor`,
            );
          }
          if (item.modifiers.temperature) {
            details.push(
              item.modifiers.temperature === "caliente" ? "Caliente" : "Frío",
            );
          }
          return (
            <div key={idx}>
              <p className="flex items-baseline justify-between gap-2 text-sm font-bold text-ink">
                <span>
                  {item.qty}× <span aria-hidden>{item.emoji}</span> {item.name}
                </span>
                {/* Precio de la línea (producto + leche/extras) por cantidad,
                    para cuadrar el ticket sin abrir la administración. */}
                <span className="shrink-0 text-xs font-extrabold text-muted">
                  {money((item.unitPrice + item.modsPrice) * item.qty, currency)}
                </span>
              </p>
              {breakdown.length > 1 || item.qty > 1 ? (
                <div className="mt-1 space-y-0.5 text-xs text-muted">
                  {breakdown.map((row, i) => (
                    <p key={i} className="flex justify-between gap-3">
                      <span className="min-w-0 break-words">{row.label}</span>
                      <span className="shrink-0 tabular-nums">{row.amount}</span>
                    </p>
                  ))}
                  {item.qty > 1 ? (
                    <p className="font-bold text-ink/70">
                      {money(item.unitPrice + item.modsPrice, currency)} × {item.qty}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {details.length ? (
                <p className="mt-0.5 text-xs leading-5 text-muted">
                  {details.join(" · ")}
                </p>
              ) : null}
              {item.modifiers.notes ? (
                <p className="mt-0.5 text-xs italic leading-5 text-muted">
                  <span aria-hidden>📝</span> {item.modifiers.notes}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <p className="text-sm font-extrabold text-ink">
          {money(order.total, currency)}
          {order.tip > 0 ? (
            <span className="ml-2 text-[11px] font-bold text-muted">
              incluye {money(order.tip, currency)} de propina
            </span>
          ) : null}
          {order.discountPct > 0 ? (
            <span className="ml-2 text-[11px] font-bold text-muted">
              · descuento {pctText(order.discountPct)}% (−{money(discountAmount(order), currency)})
            </span>
          ) : null}
        </p>
        <div className="flex items-center gap-2">
          <Badge tone="neutral">{PAYMENT_META[order.payment].short}</Badge>
          {order.pointsEarned ? (
            <span className="text-[11px] font-extrabold text-matcha-deep">
              +{order.pointsEarned} pts
            </span>
          ) : null}
        </div>
      </div>

      {/* Pago dividido: cuánto entró a la terminal y cuánto al cajón. */}
      {order.payment === "mixto" ? (
        <p className="mt-2 rounded-xl bg-matcha-mist px-3 py-1.5 text-xs font-bold tabular-nums text-ink">
          💳 Tarjeta {money(cardPart(order), currency)} · 💵 Efectivo {money(cashPart(order), currency)}
        </p>
      ) : null}

      {delivered ? (
        <div className="mt-3">
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() =>
              void submit(() => moveOrder(order.id, -1), { silent: true })
            }
          >
            ↩ Regresar a por hacer
          </Button>
        </div>
      ) : null}

      {order.status !== "entregado" && order.status !== "cancelado" ? (
        <div className="mt-3 flex items-center gap-2">
          <Button
            variant="matcha"
            size="sm"
            className="flex-1"
            disabled={busy}
            onClick={() =>
              void submit(() => moveOrder(order.id, 1), { silent: true })
            }
          >
            {STATUS_META[order.status].action}
          </Button>
        </div>
      ) : null}

      {isAdmin ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
          {order.status !== "cancelado" ? (
            <ConfirmButton
              label="Cancelar ticket"
              confirmLabel="Sí, cancelar"
              question="Se devuelven insumos y puntos."
              disabled={busy}
              onConfirm={() =>
                void submit(() => cancelOrder(order.id), {
                  title: `Ticket #${order.folio} cancelado`,
                  detail: (data) =>
                    recountNotice(data.recounted) ?? "Se devolvieron los insumos y los puntos.",
                })
              }
            />
          ) : null}
          {/*
           * Borrar es distinto de cancelar: el ticket desaparece de la base.
           * Está aquí para poder limpiar pruebas, porque hasta que la venta no
           * se va no se puede borrar el producto que la generó ni el insumo de
           * su receta. Va detrás de «Más opciones» para que no se toque por
           * error al querer cancelar.
           */}
          {moreOpen ? (
          <ConfirmButton
            label="Borrar ticket"
            confirmLabel="Sí, borrar"
            question="Desaparece del histórico y de los reportes. No se puede deshacer."
            disabled={busy}
            onConfirm={() =>
              void submit(() => deleteOrder(order.id), {
                title: (data) => `Ticket #${data.folio} borrado`,
                detail: (data) =>
                  recountNotice(data.recounted) ??
                  (order.status === "cancelado"
                    ? "Se eliminó del histórico."
                    : "Se devolvieron insumos y puntos, y se eliminó del histórico."),
              })
            }
          />
          ) : (
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="focus-ring ml-auto rounded-full px-3 py-1.5 text-xs font-bold text-muted hover:text-ink"
            >
              Más opciones
            </button>
          )}
        </div>
      ) : null}
    </Card>
  );
}

/* --------------------------------- Módulo ------------------------------------ */

export function OrdersModule() {
  const { state, tz, submit, busy } = useStore();
  const { activeOrders, todayKey } = useDerived();
  const [showCancelled, setShowCancelled] = useState(false);
  const [showAllDelivered, setShowAllDelivered] = useState(false);
  const deliveredToday = state.orders
    .filter(
      (o) => o.status === "entregado" && dayKey(o.createdAt, tz) === todayKey,
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const cancelledToday = state.orders
    .filter(
      (o) => o.status === "cancelado" && dayKey(o.createdAt, tz) === todayKey,
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const columns = ORDER_FLOW.map((status) => {
    if (status === "entregado") {
      return {
        status,
        orders: showAllDelivered
          ? deliveredToday
          : deliveredToday.slice(0, DELIVERED_CAP),
        extra: showAllDelivered
          ? 0
          : Math.max(deliveredToday.length - DELIVERED_CAP, 0),
        count: deliveredToday.length,
      };
    }
    // «Por hacer» recoge también los tickets viejos «en preparación» o «listo».
    const list = state.orders
      .filter((o) =>
        status === "nuevo"
          ? o.status === "nuevo" || o.status === "preparando" || o.status === "listo"
          : o.status === status,
      )
      // La más nueva arriba (TomoMatcha, 04/12): lo recién cobrado se ve sin
      // bajar; las atrasadas se distinguen por su borde rojo.
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { status, orders: list, extra: 0, count: list.length };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Barra · flujo de pedidos"
        title="Comandas"
        desc="Dos pasos: por hacer y entregado. Un toque marca cada pedido como entregado. El tablero se actualiza cada pocos segundos."
      />

      {!activeOrders.length ? (
        <EmptyState
          emoji="🔔"
          title="La barra está al día"
          desc="No hay pedidos activos en este momento. Al cobrar en el punto de venta, la comanda aparece aquí al instante."
          action={
            <Link
              href="/pos"
              className="focus-ring inline-flex items-center gap-2 rounded-full bg-matcha-deep px-5 py-2.5 text-sm font-bold text-paper shadow-pop transition hover:bg-matcha"
            >
              <Icons.pos className="h-4 w-4" />
              Abrir punto de venta
            </Link>
          }
        />
      ) : null}

      <div className="scrollbar-slim flex snap-x gap-4 overflow-x-auto pb-4 md:grid md:grid-cols-2 md:overflow-visible md:pb-0">
        {columns.map((col) => (
          <section
            key={col.status}
            aria-label={`Columna ${STATUS_META[col.status].label}`}
            className="min-w-[280px] snap-start md:min-w-0 md:border-l md:border-line md:pl-4 md:first:border-l-0 md:first:pl-0"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-[0.08em] text-ink">
                <span aria-hidden className={cx("h-2.5 w-2.5 rounded-full", LANE[col.status].dot)} />
                {STATUS_META[col.status].label}
              </h2>
              <span
                className={cx(
                  "flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-[11px] font-extrabold",
                  LANE[col.status].badge,
                )}
              >
                {col.count}
              </span>
            </div>
            <div aria-hidden className={cx("mt-2 h-1 rounded-full", LANE[col.status].dot)} />
            <div className="mt-3 space-y-3">
              {col.orders.map((order) => (
                <OrderCard key={order.id} order={order} />
              ))}
              {!col.orders.length ? (
                <p className="rounded-xl2 border border-dashed border-line px-4 py-8 text-center text-xs leading-5 text-muted">
                  {EMPTY_COPY[col.status]}
                </p>
              ) : null}
              {col.status === "entregado" &&
              deliveredToday.length > DELIVERED_CAP ? (
                <button
                  type="button"
                  onClick={() => setShowAllDelivered((v) => !v)}
                  aria-expanded={showAllDelivered}
                  className="focus-ring w-full rounded-full border border-line bg-white px-4 py-2 text-xs font-extrabold text-muted transition hover:border-matcha hover:text-matcha-deep"
                >
                  {showAllDelivered
                    ? "Ver sólo las últimas"
                    : `Ver todas (+${col.extra} entregadas hoy)`}
                </button>
              ) : null}
            </div>
          </section>
        ))}
      </div>

      {cancelledToday.length ? (
        <div>
          <button
            type="button"
            onClick={() => setShowCancelled((v) => !v)}
            aria-expanded={showCancelled}
            className="focus-ring inline-flex items-center gap-2 rounded-full text-xs font-extrabold text-muted hover:text-ink"
          >
            {cancelledToday.length} ticket
            {cancelledToday.length === 1 ? "" : "s"} cancelado
            {cancelledToday.length === 1 ? "" : "s"} hoy
            <span aria-hidden>{showCancelled ? "▴" : "▾"}</span>
          </button>
          {showCancelled ? (
            <ul className="mt-3 space-y-2">
              {cancelledToday.map((order) => (
                <li
                  key={order.id}
                  className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <span className="font-bold text-ink">
                    #{order.folio}
                    <span className="ml-2 text-xs font-normal text-muted">
                      {time(order.createdAt, tz)}
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="text-xs text-muted line-through">
                      {money(order.total, state.settings.currency)}
                    </span>
                    {state.role === "admin" ? (
                      <ConfirmButton
                        label="Borrar"
                        confirmLabel="Sí, borrar"
                        question="Desaparece del histórico. No se puede deshacer."
                        disabled={busy}
                        onConfirm={() =>
                          void submit(() => deleteOrder(order.id), {
                            title: (data) => `Ticket #${data.folio} borrado`,
                            detail: "Se eliminó del histórico.",
                          })
                        }
                      />
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** «35 min», «3 h» o «2 días»: en minutos, un pedido olvidado no se entiende. */
function waitText(min: number): string {
  if (min < 60) return `${min} min`;
  if (min < 60 * 24) return `${Math.floor(min / 60)} h`;
  const days = Math.floor(min / (60 * 24));
  return days === 1 ? "1 día" : `${days} días`;
}

/** «10» o «12.5», sin ceros de más. */
function pctText(pct: number): string {
  return String(Math.round(pct * 100) / 100);
}
