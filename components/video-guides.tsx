"use client";

/* =============================================================================
 * Videos guía
 * -----------------------------------------------------------------------------
 * El manual se lee; esto se ve. Un video por tarea, de menos de 45 segundos,
 * para quien está en la barra y no va a leer una sección completa.
 *
 * Los archivos viven en `public/videos` y no en el almacenamiento de fotos: son
 * parte del sistema, cambian junto con las pantallas que enseñan y así se ven
 * igual en pruebas y en producción. Son públicos para quien tenga el enlace;
 * por eso solo llevan datos inventados.
 *
 * Los de tareas de administración no se le ofrecen al empleado: le enseñarían
 * botones que su cuenta no tiene. Es orden, no seguridad.
 *
 * El orden es el del trabajo, no el del sistema: primero el turno, de abrir a
 * cerrar; luego el inventario, de saber qué falta a contarlo; al final lo que
 * hace administración de vez en cuando. Una pestaña a la vez, porque dieciséis
 * videos juntos obligan a buscar. Van numerados y se pueden ver de corrido,
 * que es como los usa alguien en su primer día.
 *
 * Si cambia una pantalla que sale en un video, hay que rehacer ese video.
 * ===========================================================================*/

import { useState } from "react";
import { Button, Card, Modal, cx } from "@/components/ui";

interface GuideVideo {
  /** Nombre del archivo en `public/videos`, sin extensión. */
  file: string;
  title: string;
  /** Cuándo sirve, en una línea. */
  hint: string;
  seconds: number;
  adminOnly: boolean;
}

interface GuideGroup {
  id: string;
  name: string;
  /** Al empleado le toca una parte del grupo y el nombre completo no aplica. */
  employeeName: string;
  videos: GuideVideo[];
}

const GROUPS: GuideGroup[] = [
  {
    id: "turno",
    name: "Turno en caja",
    employeeName: "Turno en caja",
    videos: [
      {
        file: "02-iniciar-el-dia",
        title: "Iniciar el día",
        hint: "Al abrir, con el fondo contado",
        seconds: 17,
        adminOnly: false,
      },
      {
        file: "03-cobrar-una-venta",
        title: "Cobrar una venta",
        hint: "De la orden al cambio",
        seconds: 27,
        adminOnly: false,
      },
      {
        file: "08-aqui-plastico-o-llevar",
        title: "Aquí, aquí en plástico o para llevar",
        hint: "Define qué empaque se descuenta",
        seconds: 23,
        adminOnly: false,
      },
      {
        file: "04-dividir-pago-y-cuenta",
        title: "Dividir pago y dividir cuenta",
        hint: "Parte tarjeta y efectivo, o entre varios",
        seconds: 26,
        adminOnly: false,
      },
      {
        file: "05-registrar-un-gasto",
        title: "Registrar un gasto",
        hint: "Cuando sale efectivo de la caja",
        seconds: 18,
        adminOnly: false,
      },
      {
        file: "06-cambiar-turno-y-cerrar",
        title: "Cambiar turno y cerrar el día",
        hint: "Relevo y corte de caja",
        seconds: 25,
        adminOnly: false,
      },
    ],
  },
  {
    id: "inventario",
    name: "Inventario",
    employeeName: "Inventario",
    videos: [
      {
        file: "14-lista-de-compras",
        title: "Lista de compras",
        hint: "Qué falta y dónde se compra",
        seconds: 20,
        adminOnly: false,
      },
      {
        file: "11-registrar-una-compra",
        title: "Registrar una compra",
        hint: "Cuando llega mercancía",
        seconds: 19,
        adminOnly: false,
      },
      {
        file: "13-registrar-merma",
        title: "Registrar merma",
        hint: "Cuando algo se cae o se echa a perder",
        seconds: 20,
        adminOnly: false,
      },
      {
        file: "12-conteo-fisico",
        title: "Conteo físico",
        hint: "Para que cuadre con lo que hay",
        seconds: 24,
        adminOnly: false,
      },
    ],
  },
  {
    id: "admin",
    name: "Menú y administración",
    employeeName: "Menú",
    videos: [
      {
        file: "10-dar-de-alta-un-insumo",
        title: "Dar de alta un insumo",
        hint: "Antes de usarlo en una receta",
        seconds: 28,
        adminOnly: true,
      },
      {
        file: "01-agregar-un-producto-nuevo",
        title: "Agregar un producto nuevo",
        hint: "Con su precio y su receta",
        seconds: 42,
        adminOnly: true,
      },
      {
        file: "07-cambiar-una-receta",
        title: "Cambiar una receta",
        hint: "Lo que descuenta cada venta",
        seconds: 21,
        adminOnly: true,
      },
      {
        file: "09-precio-y-sacar-del-menu",
        title: "Cambiar un precio o sacar algo del menú",
        hint: "El precio solo lo cambia un administrador",
        seconds: 19,
        adminOnly: false,
      },
      {
        file: "15-registrar-un-lote",
        title: "Registrar un lote",
        hint: "Jarabes, mermeladas y repostería",
        seconds: 24,
        adminOnly: true,
      },
      {
        file: "16-corregir-o-cancelar-un-ticket",
        title: "Corregir o cancelar un ticket",
        hint: "Cuando se cobró algo mal",
        seconds: 29,
        adminOnly: true,
      },
    ],
  },
];

export function VideoGuides({ isAdmin }: { isAdmin: boolean }) {
  const [groupId, setGroupId] = useState(GROUPS[0].id);
  const [playing, setPlaying] = useState<GuideVideo | null>(null);

  const groups = GROUPS.map((g) => ({
    id: g.id,
    name: isAdmin ? g.name : g.employeeName,
    videos: g.videos.filter((v) => isAdmin || !v.adminOnly),
  })).filter((g) => g.videos.length);

  const group = groups.find((g) => g.id === groupId) ?? groups[0];
  const next = playing
    ? group.videos[group.videos.indexOf(playing) + 1]
    : undefined;

  return (
    <Card>
      <p className="eyebrow">Videos guía</p>
      <h2 className="display mt-0.5 text-xl text-ink">Aprende viendo</h2>
      <p className="mt-1 max-w-xl text-xs leading-5 text-muted">
        Un video por tarea, de menos de un minuto y con subtítulos. Van en el
        orden en que se usan: si es tu primer día, empieza por el 1.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {groups.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setGroupId(g.id)}
            aria-pressed={g.id === group.id}
            className={cx(
              "focus-ring min-h-11 rounded-full px-4 text-sm font-extrabold transition",
              g.id === group.id
                ? "bg-ink text-paper"
                : "border border-line bg-white text-ink hover:border-matcha",
            )}
          >
            {g.name}
            <span className="ml-2 font-semibold opacity-70">
              {g.videos.length}
            </span>
          </button>
        ))}
      </div>

      <ol className="mt-4 grid gap-2 md:grid-cols-2">
        {group.videos.map((v, i) => (
          <li key={v.file}>
            <button
              type="button"
              onClick={() => setPlaying(v)}
              className="focus-ring group flex h-full w-full items-center gap-3 rounded-2xl border border-line bg-white p-3 text-left transition hover:border-matcha"
            >
              <span className="display flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-matcha-mist text-lg text-matcha-deep">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-extrabold leading-5 text-ink">
                  {v.title}
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-muted">
                  {v.hint}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-xs font-semibold text-muted">
                {v.seconds} s
                <span
                  aria-hidden
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-ink pl-0.5 text-[11px] text-paper transition group-hover:bg-matcha-deep"
                >
                  ▶
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      <Modal
        open={!!playing}
        onClose={() => setPlaying(null)}
        title={playing?.title ?? ""}
      >
        {playing ? (
          <>
            {/* Los subtítulos van dentro de la imagen; no hay pista aparte. */}
            <video
              key={playing.file}
              src={`/videos/${playing.file}.mp4`}
              controls
              autoPlay
              playsInline
              className="mx-auto aspect-[9/16] max-h-[62dvh] rounded-2xl bg-cream object-contain"
            />
            {next ? (
              <Button
                variant="ghost"
                className="mt-4 w-full"
                onClick={() => setPlaying(next)}
              >
                Siguiente: {next.title}
              </Button>
            ) : null}
          </>
        ) : null}
      </Modal>
    </Card>
  );
}
