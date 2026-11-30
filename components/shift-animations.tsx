"use client";

/* ============================================================================
 * Animaciones de apertura y cierre del día
 * ----------------------------------------------------------------------------
 * Pedidas por Alejandro (29/11) a partir de un borrador aprobado:
 *
 *   · Abrir: sobre Carbón se bate un matcha (el gesto real del chasen), una
 *     ola Tiger sale del tazón, aparece el logo TM con el saludo y la escena
 *     se retira para dejar la tarjeta de «Iniciar día».
 *   · Cerrar: al registrar el corte baja una cortina metálica (como en
 *     cualquier local al terminar) con el logo en Tiger, «Día cerrado» y el
 *     resumen del día. Se levanta con un toque.
 *
 * Son decoración: nunca bloquean ni retrasan el trabajo. La apertura se puede
 * saltar con un toque y sólo se muestra una vez por día en cada pestaña
 * (sessionStorage), para que una recarga a media mañana no la repita. Quien
 * pide «reducir movimiento» en su equipo no ve ninguna de las dos.
 * Los logos viven en /public/brand (TM en Green on y en Tiger, sin fondo).
 * ========================================================================== */

import { useEffect, useRef, useState } from "react";

const EASE = "cubic-bezier(.2,.8,.2,1)";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function greetingFor(tz: string): string {
  const hour =
    Number(
      new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: tz }).format(
        new Date(),
      ),
    ) % 24;
  return hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";
}

export { greetingFor };

/* --------------------------------- Apertura --------------------------------- */

/**
 * Intro de apertura. Llama `onDone` al terminar o al saltarla; si ya se vio
 * hoy en esta pestaña, o hay movimiento reducido, termina de inmediato.
 */
export function OpeningIntro({
  dayKey,
  name,
  tz,
  onDone,
}: {
  dayKey: string;
  name: string;
  tz: string;
  onDone: () => void;
}) {
  const storageKey = `tm-intro-${dayKey}`;
  const [leaving, setLeaving] = useState(false);
  const refs = {
    whisk: useRef<SVGGElement>(null),
    tea: useRef<SVGRectElement>(null),
    foam: useRef<SVGGElement>(null),
    steam: useRef<SVGGElement>(null),
    wash: useRef<HTMLDivElement>(null),
    logo: useRef<HTMLImageElement>(null),
    greet: useRef<HTMLParagraphElement>(null),
  };
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const finished = useRef(false);

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    try {
      window.sessionStorage.setItem(storageKey, "1");
    } catch {
      /* sin almacenamiento: la próxima recarga la vuelve a mostrar */
    }
    setLeaving(true);
    window.setTimeout(() => doneRef.current(), 450);
  };

  useEffect(() => {
    let seen = false;
    try {
      seen = window.sessionStorage.getItem(storageKey) === "1";
    } catch {
      seen = false;
    }
    if (seen || prefersReducedMotion()) {
      finished.current = true;
      doneRef.current();
      return;
    }

    const anims: Animation[] = [];
    const timers: number[] = [];
    const A = (el: Element | null, k: Keyframe[], o: KeyframeAnimationOptions) => {
      if (el) anims.push(el.animate(k, { fill: "forwards", easing: EASE, ...o }));
    };
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    const { whisk, tea, foam, steam, wash, logo, greet } = refs;

    // 1. Baja el batidor y bate en zigzag.
    A(whisk.current, [
      { opacity: 0, transform: "translate(150px,0px)" },
      { opacity: 1, transform: "translate(150px,40px)" },
    ], { duration: 450 });
    at(400, () =>
      A(whisk.current, [
        { transform: "translate(150px,40px) rotate(0deg)" },
        { transform: "translate(132px,42px) rotate(-8deg)" },
        { transform: "translate(168px,42px) rotate(8deg)" },
        { transform: "translate(132px,42px) rotate(-8deg)" },
        { transform: "translate(168px,42px) rotate(8deg)" },
        { transform: "translate(150px,40px) rotate(0deg)" },
      ], { duration: 900, easing: "ease-in-out" }),
    );
    // 2. Sube el matcha y hace espuma; sale el batidor y aparece el vapor.
    A(tea.current, [{ transform: "translateY(0)" }, { transform: "translateY(-92px)" }], {
      duration: 1100,
      delay: 350,
    });
    at(1100, () => A(foam.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 }));
    at(1350, () =>
      A(whisk.current, [
        { opacity: 1, transform: "translate(150px,40px)" },
        { opacity: 0, transform: "translate(150px,-20px)" },
      ], { duration: 400 }),
    );
    at(1450, () =>
      A(steam.current, [
        { opacity: 0, transform: "translateY(10px)" },
        { opacity: 0.55, transform: "translateY(0)" },
      ], { duration: 700 }),
    );
    // 3. Ola Tiger desde el tazón, logo y saludo.
    at(1900, () =>
      A(wash.current, [
        { clipPath: "circle(0% at 50% 58%)" },
        { clipPath: "circle(150% at 50% 58%)" },
      ], { duration: 900, easing: "cubic-bezier(.7,0,.3,1)" }),
    );
    at(2450, () =>
      A(logo.current, [
        { opacity: 0, transform: "scale(.7)" },
        { opacity: 1, transform: "scale(1.06)" },
        { opacity: 1, transform: "scale(1)" },
      ], { duration: 650 }),
    );
    at(2850, () =>
      A(greet.current, [
        { opacity: 0, transform: "translateY(8px)" },
        { opacity: 1, transform: "translateY(0)" },
      ], { duration: 500 }),
    );
    // 4. Se retira y deja la tarjeta de Iniciar día.
    at(4200, finish);

    return () => {
      timers.forEach(window.clearTimeout);
      anims.forEach((a) => a.cancel());
    };
    // Corre una sola vez al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const day = new Intl.DateTimeFormat("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: tz,
  }).format(new Date());
  const firstName = name.split(" ")[0];

  return (
    <div
      aria-hidden
      onClick={finish}
      className={`fixed inset-0 z-[55] grid cursor-pointer place-items-center bg-ink transition-opacity duration-500 ${
        leaving ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      style={{
        background:
          "radial-gradient(60% 50% at 50% 55%, rgba(136,171,139,0.22), transparent 70%), #231c16",
      }}
    >
      <svg viewBox="0 0 300 230" className="w-[min(300px,62vw)] overflow-visible">
        <defs>
          <linearGradient id="tm-clay" x1="0" x2="1">
            <stop offset="0" stopColor="#3a302a" />
            <stop offset=".55" stopColor="#5b4a3f" />
            <stop offset="1" stopColor="#2d2520" />
          </linearGradient>
          <linearGradient id="tm-tea" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#9fc39a" />
            <stop offset="1" stopColor="#5a7d61" />
          </linearGradient>
          <clipPath id="tm-inside">
            <path d="M40 110 Q150 128 260 110 Q250 196 150 200 Q50 196 40 110Z" />
          </clipPath>
        </defs>
        <g ref={refs.steam} fill="none" stroke="#ece9e2" strokeWidth="3" strokeLinecap="round" opacity="0">
          <path d="M120 70 q-12 -18 0 -36 q12 -18 0 -34" />
          <path d="M150 64 q-12 -18 0 -36 q12 -18 0 -34" />
          <path d="M180 70 q-12 -18 0 -36 q12 -18 0 -34" />
        </g>
        <g clipPath="url(#tm-inside)">
          <rect ref={refs.tea} x="30" y="200" width="240" height="110" fill="url(#tm-tea)" />
          <g ref={refs.foam} opacity="0" fill="#c9dcca">
            <circle cx="110" cy="114" r="5" />
            <circle cx="135" cy="118" r="3" />
            <circle cx="165" cy="115" r="4" />
            <circle cx="190" cy="119" r="3" />
            <circle cx="150" cy="112" r="2.5" />
          </g>
        </g>
        <path
          d="M36 108 Q150 132 264 108 Q256 200 150 206 Q44 200 36 108Z"
          fill="none"
          stroke="url(#tm-clay)"
          strokeWidth="10"
          strokeLinejoin="round"
        />
        <ellipse cx="150" cy="108" rx="114" ry="14" fill="none" stroke="#ece9e2" strokeOpacity=".9" strokeWidth="3" />
        <rect x="118" y="204" width="64" height="12" rx="4" fill="#3a302a" />
        <g ref={refs.whisk} transform="translate(150 40)" opacity="0">
          <rect x="-6" y="-70" width="12" height="60" rx="6" fill="#d9c7a3" />
          <g stroke="#e8dcc0" strokeWidth="2.2" fill="none" strokeLinecap="round">
            <path d="M-5 -12 Q-22 30 -6 68" />
            <path d="M-2 -12 Q-10 32 -2 70" />
            <path d="M2 -12 Q10 32 2 70" />
            <path d="M5 -12 Q22 30 6 68" />
          </g>
        </g>
      </svg>

      <div
        ref={refs.wash}
        className="fixed inset-0 grid place-items-center content-center gap-6 bg-[#eab832] p-4"
        style={{ clipPath: "circle(0% at 50% 58%)" }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={refs.logo}
          src="/brand/tm-logo.png"
          alt=""
          className="w-[min(340px,72vw)] opacity-0"
        />
        <p ref={refs.greet} className="text-center text-base font-semibold text-[#393d34] opacity-0">
          {greetingFor(tz)}, <b className="font-extrabold">{firstName}</b> ·{" "}
          <span className="capitalize">{day}</span>
        </p>
      </div>

      <span className="fixed bottom-[max(18px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 rounded-full bg-white/60 px-4 py-2 text-xs font-bold text-[#393d34]">
        Toca para continuar
      </span>
    </div>
  );
}

/* ---------------------------------- Cierre ---------------------------------- */

/**
 * Cortina de cierre. Se muestra encima de todo justo después de registrar el
 * corte y se levanta con un toque (o sola a los 6 segundos).
 */
export function ClosingCurtain({
  name,
  tz,
  chips,
  onDone,
}: {
  name: string;
  tz: string;
  chips: string[];
  onDone: () => void;
}) {
  const shutter = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const lifting = useRef(false);

  const lift = () => {
    if (lifting.current) return;
    lifting.current = true;
    const el = shutter.current;
    if (!el || prefersReducedMotion()) {
      doneRef.current();
      return;
    }
    el.animate([{ transform: "translateY(0)" }, { transform: "translateY(-102%)" }], {
      duration: 650,
      easing: "cubic-bezier(.6,0,.4,1)",
      fill: "forwards",
    }).onfinish = () => doneRef.current();
  };

  useEffect(() => {
    if (prefersReducedMotion()) {
      if (shutter.current) shutter.current.style.transform = "none";
      if (content.current) content.current.style.opacity = "1";
    } else {
      shutter.current?.animate(
        [
          { transform: "translateY(-102%)" },
          { transform: "translateY(0)", offset: 0.8 },
          { transform: "translateY(-3%)", offset: 0.9 },
          { transform: "translateY(0)" },
        ],
        { duration: 1100, easing: "cubic-bezier(.55,0,.35,1)", fill: "forwards" },
      );
      content.current?.animate(
        [
          { opacity: 0, transform: "translateY(10px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: 600, delay: 1100, easing: EASE, fill: "forwards" },
      );
    }
    const t = window.setTimeout(lift, 6500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 z-[70] overflow-hidden" onClick={lift} role="status">
      <div
        ref={shutter}
        className="absolute inset-0 grid cursor-pointer place-items-center content-center gap-5 p-4 text-center shadow-[0_12px_30px_rgba(0,0,0,.5)]"
        style={{
          transform: "translateY(-102%)",
          background:
            "repeating-linear-gradient(180deg,#2b231c 0 22px,#231c16 22px 26px,#1a1410 26px 28px)",
        }}
      >
        <div ref={content} className="grid justify-items-center gap-5" style={{ opacity: 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/tm-logo-tiger.png" alt="TomoMatcha" className="w-[min(300px,66vw)]" />
          <div>
            <p className="display text-4xl leading-tight text-paper sm:text-5xl">Día cerrado</p>
            <p className="mt-2 text-sm text-paper/70">
              {greetingFor(tz)}, {name.split(" ")[0]}. Hasta mañana.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {chips.map((c) => (
              <span
                key={c}
                className="whitespace-nowrap rounded-full border border-[#eab832]/45 px-3 py-1.5 text-xs font-bold text-[#eab832]"
              >
                {c}
              </span>
            ))}
          </div>
          <span className="mt-2 text-xs font-bold text-paper/50">Toca para ver los resultados</span>
        </div>
        <span
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-6 border-t-2 border-[#4a3d33] bg-gradient-to-b from-[#3a302a] to-[#15100c]"
        />
      </div>
    </div>
  );
}
