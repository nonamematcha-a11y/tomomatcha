"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { UserButton } from "@clerk/nextjs";
import { useDerived, useStore } from "@/lib/store";
import { ShiftStartOverlay } from "@/components/modules/shift";
import { isPurchaseDay, longDate } from "@/lib/format";
import { daysUntil } from "@/lib/types";
import { SHOW_INICIO_UI, SHOW_LEALTAD_UI } from "@/lib/feature-visibility";
import { Icons, type IconName } from "./icons";
import { Badge, Modal, ToastViewport, cx } from "./ui";
import { BRANCH_LABEL, YELLOW_MENU } from "@/lib/branch";

interface NavItem {
  href: string;
  label: string;
  short: string;
  icon: IconName;
  /** `true` si el perfil de empleado también puede entrar */
  employee: boolean;
}

const NAV: NavItem[] = [
  // Inicio está oculto (ver SHOW_INICIO_UI).
  ...(SHOW_INICIO_UI
    ? [{ href: "/inicio", label: "Inicio", short: "Inicio", icon: "inicio", employee: false } as NavItem]
    : []),
  { href: "/pos", label: "Punto de venta", short: "Venta", icon: "pos", employee: true },
  { href: "/comandas", label: "Comandas", short: "Comandas", icon: "comandas", employee: true },
  { href: "/inventario", label: "Inventario", short: "Inventario", icon: "inventario", employee: true },
  { href: "/preparados", label: "Productos preparados", short: "Preparados", icon: "preparados", employee: false },
  { href: "/productos", label: "Productos", short: "Productos", icon: "productos", employee: true },
  { href: "/reportes", label: "Reportes", short: "Reportes", icon: "reportes", employee: false },
  // Clientes y lealtad está oculto temporalmente (ver SHOW_LEALTAD_UI).
  ...(SHOW_LEALTAD_UI
    ? [
        {
          href: "/clientes",
          label: "Clientes y lealtad",
          short: "Clientes",
          icon: "clientes",
          employee: false,
        } as NavItem,
      ]
    : []),
  { href: "/frecuentes", label: "Clientes frecuentes", short: "Clientes", icon: "clientes", employee: true },
  { href: "/pedidos", label: "Administración de pedidos", short: "Pedidos", icon: "comandas", employee: true },
  { href: "/corte", label: "Corte de caja", short: "Corte", icon: "corte", employee: true },
  { href: "/ajustes", label: "Ajustes", short: "Ajustes", icon: "ajustes", employee: true },
];

/*
 * Menú agrupado (01/12, pedido de Alejandro: diez opciones seguidas cargaban
 * demasiado). Lo de todos los días queda suelto arriba; lo demás vive en dos
 * submenús que se abren y cierran. Un submenú se abre solo si la pantalla
 * actual está dentro, y si está cerrado muestra la suma de sus avisos para
 * que nada se pierda. Ajustes va aparte, al pie.
 */
interface NavGroup {
  id: string;
  label: string;
  icon: IconName;
  hrefs: string[];
}

const NAV_TOP = ["/inicio", "/pos", "/comandas", "/corte"];
const NAV_GROUPS: NavGroup[] = [
  { id: "almacen", label: "Almacén", icon: "inventario", hrefs: ["/inventario", "/preparados", "/productos"] },
  { id: "admin", label: "Administración", icon: "reportes", hrefs: ["/reportes", "/frecuentes", "/pedidos", "/clientes"] },
];
const NAV_BOTTOM = ["/ajustes"];
const navItem = (href: string) => NAV.find((n) => n.href === href);

/*
 * Colores del menú lateral. Sobre el amarillo de Centro los textos claros no
 * se leen, así que todo lo que va encima cambia junto con el fondo; el resto
 * de las sucursales conserva el menú carbón.
 */
const MENU = YELLOW_MENU
  ? {
      surface: "bg-tiger text-ink",
      brand: "text-ink",
      branch: "text-ink",
      arrow: "text-ink/80",
      item: "text-ink/90 hover:bg-ink/10 hover:text-ink",
      itemCurrent: "text-ink",
      icon: "text-ink/75 group-hover:text-ink",
      active: "bg-ink text-white shadow-pop",
      badge: "bg-ink text-white",
      badgeActive: "bg-tiger text-ink",
      collapse: "text-ink/75 hover:bg-ink/10 hover:text-ink",
      line: "border-ink/20",
      footer: "text-ink/80",
      footerName: "text-ink",
    }
  : {
      surface: "bg-ink text-paper",
      brand: "text-matcha-light",
      branch: "text-paper",
      arrow: "text-paper/40",
      item: "text-paper/75 hover:bg-white/8 hover:text-paper",
      itemCurrent: "text-paper",
      icon: "text-paper/50 group-hover:text-paper/80",
      active: "bg-matcha-deep text-white shadow-pop",
      badge: "bg-matcha-light text-ink",
      badgeActive: "bg-matcha-light text-ink",
      collapse: "text-paper/50 hover:bg-white/10 hover:text-paper",
      line: "border-white/10",
      footer: "text-paper/50",
      footerName: "text-paper/90",
    };

export function AppShell({ children }: { children: ReactNode }) {
  const { state, tz, busy } = useStore();
  const { activeOrders, lowStock, cashClosedToday } = useDerived();
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  /*
   * Menú lateral ocultable en computadora y tablet horizontal, para dar todo
   * el ancho al punto de venta. Se recuerda por navegador (preferencia de
   * quien usa ese equipo); si no se puede guardar, simplemente arranca abierto.
   */
  const [navHidden, setNavHidden] = useState(false);
  useEffect(() => {
    try {
      setNavHidden(window.localStorage.getItem("tm-nav-hidden") === "1");
    } catch {
      /* sin almacenamiento: el menú arranca visible */
    }
  }, []);
  const toggleNav = (hidden: boolean) => {
    setNavHidden(hidden);
    try {
      window.localStorage.setItem("tm-nav-hidden", hidden ? "1" : "0");
    } catch {
      /* sin almacenamiento: solo dura en esta vista */
    }
  };

  // Submenús abiertos; se recuerdan por navegador.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try {
      setOpenGroups(JSON.parse(window.localStorage.getItem("tm-nav-groups") ?? "{}"));
    } catch {
      /* sin almacenamiento: los submenús arrancan cerrados */
    }
  }, []);
  const toggleGroup = (id: string, open: boolean) => {
    const next = { ...openGroups, [id]: open };
    setOpenGroups(next);
    try {
      window.localStorage.setItem("tm-nav-groups", JSON.stringify(next));
    } catch {
      /* sin almacenamiento: solo dura en esta vista */
    }
  };

  const isEmployee = state.role === "empleado";
  const pendingStaff = state.staff.filter((s) => !s.active).length;
  // Lotes que caducan hoy o mañana y todavía nadie ha revisado.
  const expiringSoon = state.preparedItems.filter(
    (item) =>
      !item.acknowledgedAt && daysUntil(item.expiresOn, state.todayKey) <= 1,
  ).length;

  const badgeFor = (item: NavItem) => {
    if (item.href === "/comandas" && activeOrders.length > 0) {
      return String(activeOrders.length);
    }
    if (
      item.href === "/inventario" &&
      lowStock.length > 0 &&
      state.flags.inventario &&
      isPurchaseDay(tz)
    ) {
      return String(lowStock.length);
    }
    if (item.href === "/preparados" && expiringSoon > 0) return String(expiringSoon);
    if (item.href === "/ajustes" && pendingStaff > 0) return String(pendingStaff);
    return null;
  };

  const renderLink = (item: NavItem, nested = false) => {
    const Icon = Icons[item.icon];
    const active = pathname.startsWith(item.href);
    if (isEmployee && !item.employee) return null;
    const badge = badgeFor(item);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cx(
          "focus-ring group flex items-center gap-3 rounded-xl px-3 font-semibold transition",
          nested ? "py-2 text-[13px]" : "py-2.5 text-sm",
          active ? MENU.active : MENU.item,
        )}
      >
        {nested ? null : (
          <Icon
            className={cx("shrink-0", active ? "text-matcha-light" : MENU.icon)}
          />
        )}
        <span className="flex-1">{nested ? item.short : item.label}</span>
        {badge ? (
          <span
            className={cx(
              "rounded-full px-2 py-0.5 text-[10px] font-extrabold",
              active ? MENU.badgeActive : MENU.badge,
            )}
          >
            {badge}
          </span>
        ) : null}
      </Link>
    );
  };

  const mobilePrimary = NAV.filter((n) =>
    (SHOW_INICIO_UI ? ["/inicio", "/pos", "/comandas"] : ["/pos", "/comandas", "/corte"]).includes(n.href),
  );

  return (
    <div
      className={cx(
        "min-h-dvh lg:grid",
        // `nav-hidden` deja que los módulos aprovechen el ancho extra (el
        // catálogo del punto de venta pasa a 4 columnas).
        navHidden ? "nav-hidden lg:grid-cols-[1fr]" : "lg:grid-cols-[250px_1fr]",
      )}
    >
      {/* ------------------------------ Sidebar ------------------------------- */}
      <aside
        className={cx(
          "fixed inset-y-0 left-0 z-40 hidden w-[250px] flex-col",
          MENU.surface,
          !navHidden && "lg:flex",
        )}
      >
        <div className="relative px-6 pb-2 pt-7">
          <button
            type="button"
            onClick={() => toggleNav(true)}
            aria-label="Ocultar menú"
            title="Ocultar menú"
            className={cx(
              "focus-ring absolute right-3 top-6 flex h-8 w-8 items-center justify-center rounded-full transition",
              MENU.collapse,
            )}
          >
            «
          </button>
          <Link href="/pos" className="focus-ring rounded-lg">
            <span className="display text-xl leading-none">
              Tomo<span className={MENU.brand}>Matcha</span>
            </span>
          </Link>
          <p className={cx("mt-2 truncate text-base font-extrabold uppercase leading-tight tracking-[0.14em]", MENU.branch)}>
            {state.settings.branchName}
          </p>
        </div>

        <nav
          className="scrollbar-slim mt-4 flex-1 space-y-0.5 overflow-y-auto px-3"
          aria-label="Navegación principal"
        >
          {NAV_TOP.map((href) => {
            const item = navItem(href);
            return item ? renderLink(item) : null;
          })}

          {NAV_GROUPS.map((group) => {
            const items = group.hrefs
              .map(navItem)
              .filter((i): i is NavItem => !!i && (!isEmployee || i.employee));
            if (!items.length) return null;
            const Icon = Icons[group.icon];
            const containsActive = items.some((i) => pathname.startsWith(i.href));
            const open = containsActive || !!openGroups[group.id];
            const total = items.reduce((sum, i) => sum + Number(badgeFor(i) ?? 0), 0);
            return (
              <div key={group.id} className="pt-1">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => toggleGroup(group.id, !open)}
                  disabled={containsActive}
                  className={cx(
                    "focus-ring group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition",
                    containsActive ? cx("cursor-default", MENU.itemCurrent) : MENU.item,
                  )}
                >
                  <Icon className={cx("shrink-0", MENU.icon)} />
                  <span className="flex-1">{group.label}</span>
                  {!open && total > 0 ? (
                    <span className={cx("rounded-full px-2 py-0.5 text-[10px] font-extrabold", MENU.badge)}>
                      {total}
                    </span>
                  ) : null}
                  <span
                    aria-hidden
                    className={cx("text-[10px] transition-transform", MENU.arrow, open && "rotate-90")}
                  >
                    ▶
                  </span>
                </button>
                {open ? (
                  <div className={cx("ml-5 space-y-0.5 border-l pl-2", MENU.line)}>
                    {items.map((item) => renderLink(item, true))}
                  </div>
                ) : null}
              </div>
            );
          })}

          <div className={cx("mt-2 border-t pt-2", MENU.line)}>
            {NAV_BOTTOM.map((href) => {
              const item = navItem(href);
              return item ? renderLink(item) : null;
            })}
          </div>
        </nav>

        <div className={cx("border-t px-6 py-5 text-xs", MENU.line, MENU.footer)}>
          <p className={cx("truncate font-extrabold", MENU.footerName)}>
            {state.me.fullName}
          </p>
          <p className="mt-1">
            {state.role === "admin" ? "Administrador" : "Empleado"} ·{" "}
            {cashClosedToday ? "caja cerrada" : "turno abierto"}
          </p>
        </div>
      </aside>

      {/* ----------------------------- Contenido ------------------------------ */}
      <div className={cx("flex min-h-dvh flex-col", !navHidden && "lg:col-start-2")}>
        <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
          <div className="flex items-center justify-between gap-3 px-4 py-3 md:px-8">
            <div className="flex min-w-0 items-center gap-3">
              {navHidden ? (
                <button
                  type="button"
                  onClick={() => toggleNav(false)}
                  aria-label="Mostrar menú"
                  className="focus-ring hidden items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-extrabold text-ink transition hover:border-matcha lg:inline-flex"
                >
                  <span aria-hidden>☰</span> Menú
                </button>
              ) : null}
              <span className="display text-xl lg:hidden">
                Tomo<span className="text-matcha-deep">Matcha</span>
                {BRANCH_LABEL ? ` ${BRANCH_LABEL}` : null}
              </span>
              <span className="hidden text-sm font-semibold text-muted first-letter:uppercase lg:block">
                {longDate(state.loadedAt, tz)}
              </span>
              {busy ? (
                <span className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-matcha-deep">
                  <span
                    className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-matcha"
                    aria-hidden
                  />
                  Guardando
                </span>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <Badge tone={state.role === "admin" ? "ink" : "neutral"}>
                {state.role === "admin" ? "Admin" : "Empleado"}
              </Badge>
              <UserButton
                appearance={{ elements: { avatarBox: "h-9 w-9" } }}
              />
            </div>
          </div>

          {cashClosedToday ? (
            <div className="flex flex-wrap items-center justify-center gap-2 bg-amber/15 px-4 py-1.5 text-center text-xs font-bold text-amber">
              La caja de hoy está cerrada: el cobro está pausado.
              {state.role === "admin" ? (
                <Link href="/corte" className="underline underline-offset-2">
                  Reabrir en Corte de caja
                </Link>
              ) : (
                <span className="font-normal">
                  Pídele a un administrador que reabra el turno.
                </span>
              )}
            </div>
          ) : null}
        </header>

        {/*
         * «Iniciar día» (con su animación) cubre toda la app, en cualquier
         * pantalla, mientras el día no se haya abierto ni cerrado.
         */}
        {!state.todayShift && !cashClosedToday ? <ShiftStartOverlay /> : null}
        <main
          className={cx(
            "mx-auto w-full flex-1 px-4 pb-28 pt-6 md:px-8 md:pt-8 lg:pb-12",
            // Con el menú escondido se usa todo el ancho de la pantalla.
            navHidden ? "max-w-6xl lg:max-w-none" : "max-w-6xl",
          )}
        >
          {children}
        </main>
      </div>

      {/* ----------------------------- Nav móvil ------------------------------ */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        aria-label="Navegación compacta"
      >
        <div className={cx("grid", isEmployee ? "grid-cols-2" : "grid-cols-4")}>
          {mobilePrimary
            .filter((item) => !isEmployee || item.employee)
            .map((item) => {
              const Icon = Icons[item.icon];
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "focus-ring flex flex-col items-center gap-1 py-2.5 text-[10px] font-extrabold",
                    active ? "text-matcha-deep" : "text-muted",
                  )}
                >
                  <Icon className="h-5 w-5" />
                  {item.short}
                </Link>
              );
            })}
          {!isEmployee ? (
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="focus-ring flex flex-col items-center gap-1 py-2.5 text-[10px] font-extrabold text-muted"
            >
              <Icons.menu className="h-5 w-5" />
              Más
            </button>
          ) : null}
        </div>
      </nav>

      <Modal
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="Menú"
      >
        <div className="space-y-4">
          {[
            { id: "dia", label: "Día a día", hrefs: NAV_TOP },
            ...NAV_GROUPS,
            { id: "ajustes", label: "Sistema", hrefs: NAV_BOTTOM },
          ].map((group) => {
            const items = group.hrefs
              .map(navItem)
              .filter((i): i is NavItem => !!i && (!isEmployee || i.employee));
            if (!items.length) return null;
            return (
              <section key={group.id}>
                <p className="eyebrow mb-2">{group.label}</p>
                <div className="grid grid-cols-2 gap-2">
                  {items.map((item) => {
                    const Icon = Icons[item.icon];
                    const badge = badgeFor(item);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMoreOpen(false)}
                        className="focus-ring flex items-center gap-3 rounded-xl2 border border-line bg-white px-4 py-3.5 text-sm font-bold text-ink hover:border-matcha"
                      >
                        <Icon className="text-matcha-deep" />
                        <span className="flex-1">{item.short}</span>
                        {badge ? (
                          <span className="rounded-full bg-matcha-light px-2 py-0.5 text-[10px] font-extrabold text-ink">
                            {badge}
                          </span>
                        ) : null}
                      </Link>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </Modal>

      <ToastViewport />
    </div>
  );
}
