"use client";

import { useState } from "react";
import {
  addOrderLines,
  deleteOrder,
  deleteOrderItem,
  setOrderItemQty,
} from "@/lib/actions";
import { recountNotice } from "@/lib/recount";
import { useStore } from "@/lib/store";
import { dayKey, dayKeyLabel, money, time } from "@/lib/format";
import { PAYMENT_META, STATUS_META, cardPart, cashPart, discountAmount, type Order } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  ConfirmButton,
  EmptyState,
  PageHeader,
  Stat,
  cx,
} from "@/components/ui";

/* ============================================================================
 * Administración de pedidos.
 *
 * Sirve para deshacer capturas: quitar un producto suelto de un ticket, o
 * borrar el ticket entero. Es distinto de anular, que conserva la venta porque
 * ocurrió de verdad; aquí el dato desaparece de la base.
 *
 * Existe porque durante las pruebas se captura mucho, y hay un encadenamiento
 * que obliga a empezar por aquí: mientras la venta exista no se puede borrar el
 * producto que se vendió, y mientras el producto exista no se puede borrar el
 * insumo de su receta.
 *
 * Sólo administradores, por lo mismo. Desde `…0013_bitacora_borrados.sql` cada
 * ticket borrado deja una copia (quién, cuándo y qué tenía) que se lista al
 * final de esta pantalla: un borrado por error ya no desaparece sin explicación.
 *
 * Desde `…0016` un ticket del día también se corrige hacia arriba: agregar un
 * producto olvidado o cambiar cuántos se llevaron. El precio lo pone la base y
 * el inventario se ajusta igual que en una venta. Con el corte hecho, nada.
 * ========================================================================== */

/** Formulario corto para sumar un producto a un ticket ya cobrado. */
function AddLine({ orderId, folio }: { orderId: string; folio: number }) {
  const { state, currency, submit, busy } = useStore();
  const products = state.products
    .filter((p) => p.active)
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState(1);
  const [milkId, setMilkId] = useState("");
  const product = products.find((p) => p.id === productId);
  const milks = state.milks.filter((m) => m.available);

  const add = async () => {
    if (!product) return;
    const ok = await submit(
      () =>
        addOrderLines(orderId, [
          {
            key: product.id,
            productId: product.id,
            qty,
            modifiers: {
              milkId: product.mods.milk && milkId ? milkId : undefined,
              extraIds: [],
            },
          },
        ]),
      {
        title: "Producto agregado",
        detail: `${qty}× ${product.name} · ticket #${folio}`,
      },
    );
    if (ok !== null) {
      setProductId("");
      setQty(1);
      setMilkId("");
    }
  };

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl2 border border-dashed border-line px-3.5 py-3">
      <span className="text-xs font-extrabold text-ink">Agregar</span>
      <select
        aria-label="Producto a agregar"
        value={productId}
        onChange={(e) => {
          setProductId(e.target.value);
          setMilkId("");
        }}
        className="focus-ring min-w-0 flex-1 rounded-full border border-line bg-white px-3 py-2 text-xs font-bold text-ink"
      >
        <option value="">Elige un producto…</option>
        {products.map((p) => (
          <option key={p.id} value={p.id}>
            {p.emoji} {p.name} · {money(p.price, currency)}
          </option>
        ))}
      </select>
      {product?.mods.milk && milks.length ? (
        <select
          aria-label="Leche"
          value={milkId}
          onChange={(e) => setMilkId(e.target.value)}
          className="focus-ring rounded-full border border-line bg-white px-3 py-2 text-xs font-bold text-ink"
        >
          <option value="">Leche de la casa</option>
          {milks.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
              {m.surcharge ? ` +${money(m.surcharge, currency)}` : ""}
            </option>
          ))}
        </select>
      ) : null}
      <QtyStepper value={qty} onChange={setQty} disabled={busy} />
      <Button size="sm" variant="matcha" disabled={!product || busy} onClick={() => void add()}>
        Agregar
      </Button>
    </div>
  );
}

function QtyStepper({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  const btn =
    "focus-ring grid h-8 w-8 place-items-center rounded-full border border-line bg-white text-sm font-extrabold text-ink transition hover:border-matcha disabled:opacity-40";
  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        aria-label="Uno menos"
        className={btn}
        disabled={disabled || value <= 1}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <span className="w-6 text-center text-sm font-extrabold tabular-nums text-ink">
        {value}
      </span>
      <button
        type="button"
        aria-label="Uno más"
        className={btn}
        disabled={disabled || value >= 99}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </span>
  );
}

function OrderRow({ order }: { order: Order }) {
  const { state, currency, tz, submit, busy } = useStore();
  const [open, setOpen] = useState(false);

  const cancelled = order.status === "cancelado";
  const single = order.items.length <= 1;
  const closed = state.cashCloses.some(
    (c) => c.dateKey === dayKey(order.createdAt, tz),
  );
  // El empleado consulta los tickets pero no los corrige ni los borra: esas
  // acciones también las rechaza el servidor.
  const readOnly = state.role !== "admin";
  const editable = !cancelled && !closed && !readOnly;

  const changeQty = (itemId: string, name: string, qty: number) =>
    void submit(() => setOrderItemQty(itemId, qty), {
      title: "Cantidad actualizada",
      detail: `${qty}× ${name} · ticket #${order.folio}`,
    });

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="focus-ring min-w-0 flex-1 rounded-lg text-left"
        >
          <p className="text-sm font-extrabold text-ink">
            #{order.folio}
            <span className="ml-2 text-xs font-normal text-muted">
              {time(order.createdAt, tz)} · {dayKey(order.createdAt, tz)}
            </span>
            <span aria-hidden className="ml-2 text-muted">
              {open ? "▴" : "▾"}
            </span>
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {order.items.length} producto{order.items.length === 1 ? "" : "s"} ·{" "}
            {order.payment === "mixto"
              ? `Mixto (💳 ${money(cardPart(order), currency)} · 💵 ${money(cashPart(order), currency)})`
              : PAYMENT_META[order.payment].short}
            {order.discountPct > 0
              ? ` · descuento ${Math.round(order.discountPct * 100) / 100}% (−${money(discountAmount(order), currency)})`
              : ""}
            {order.createdByName ? ` · ${order.createdByName}` : ""}
          </p>
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={cx(
              "text-sm font-extrabold",
              cancelled ? "text-muted line-through" : "text-ink",
            )}
          >
            {money(order.total, currency)}
          </span>
          <Badge tone={cancelled ? "amber" : "neutral"}>
            {STATUS_META[order.status].label}
          </Badge>
          {readOnly ? null : (
          <ConfirmButton
            label="Borrar ticket"
            confirmLabel="Sí, borrar"
            question="Desaparece del histórico. No se puede deshacer."
            disabled={busy}
            onConfirm={() =>
              void submit(() => deleteOrder(order.id), {
                title: (data) => `Ticket #${data.folio} borrado`,
                detail: (data) =>
                  recountNotice(data.recounted) ??
                  (cancelled ? "Se eliminó del histórico." : "Se devolvieron insumos y puntos."),
              })
            }
          />
          )}
        </div>
      </div>

      {open ? (
        <ul className="mt-3 space-y-2 border-t border-line pt-3">
          {order.items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl2 bg-cream px-3.5 py-2.5"
            >
              <span className="min-w-0 flex-1 text-sm text-ink">
                <span aria-hidden className="mr-1.5">
                  {item.emoji}
                </span>
                <span className="font-bold">
                  {editable ? "" : `${item.qty}× `}
                  {item.name}
                </span>
                {item.modifiers.milkName ? (
                  <span className="ml-2 text-xs text-muted">
                    {item.modifiers.milkName}
                  </span>
                ) : null}
              </span>
              {editable ? (
                <QtyStepper
                  value={item.qty}
                  disabled={busy}
                  onChange={(n) => changeQty(item.id, item.name, n)}
                />
              ) : null}
              <span className="text-xs font-extrabold text-muted">
                {money((item.unitPrice + item.modsPrice) * item.qty, currency)}
              </span>
              {/*
               * El último renglón no se puede quitar: un ticket vacío no
               * significa nada, y para ese caso está borrar el ticket entero.
               */}
              {readOnly ? null : single ? (
                <span className="text-[11px] font-bold text-muted">
                  Único producto
                </span>
              ) : (
                <ConfirmButton
                  label="Quitar"
                  confirmLabel="Sí, quitar"
                  question="Se devuelven sus insumos y se recalcula el ticket."
                  disabled={busy}
                  onConfirm={() =>
                    void submit(() => deleteOrderItem(item.id), {
                      title: "Producto quitado del ticket",
                      detail: `${item.name} · ticket #${order.folio}`,
                    })
                  }
                />
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {open && editable ? <AddLine orderId={order.id} folio={order.folio} /> : null}

      {open && order.tip > 0 ? (
        <p className="mt-2 text-xs text-muted">
          Incluye {money(order.tip, currency)} de propina, que se conserva al
          quitar productos.
        </p>
      ) : null}

      {open && closed ? (
        <p className="mt-2 text-xs font-bold text-danger">
          El corte de este día ya se cerró: el ticket ya no se puede modificar.
        </p>
      ) : null}
    </Card>
  );
}

export function OrderAdminModule() {
  const { state, currency, tz } = useStore();
  // Día a mostrar: "todos" o una clave de día operativo (YYYY-MM-DD).
  const [day, setDay] = useState<string>("todos");
  const [showDeleted, setShowDeleted] = useState(false);

  const isAdmin = state.role === "admin";

  const onlyToday = day === state.todayKey;
  // Días con ventas dentro de lo cargado, del más reciente al más viejo.
  const days = [...new Set(state.orders.map((o) => dayKey(o.createdAt, tz)))].sort(
    (a, b) => b.localeCompare(a),
  );

  const orders = [...state.orders]
    .filter((o) => day === "todos" || dayKey(o.createdAt, tz) === day)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const sales = orders.filter((o) => o.status !== "cancelado");
  const importe = sales.reduce((sum, o) => sum + o.total, 0);
  const productos = orders.reduce(
    (n, o) => n + o.items.reduce((k, it) => k + it.qty, 0),
    0,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isAdmin ? "Solo administración" : "Consulta"}
        title={isAdmin ? "Administración de pedidos" : "Tickets"}
        desc={
          isAdmin
            ? "Corrige un ticket del día: agrega un producto, cambia cantidades o quita uno suelto. También puedes borrar el ticket completo. A diferencia de anular, el ticket sale de ventas y reportes; queda una copia en «Tickets borrados» al final de la pantalla."
            : "Consulta los tickets de los últimos días: qué se pidió, cuánto y cómo se pagó. Para corregir o borrar uno, pídeselo a quien tiene la cuenta de administrador."
        }
        actions={
          <select
            aria-label="Día a mostrar"
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className="focus-ring rounded-full border border-line bg-white px-4 py-2 text-xs font-extrabold text-ink"
          >
            <option value="todos">Últimos días (todo lo cargado)</option>
            {days.map((k) => (
              <option key={k} value={k}>
                {k === state.todayKey ? "Hoy" : dayKeyLabel(k)}
              </option>
            ))}
          </select>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat
          label="Tickets"
          value={orders.length}
          hint={
            day === "todos"
              ? "de los últimos días"
              : onlyToday
                ? "de hoy"
                : dayKeyLabel(day)
          }
        />
        <Stat label="Productos" value={productos} hint="Renglones cobrados" />
        <Stat
          label="Importe"
          value={money(importe, currency)}
          hint="Sin contar cancelados"
        />
      </div>

      {isAdmin ? (
      <div className="rounded-xl2 border border-line bg-cream px-4 py-3.5">
        <p className="text-xs leading-5 text-muted">
          <strong className="text-ink">Antes de borrar un producto o un insumo</strong>{" "}
          hay que borrar aquí las ventas que lo usaron: mientras la venta exista,
          el producto no se puede eliminar, y mientras el producto exista, su
          insumo tampoco. Los tickets de un día con el corte ya cerrado no se
          pueden tocar.
        </p>
      </div>
      ) : null}

      {orders.length ? (
        <div className="space-y-3">
          {orders.map((order) => (
            <OrderRow key={order.id} order={order} />
          ))}
        </div>
      ) : (
        <EmptyState
          emoji="🧾"
          title={
            day === "todos" ? "Todavía no hay pedidos" : "Ese día no hay pedidos"
          }
          desc="En cuanto se cobre en el punto de venta, los tickets aparecerán aquí para poder corregirlos."
        />
      )}

      <p className="text-xs leading-5 text-muted">
        Aquí se ven los tickets de los últimos días. Para fechas anteriores usa
        el historial en Reportes.
      </p>

      {/* ------------------------- Bitácora de borrados ------------------------- */}
      {state.deletions.length ? (
        <div>
          <button
            type="button"
            onClick={() => setShowDeleted((v) => !v)}
            aria-expanded={showDeleted}
            className="focus-ring inline-flex items-center gap-2 rounded-full text-xs font-extrabold text-muted hover:text-ink"
          >
            Tickets borrados ({state.deletions.length})
            <span aria-hidden>{showDeleted ? "▴" : "▾"}</span>
          </button>
          {showDeleted ? (
            <ul className="mt-3 space-y-2">
              {state.deletions.map((d) => (
                <li
                  key={d.id}
                  className="rounded-xl2 border border-line bg-white px-4 py-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-extrabold text-ink">
                      #{d.folio}
                      <span className="ml-2 text-xs font-normal text-muted">
                        vendido {dayKeyLabel(dayKey(d.orderCreatedAt, tz))} ·{" "}
                        {time(d.orderCreatedAt, tz)}
                      </span>
                    </p>
                    <p className="text-sm font-extrabold text-ink">
                      {money(d.total, currency)}
                      <span className="ml-2 text-[11px] font-bold text-muted">
                        {PAYMENT_META[d.payment].short}
                      </span>
                    </p>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {d.items
                      .map((it) => `${it.qty}× ${it.name} ${money(it.amount, currency)}`)
                      .join(" · ") || "Sin renglones"}
                  </p>
                  <p className="mt-1 text-[11px] font-bold text-danger">
                    Borrado por {d.deletedBy} · {dayKeyLabel(dayKey(d.deletedAt, tz))}{" "}
                    {time(d.deletedAt, tz)}
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
