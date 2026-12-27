"use client";

import Image from "next/image";
import { useState } from "react";
import { InstructionsPanel } from "@/components/instructions";
import { VideoGuides } from "@/components/video-guides";
import {
  removeLogo,
  removeStaff,
  saveSettings,
  seedCatalog,
  setFlag,
  setStaffActive,
  setStaffRole,
  type SettingsInput,
} from "@/lib/actions-admin";
import { CATALOG_SUMMARY } from "@/lib/catalog";
import { useStore } from "@/lib/store";
import { shortDate, time } from "@/lib/format";
import type { FeatureFlags, Role } from "@/lib/types";
import { SHOW_LEALTAD_UI } from "@/lib/feature-visibility";
import {
  Badge,
  Button,
  Card,
  ConfirmButton,
  Field,
  ImageUpload,
  Input,
  MediaImage,
  NumberInput,
  PageHeader,
  QrCode,
  Select,
  Toggle,
} from "@/components/ui";

const MODULES: {
  key: keyof FeatureFlags;
  emoji: string;
  name: string;
  desc: string;
}[] = [
  {
    key: "inventario",
    emoji: "📦",
    name: "Inventario de insumos",
    desc: "Descuento automático por receta, alertas de nivel mínimo y bitácora de movimientos. Al apagarlo, las ventas dejan de descontar stock.",
  },
  {
    key: "resenasGoogle",
    emoji: "⭐",
    name: "Reseñas de Google",
    desc: "Genera en Ajustes el QR para dejar reseña, listo para imprimir en barra.",
  },
  {
    key: "mercadoPago",
    emoji: "💳",
    name: "Pagos con Mercado Pago",
    desc: "Añade Mercado Pago como método de cobro. El registro es manual: la aplicación no procesa el pago, sólo lo contabiliza en el corte.",
  },
  // El módulo de lealtad está oculto temporalmente (ver SHOW_LEALTAD_UI).
  ...(SHOW_LEALTAD_UI
    ? [
        {
          key: "lealtad" as keyof FeatureFlags,
          emoji: "💚",
          name: "Lealtad y clientes",
          desc: "Tarjeta digital con QR, puntos por compra y canjes. También controla el selector de cliente en el punto de venta.",
        },
      ]
    : []),
];

const TIMEZONES = [
  "America/Mexico_City",
  "America/Tijuana",
  "America/Monterrey",
  "America/Cancun",
  "America/Hermosillo",
  "America/Bogota",
  "America/Lima",
  "America/Santiago",
  "America/Argentina/Buenos_Aires",
  "Europe/Madrid",
];

export function SettingsModule() {
  const { state, currency, submit, busy } = useStore();

  const [form, setForm] = useState<SettingsInput>({
    businessName: state.settings.businessName,
    branchName: state.settings.branchName,
    timezone: state.settings.timezone,
    cashFloat: state.settings.cashFloat,
    pointsPerCurrency: state.settings.pointsPerCurrency,
    rewardCost: state.settings.rewardCost,
    googleReviewUrl: state.settings.googleReviewUrl ?? "",
    googleRating: state.settings.googleRating,
    googleReviewsCount: state.settings.googleReviewsCount,
  });

  // El manual vive aquí desde el rediseño de Inicio, y lo ve todo el equipo:
  // el empleado entra a Ajustes sólo para consultarlo; la configuración sigue
  // siendo de administración.
  if (state.role === "empleado") {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Ayuda"
          title="Manual y videos"
          desc="Cómo se usa cada pantalla, paso a paso. La configuración del negocio la cambia un administrador."
        />
        <div id="manual" className="scroll-mt-24">
          <InstructionsPanel />
        </div>
        <div id="videos" className="scroll-mt-24">
          <VideoGuides isAdmin={false} />
        </div>
        <BastionFooter />
      </div>
    );
  }

  const catalogEmpty = state.products.length === 0;
  const pending = state.staff.filter((s) => !s.active);
  const active = state.staff.filter((s) => s.active);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Configuración del negocio"
        title="Ajustes"
        desc="Manual y videos del sistema, datos del negocio, módulos activos, equipo con acceso y estado de las conexiones."
      />

      {/* -------------------------------- Manual -------------------------------- */}
      <div id="manual" className="scroll-mt-24">
        <InstructionsPanel />
      </div>

      {/* ----------------------------- Videos guía ----------------------------- */}
      <div id="videos" className="scroll-mt-24">
        <VideoGuides isAdmin />
      </div>

      {/* -------------------------- Equipo pendiente -------------------------- */}
      {pending.length ? (
        <Card className="border-amber/40 bg-amber/5">
          <p className="text-sm font-extrabold text-ink">
            {pending.length} cuenta{pending.length === 1 ? "" : "s"} esperando
            autorización
          </p>
          <p className="mt-1 text-xs leading-5 text-muted">
            Nadie entra a la operación sólo por registrarse: tienes que activarlo
            aquí abajo, en la sección de Equipo.
          </p>
        </Card>
      ) : null}

      {/* --------------------------- Datos del negocio --------------------------- */}
      <Card>
        <p className="eyebrow">Datos del negocio</p>
        <h2 className="display mt-1 text-xl text-ink">Identidad y operación</h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Sucursal">
            <Input
              value={form.branchName}
              maxLength={120}
              onChange={(e) => setForm({ ...form, branchName: e.target.value })}
            />
          </Field>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field
            label="Zona horaria"
            hint="Define el día operativo: de esto depende el corte de caja"
          >
            <Select
              value={form.timezone}
              onChange={(e) => setForm({ ...form, timezone: e.target.value })}
            >
              {[
                ...new Set([form.timezone, ...TIMEZONES]),
              ].map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={`Fondo de caja (${currency})`} hint="Informativo en el corte">
            <NumberInput
              value={form.cashFloat}
              onValueChange={(v) => setForm({ ...form, cashFloat: v ?? 0 })}
            />
          </Field>
        </div>

        {/* Ajustes de puntos: ocultos junto con el módulo de lealtad. */}
        {SHOW_LEALTAD_UI ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field
              label="Puntos por peso"
              hint="1 = un punto por cada peso de compra"
            >
              <NumberInput
                value={form.pointsPerCurrency}
                onValueChange={(v) =>
                  setForm({ ...form, pointsPerCurrency: v ?? 0 })
                }
              />
            </Field>
            <Field label="Puntos para canjear una bebida">
              <NumberInput
                integer
                value={form.rewardCost}
                onValueChange={(v) => setForm({ ...form, rewardCost: v ?? 0 })}
              />
            </Field>
          </div>
        ) : null}

        <div className="mt-5 border-t border-line pt-4">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted">
            Reseñas de Google
          </p>
          <div className="mt-2 grid gap-4">
            <Field
              label="Enlace para dejar reseña"
              hint="Perfil de empresa de Google → Pedir reseñas → copiar enlace (o search.google.com/local/writereview?placeid=…). Al guardar, aquí abajo aparece el QR para imprimir."
            >
              <Input
                type="url"
                value={form.googleReviewUrl ?? ""}
                maxLength={500}
                placeholder="https://g.page/r/…/review"
                onChange={(e) =>
                  setForm({ ...form, googleReviewUrl: e.target.value })
                }
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Calificación actual" hint="De 0 a 5 (opcional)">
                <NumberInput
                  value={form.googleRating}
                  onValueChange={(v) => setForm({ ...form, googleRating: v })}
                />
              </Field>
              <Field label="Número de reseñas" hint="Opcional">
                <NumberInput
                  integer
                  value={form.googleReviewsCount}
                  onValueChange={(v) =>
                    setForm({ ...form, googleReviewsCount: v })
                  }
                />
              </Field>
            </div>
            {/*
             * El QR vivía en Inicio; al ocultar Inicio (07/12) se mudó aquí,
             * junto al enlace que lo genera. Usa el enlace ya guardado, no el
             * que se está escribiendo, para que lo impreso sea lo vigente.
             */}
            {state.flags.resenasGoogle && state.settings.googleReviewUrl ? (
              <div className="flex items-center gap-4 rounded-xl2 border border-line bg-paper p-4">
                <div className="shrink-0 rounded-xl bg-white p-2">
                  <QrCode
                    value={state.settings.googleReviewUrl}
                    className="h-28 w-28"
                    alt="Código QR para dejar una reseña en Google"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-xs leading-5 text-muted">
                    Imprímelo y ponlo en barra: al escanearlo, el cliente llega directo a dejar su reseña.
                  </p>
                  <a
                    href={state.settings.googleReviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="focus-ring inline-block rounded-full border border-line px-4 py-2 text-xs font-extrabold text-ink hover:border-matcha"
                  >
                    Abrir página de reseñas
                  </a>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-xs leading-5 text-muted">
            Los cambios aplican para todo el equipo en cuanto guardas.
          </p>
          <Button
            variant="matcha"
            disabled={busy}
            onClick={() =>
              void submit(() => saveSettings(form), {
                title: "Ajustes guardados",
              })
            }
          >
            Guardar ajustes
          </Button>
        </div>
      </Card>

      {/* -------------------------------- Logo -------------------------------- */}
      <Card>
        <p className="eyebrow">Logo del negocio</p>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <span className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl2 border border-line bg-white text-3xl">
            <MediaImage
              objectKey={state.settings.logoKey}
              alt="Logo del negocio"
              className="h-full w-full object-contain"
              fallback={<span aria-hidden>🍵</span>}
            />
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <ImageUpload
              target={{ purpose: "logo" }}
              label={state.settings.logoKey ? "Cambiar logo" : "Subir logo"}
            />
            {state.settings.logoKey ? (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  void submit(() => removeLogo(), { title: "Logo quitado" })
                }
              >
                Quitar
              </Button>
            ) : null}
          </div>
        </div>
        <p className="mt-3 text-xs leading-5 text-muted">
          Las imágenes se guardan en un servicio de almacenamiento aparte de la
          base de datos, para que no afecten la velocidad del sistema.
        </p>
      </Card>

      {/* ------------------------- Módulos de la aplicación ------------------------- */}
      <Card>
        <p className="eyebrow">Módulos de la aplicación</p>
        <h2 className="display mt-1 text-xl text-ink">Qué se ve y qué no</h2>
        <div className="mt-2 divide-y divide-line">
          {MODULES.map((mod) => (
            <div key={mod.key} className="flex items-start gap-3 py-4">
              <span className="mt-0.5 text-xl" aria-hidden>
                {mod.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold text-ink">{mod.name}</p>
                <p className="mt-1 text-xs leading-5 text-muted">{mod.desc}</p>
              </div>
              <Toggle
                checked={state.flags[mod.key]}
                disabled={busy}
                onChange={(value) =>
                  void submit(() => setFlag(mod.key, value), {
                    title: "Módulo actualizado",
                    detail: `${mod.name} ${value ? "encendido" : "apagado"}`,
                  })
                }
                label={mod.name}
              />
            </div>
          ))}
        </div>
      </Card>

      {/* ----------------------------- Catálogo inicial ----------------------------- */}
      {catalogEmpty ? (
        <Card className="border-matcha/40 bg-matcha-mist">
          <p className="eyebrow">Arranque</p>
          <h2 className="display mt-1 text-xl text-ink">Catálogo inicial sugerido</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Carga la carta base de TomoMatcha para no teclear todo el primer día:{" "}
            <strong>{CATALOG_SUMMARY.products} productos</strong>,{" "}
            <strong>{CATALOG_SUMMARY.ingredients} insumos</strong> con sus recetas,{" "}
            {CATALOG_SUMMARY.milks} leches y {CATALOG_SUMMARY.extras} extras. Todo
            queda editable, y las existencias arrancan en cero para que captures el
            inventario real contando la barra.
          </p>
          <div className="mt-4">
            <Button
              variant="matcha"
              disabled={busy}
              onClick={() =>
                void submit(() => seedCatalog(), {
                  title: (data) => `${data.products} productos cargados`,
                  detail: "Ya puedes ajustar precios, recetas y existencias.",
                })
              }
            >
              {busy ? "Cargando…" : "Cargar catálogo inicial"}
            </Button>
          </div>
        </Card>
      ) : (
        <Card>
          <p className="eyebrow">Catálogo</p>
          <dl className="mt-2 divide-y divide-line text-sm">
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-muted">Productos</dt>
              <dd className="font-extrabold text-ink">{state.products.length}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-muted">Insumos</dt>
              <dd className="font-extrabold text-ink">
                {state.ingredients.length}
              </dd>
            </div>
            {SHOW_LEALTAD_UI ? (
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-muted">Clientes de lealtad</dt>
                <dd className="font-extrabold text-ink">
                  {state.customers.length}
                </dd>
              </div>
            ) : null}
            {state.settings.catalogSeededAt ? (
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-muted">Catálogo inicial cargado</dt>
                <dd className="font-extrabold text-ink">
                  {shortDate(state.settings.catalogSeededAt)} ·{" "}
                  {time(state.settings.catalogSeededAt)}
                </dd>
              </div>
            ) : null}
          </dl>
        </Card>
      )}

      {/* ---------------------------------- Equipo ---------------------------------- */}
      <Card>
        <p className="eyebrow">Equipo</p>
        <h2 className="display mt-1 text-xl text-ink">Quién puede entrar</h2>
        <p className="mt-1 max-w-2xl text-xs leading-5 text-muted">
          Las cuentas se crean al iniciar sesión por primera vez, pero no tienen
          acceso hasta que se activan aquí. Los administradores ven todo; los
          empleados entran a Punto de venta, Comandas, Corte de caja, Inventario y
          Productos, sin reportes ni ajustes.
        </p>

        <div className="mt-4 space-y-2.5">
          {[...pending, ...active].map((member) => {
            const isMe = member.id === state.me.id;
            return (
              <div
                key={member.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl2 border border-line bg-paper px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-extrabold text-ink">
                    <span className="truncate">{member.fullName}</span>
                    {isMe ? <Badge tone="matcha">Tú</Badge> : null}
                    {!member.active ? <Badge tone="amber">Pendiente</Badge> : null}
                  </p>
                  {member.email ? (
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {member.email}
                    </p>
                  ) : null}
                </div>

                <Select
                  aria-label={`Rol de ${member.fullName}`}
                  value={member.role}
                  disabled={busy || isMe}
                  onChange={(e) =>
                    void submit(
                      () => setStaffRole(member.id, e.target.value as Role),
                      {
                        title: "Rol actualizado",
                        detail: `${member.fullName}: ${e.target.value}`,
                      },
                    )
                  }
                  className="w-auto"
                >
                  <option value="admin">Administrador</option>
                  <option value="empleado">Empleado</option>
                </Select>

                <div className="flex items-center gap-2">
                  {member.active ? (
                    <ConfirmButton
                      label="Desactivar"
                      confirmLabel="Sí"
                      variant="ghost"
                      disabled={busy || isMe}
                      onConfirm={() =>
                        void submit(() => setStaffActive(member.id, false), {
                          title: "Cuenta desactivada",
                          detail: member.fullName,
                        })
                      }
                    />
                  ) : (
                    <Button
                      variant="matcha"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void submit(() => setStaffActive(member.id, true), {
                          title: "Cuenta activada",
                          detail: `${member.fullName} ya puede entrar.`,
                        })
                      }
                    >
                      Activar
                    </Button>
                  )}
                  <ConfirmButton
                    label="Quitar"
                    confirmLabel="Sí, quitar"
                    disabled={busy || isMe}
                    onConfirm={() =>
                      void submit(() => removeStaff(member.id), {
                        title: "Usuario quitado",
                        detail: member.fullName,
                      })
                    }
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* -------------------------------- Conexiones -------------------------------- */}
      <Card>
        <p className="eyebrow">Conexiones</p>
        <h2 className="display mt-1 text-xl text-ink">Servicios del sistema</h2>
        <ul className="mt-3 divide-y divide-line text-sm">
          <li className="flex items-center justify-between gap-3 py-3">
            <span className="min-w-0">
              <span className="block font-bold text-ink">Base de datos</span>
              <span className="text-xs text-muted">
                Productos, ventas, inventario, clientes y cortes
              </span>
            </span>
            <Badge tone="matcha">Conectado</Badge>
          </li>
          <li className="flex items-center justify-between gap-3 py-3">
            <span className="min-w-0">
              <span className="block font-bold text-ink">
                Inicio de sesión
              </span>
              <span className="text-xs text-muted">
                Inicio de sesión y cuentas del equipo
              </span>
            </span>
            <Badge tone="matcha">Conectado</Badge>
          </li>
          <li className="flex items-center justify-between gap-3 py-3">
            <span className="min-w-0">
              <span className="block font-bold text-ink">
                Imágenes
              </span>
              <span className="text-xs text-muted">
                {state.media.configured ? "Fotos de productos y logotipo" : "No disponible en este ambiente"}
              </span>
            </span>
            <Badge tone={state.media.configured ? "matcha" : "amber"}>
              {state.media.configured ? "Conectado" : "Desactivado"}
            </Badge>
          </li>
        </ul>
        {!state.media.configured ? (
          <p className="mt-3 rounded-xl2 border border-amber/30 bg-amber/5 p-4 text-xs leading-5 text-ink">
            La carga de fotos de productos y del logotipo está desactivada en este
            ambiente. El resto del sistema funciona con normalidad.
          </p>
        ) : null}
      </Card>

      <BastionFooter />
    </div>
  );
}

/* ------------------------------ Firma de BASTIÓN ------------------------------ */

/**
 * Firma del desarrollador al pie de Ajustes, con la marca de agua gigante del
 * sitio de BASTIÓN pero sobre el fondo de la app, para que se integre. Va sólo aquí, y no en el menú
 * ni en el punto de venta, para que no le quite espacio a la operación.
 */
function BastionFooter() {
  return (
    <footer className="mt-16 text-muted sm:mt-20">
      <p
        aria-hidden
        className="select-none whitespace-nowrap text-center font-sans text-[16vw] font-black leading-none tracking-tight text-ink/[0.05] sm:text-[9rem] lg:text-[12rem]"
      >
        BASTIÓN
      </p>
      <div className="mt-6 flex items-center justify-between gap-4 border-t border-line pt-4 text-xs">
        <p>© {new Date().getFullYear()} BASTIÓN. Todos los derechos reservados.</p>
        <Image
          src="/bastion-logo.png"
          alt="BASTIÓN"
          width={28}
          height={28}
          className="h-7 w-7 shrink-0"
        />
      </div>
    </footer>
  );
}
