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
 * Si cambia una pantalla que sale en un video, hay que rehacer ese video.
 * ===========================================================================*/

import { useState } from "react";
import { Badge, Card, Modal } from "@/components/ui";

interface GuideVideo {
  /** Nombre del archivo en `public/videos`, sin extensión. */
  file: string;
  title: string;
  seconds: number;
  adminOnly: boolean;
}

const GROUPS: { name: string; videos: GuideVideo[] }[] = [
  {
    name: "Caja",
    videos: [
      { file: "02-iniciar-el-dia", title: "Iniciar el día", seconds: 17, adminOnly: false },
      { file: "03-cobrar-una-venta", title: "Cobrar una venta", seconds: 27, adminOnly: false },
      { file: "04-dividir-pago-y-cuenta", title: "Dividir pago y dividir cuenta", seconds: 26, adminOnly: false },
      { file: "05-registrar-un-gasto", title: "Registrar un gasto", seconds: 18, adminOnly: false },
      { file: "06-cambiar-turno-y-cerrar", title: "Cambiar turno y cerrar el día", seconds: 25, adminOnly: false },
      { file: "08-aqui-plastico-o-llevar", title: "Aquí, aquí en plástico o para llevar", seconds: 23, adminOnly: false },
    ],
  },
  {
    name: "Inventario",
    videos: [
      { file: "11-registrar-una-compra", title: "Registrar una compra", seconds: 19, adminOnly: false },
      { file: "12-conteo-fisico", title: "Conteo físico", seconds: 24, adminOnly: false },
      { file: "13-registrar-merma", title: "Registrar merma", seconds: 20, adminOnly: false },
      { file: "14-lista-de-compras", title: "Lista de compras", seconds: 20, adminOnly: false },
      { file: "10-dar-de-alta-un-insumo", title: "Dar de alta un insumo", seconds: 28, adminOnly: true },
      { file: "15-registrar-un-lote", title: "Registrar un lote", seconds: 24, adminOnly: true },
    ],
  },
  {
    name: "Productos y tickets",
    videos: [
      { file: "09-precio-y-sacar-del-menu", title: "Cambiar un precio o sacar algo del menú", seconds: 19, adminOnly: false },
      { file: "01-agregar-un-producto-nuevo", title: "Agregar un producto nuevo", seconds: 42, adminOnly: true },
      { file: "07-cambiar-una-receta", title: "Cambiar una receta", seconds: 21, adminOnly: true },
      { file: "16-corregir-o-cancelar-un-ticket", title: "Corregir o cancelar un ticket", seconds: 29, adminOnly: true },
    ],
  },
];

export function VideoGuides({ isAdmin }: { isAdmin: boolean }) {
  const [playing, setPlaying] = useState<GuideVideo | null>(null);

  return (
    <Card>
      <p className="eyebrow">Videos guía</p>
      <h2 className="display mt-0.5 text-xl text-ink">Aprende viendo</h2>
      <p className="mt-1 max-w-xl text-xs leading-5 text-muted">
        Un video por tarea, de menos de un minuto. Toca el que necesites; traen
        subtítulos por si no puedes ponerles sonido.
      </p>

      <div className="mt-5 space-y-6">
        {GROUPS.map((group) => {
          const videos = group.videos.filter((v) => isAdmin || !v.adminOnly);
          if (!videos.length) return null;
          return (
            <section key={group.name}>
              <h3 className="text-sm font-extrabold text-ink">{group.name}</h3>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {videos.map((v) => (
                  <li key={v.file}>
                    <button
                      type="button"
                      onClick={() => setPlaying(v)}
                      className="focus-ring flex h-full w-full items-center gap-3 rounded-2xl border border-line bg-white p-2 text-left transition hover:border-matcha"
                    >
                      <span className="relative h-16 w-[4.25rem] shrink-0 overflow-hidden rounded-xl bg-cream">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/videos/${v.file}.jpg`}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                        <span
                          aria-hidden
                          className="absolute inset-0 m-auto flex h-7 w-7 items-center justify-center rounded-full bg-ink/80 pl-0.5 text-[11px] text-paper"
                        >
                          ▶
                        </span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-extrabold leading-5 text-ink">
                          {v.title}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                          {v.seconds} s
                          {v.adminOnly ? <Badge>Solo administrador</Badge> : null}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <Modal
        open={!!playing}
        onClose={() => setPlaying(null)}
        title={playing?.title ?? ""}
      >
        {playing ? (
          // Los subtítulos van dentro de la imagen; no hay pista aparte.
          <video
            key={playing.file}
            src={`/videos/${playing.file}.mp4`}
            poster={`/videos/${playing.file}.jpg`}
            controls
            autoPlay
            playsInline
            className="mx-auto aspect-[9/16] max-h-[70dvh] rounded-2xl bg-cream object-contain"
          />
        ) : null}
      </Modal>
    </Card>
  );
}
