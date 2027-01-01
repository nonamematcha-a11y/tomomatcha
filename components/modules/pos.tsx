"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { checkout, claimCard, refreshStamps } from "@/lib/actions";
import { BRANCHES } from "@/lib/branch";
import {
  ShiftChip,
  ShiftCloseModal,
  ShiftHandoverModal,
} from "@/components/modules/shift";
import { useDerived, useStore } from "@/lib/store";
import { money } from "@/lib/format";
import { CARD_TOKEN_RE } from "@/lib/card-token";
import { SHOW_LEALTAD_UI } from "@/lib/feature-visibility";
import { cardTokenFromQr, QrScannerModal } from "@/components/qr-scanner";
import {
  CardShareModal,
  ClaimCardModal,
  CounterQrModal,
  NewCustomerModal,
} from "@/components/modules/customer-quick";
import {
  EXTRA_MAX_UNITS,
  groupExtras,
  PAYMENT_META,
  SERVICE_META,
  SWEETNESS_STEPS,
  type CartLine,
  type CategoryId,
  type LineModifiers,
  type PaymentMethod,
  type Product,
  SERVICE_MODE_IDS,
  type ServiceMode,
  type Sweetness,
  type Temperature,
} from "@/lib/types";
import { isReward } from "@/lib/card-design";
import {
  ConfirmButton,
  Button,
  Card,
  EmptyState,
  Input,
  MediaImage,
  Modal,
  PageHeader,
  cx,
  numericText,
} from "@/components/ui";

const PROMOS: { pct: number; label: string }[] = [
  { pct: 0, label: "Sin promoción" },
  { pct: 10, label: "Descuento 10%" },
  { pct: 15, label: "Cliente frecuente 15%" },
];

// Tres porcentajes sugeridos de propina, los que cubren casi todos los casos
// en barra: teclear con gente esperando es lo que hay que evitar. El «Sin
// propina» que los precede es el estado por omisión, y es explícito a
// propósito: dejar propina tiene que ser una elección, no algo que se cuela.
const TIP_PCTS = [10, 15, 20];

const TEMP_LABEL: Record<Temperature, string> = {
  caliente: "Caliente",
  frio: "Frío",
};

const TEMP_EMOJI: Record<Temperature, string> = {
  caliente: "🔥",
  frio: "🧊",
};

/**
 * Porcentaje de propina tal como se enseña en el ticket: sin decimales cuando
 * es redondo (el caso normal) y con ellos sólo si el cajero los tecleó.
 */
function pctLabel(pct: number): string {
  return String(Math.round(pct * 100) / 100);
}

function sweetnessLabel(s: Sweetness): string {
  return s === 0 ? "Sin azúcar" : `${s}%`;
}

/** Borrador de renglón mientras se personaliza en el modal. */
interface DraftLine {
  /** key del renglón que se edita; null cuando es un renglón nuevo */
  lineKey: string | null;
  productId: string;
  qty: number;
  milkId?: string;
  sweetness?: Sweetness;
  temperature?: Temperature;
  extraIds: string[];
  notes: string;
}

/** Grupo del menú de opciones: tarjeta blanca con título y lo elegido a la derecha. */
function OptionCard({
  label,
  value,
  flush,
  children,
}: {
  label: string;
  value?: string;
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white">
      <div className={cx("flex items-center justify-between gap-3 px-4 pt-3", flush ? "pb-2" : "")}>
        <p className="eyebrow">{label}</p>
        {value ? <span className="truncate text-xs font-bold text-muted">{value}</span> : null}
      </div>
      <div className={flush ? "border-t border-line" : "px-4 pb-4 pt-2.5"}>{children}</div>
    </section>
  );
}

/** Opción tipo píldora: la elegida en Tomo verde con ✓. */
function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "focus-ring rounded-full border-2 px-3 py-1.5 text-xs font-bold transition sm:px-4 sm:py-2 sm:text-sm",
        on ? "border-matcha-deep bg-matcha-deep text-paper" : "border-line bg-paper text-ink hover:border-matcha",
      )}
    >
      {on ? "✓ " : ""}
      {children}
    </button>
  );
}

/** Comanda en curso guardada en la pestaña (ver el efecto en PosModule). */
const POS_DRAFT_KEY = "tomo:pos:comanda";
interface PosDraft {
  cart: CartLine[];
  pickupName: string;
  customerId: string;
  serviceMode: ServiceMode;
  promoPct: number;
  discountCustomPct: string;
  tipPct: number;
  tipCustomPct: string;
}

export function PosModule() {
  const { state, currency, submit, busy, notify } = useStore();
  const { cashClosedToday } = useDerived();

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CategoryId | "todos">("todos");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [draft, setDraft] = useState<DraftLine | null>(null);
  const [promoPct, setPromoPct] = useState(0);
  // Descuento variable (como en Loyverse): si se teclea un porcentaje, manda
  // sobre la promoción elegida. Vacío = se usa la promoción.
  const [discountCustomPct, setDiscountCustomPct] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [claimToken, setClaimToken] = useState<string | null>(null);
  const [scanMsg, setScanMsg] = useState<string | null>(null);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [counterQrOpen, setCounterQrOpen] = useState(false);
  const [redeemAsked, setRedeemAsked] = useState(false);
  const [shareCard, setShareCard] = useState<{
    name: string;
    phone: string;
    cardToken: string;
  } | null>(null);

  // Al elegir, escanear o registrar a un cliente, su nombre pasa a «¿A nombre
  // de?» para que en barra lo llamen sin escribirlo. Se puede corregir.
  const pickCustomer = (id: string) => {
    setRedeemAsked(false);
    const prev = state.customers.find((x) => x.id === customerId);
    setCustomerId(id);
    setScanMsg(null);
    const c = state.customers.find((x) => x.id === id);
    if (c) {
      setPickupName(c.name.slice(0, 40));
      // Pudo juntar sellos en otra sucursal desde la última vez.
      void submit(() => refreshStamps(id), { silent: true });
    }
    // Si se quita al cliente, solo se borra el nombre que él había puesto.
    else if (prev && pickupName === prev.name.slice(0, 40)) setPickupName("");
  };
  const [payment, setPayment] = useState<PaymentMethod>("efectivo");
  // Por omisión "para llevar": si el cajero olvida cambiarlo, el sistema
  // descuenta empaque de más y no de menos, que es el error menos costoso.
  const [serviceMode, setServiceMode] = useState<ServiceMode>("llevar");
  const [cashReceived, setCashReceived] = useState("");
  // Pago dividido: cuánto va con tarjeta (texto tal cual se escribió). Sólo
  // cuenta cuando el método es «mixto»; el resto es efectivo.
  const [cardSplit, setCardSplit] = useState("");
  const [splitPayOpen, setSplitPayOpen] = useState(false);
  const [splitBillOpen, setSplitBillOpen] = useState(false);
  // Propina: siempre un porcentaje sobre el consumo, sea uno de los sugeridos
  // o uno escrito a mano. Nunca las dos cosas a la vez, para que la caja no
  // tenga que adivinar cuál gana. Arranca en 0 en cada venta.
  const [tipPct, setTipPct] = useState(0);
  const [tipCustomPct, setTipCustomPct] = useState("");
  const [mobileTicketOpen, setMobileTicketOpen] = useState(false);
  // Fase del cobro: 1) armar la orden, 2) ticket final y pago.
  const [phase, setPhase] = useState<"orden" | "cobro">("orden");
  // Modal de «Terminar turno» / «Resultados del día».
  const [shiftCloseOpen, setShiftCloseOpen] = useState(false);
  const [handoverOpen, setHandoverOpen] = useState(false);
  // Nombre para llamar al cliente cuando su bebida está lista (va a la comanda).
  const [pickupName, setPickupName] = useState("");
  // Lo último que se cobró, para «Repetir última venta» (cliente de siempre).
  const [lastCart, setLastCart] = useState<CartLine[]>([]);

  /*
   * La comanda sobrevive si se cambia de pantalla (pedido de TOMO, 23/12):
   * irse a Comandas o a Inventario a media orden la borraba. Se guarda en el
   * almacenamiento de la pestaña (sessionStorage): sobrevive al cambio de
   * pantalla y a recargar, no se comparte con otra caja y se borra al cerrar
   * la pestaña. Al volver se descartan los productos que ya no están en el
   * menú; los precios nunca salen de aquí, el servidor los vuelve a leer.
   * Se restaura en un efecto (no al crear el estado) porque en el servidor
   * no existe sessionStorage y el primer pintado tiene que coincidir.
   */
  const draftRestored = useRef(false);
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(POS_DRAFT_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<PosDraft>;
        const activeIds = new Set(state.products.filter((x) => x.active).map((x) => x.id));
        const lines = Array.isArray(saved.cart)
          ? saved.cart.filter((l) => l && typeof l.productId === "string" && activeIds.has(l.productId) && l.qty > 0)
          : [];
        if (lines.length) {
          // Claves nuevas: el contador vuelve a empezar al entrar a la pantalla,
          // y con las guardadas un producto agregado después repetiría la clave
          // de uno restaurado; cambiar o quitar uno afectaría a los dos.
          setCart(lines.map((l) => ({ ...l, key: `linea-${++lineCounter.current}` })));
        }
        if (typeof saved.pickupName === "string") setPickupName(saved.pickupName.slice(0, 40));
        if (typeof saved.customerId === "string" && state.customers.some((c) => c.id === saved.customerId)) {
          setCustomerId(saved.customerId);
        }
        if (saved.serviceMode && SERVICE_MODE_IDS.includes(saved.serviceMode)) setServiceMode(saved.serviceMode);
        if (typeof saved.promoPct === "number") setPromoPct(saved.promoPct);
        if (typeof saved.discountCustomPct === "string") setDiscountCustomPct(saved.discountCustomPct);
        if (typeof saved.tipPct === "number") setTipPct(saved.tipPct);
        if (typeof saved.tipCustomPct === "string") setTipCustomPct(saved.tipCustomPct);
      }
    } catch {
      // Sin almacenamiento (modo privado) la caja funciona igual, solo no recuerda.
    }
    draftRestored.current = true;
    // Solo al entrar a la pantalla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!draftRestored.current) return;
    try {
      const empty =
        !cart.length && !pickupName && !customerId && promoPct === 0 && !discountCustomPct && tipPct === 0 && !tipCustomPct;
      if (empty) {
        window.sessionStorage.removeItem(POS_DRAFT_KEY);
      } else {
        const draftToSave: PosDraft = {
          cart,
          pickupName,
          customerId,
          serviceMode,
          promoPct,
          discountCustomPct,
          tipPct,
          tipCustomPct,
        };
        window.sessionStorage.setItem(POS_DRAFT_KEY, JSON.stringify(draftToSave));
      }
    } catch {
      // Igual que arriba: si no se puede guardar, no pasa nada.
    }
  }, [cart, pickupName, customerId, serviceMode, promoPct, discountCustomPct, tipPct, tipCustomPct]);

  /*
   * Ticket y panel de pago a la misma altura (solo lado a lado, desde tablet).
   * Se mide la altura natural de cada lado y ambos toman la mayor; el cambio
   * se anima con `transition-[height]` para que crezca suave y no de golpe.
   * En el ticket la diferencia la absorbe un espaciador entre los renglones y
   * los totales, así los totales siempre quedan abajo, junto al zigzag.
   */
  const receiptTopRef = useRef<HTMLDivElement>(null);
  const receiptBottomRef = useRef<HTMLDivElement>(null);
  const payInnerRef = useRef<HTMLDivElement>(null);
  const [rowH, setRowH] = useState<number | null>(null);
  const [receiptNatural, setReceiptNatural] = useState(0);

  useLayoutEffect(() => {
    if (phase !== "cobro") return;
    const top = receiptTopRef.current;
    const bottom = receiptBottomRef.current;
    const pay = payInnerRef.current;
    if (!top || !bottom || !pay) return;
    const wide = window.matchMedia("(min-width: 768px)");

    const measure = () => {
      if (!wide.matches) {
        setRowH(null);
        return;
      }
      const receipt = top.offsetHeight + bottom.offsetHeight;
      setReceiptNatural(receipt);
      setRowH(Math.max(receipt, pay.offsetHeight));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(top);
    ro.observe(bottom);
    ro.observe(pay);
    wide.addEventListener("change", measure);
    return () => {
      ro.disconnect();
      wide.removeEventListener("change", measure);
    };
  }, [phase]);
  const [success, setSuccess] = useState<{
    folio: number;
    total: number;
    /** Cambio a entregar; null si no se pagó con efectivo. */
    change: number | null;
    received: number;
  } | null>(null);
  const lineCounter = useRef(0);

  /* ------------------------------ Catálogo -------------------------------- */

  /*
   * Sólo se ofrecen como filtro las categorías encendidas que además tienen
   * algo que vender hoy: un chip que no lleva a ningún producto sobra en una
   * barra con gente esperando. Si la categoría elegida desaparece (otro
   * administrador la apagó desde Ajustes mientras el turno corría), la vista
   * vuelve sola a «Todos» en lugar de quedarse vacía.
   */
  const visibleCategories = useMemo(
    () =>
      state.categories.filter(
        (c) => c.active && state.products.some((p) => p.active && p.category === c.id),
      ),
    [state.categories, state.products],
  );
  const activeCategory = visibleCategories.some((c) => c.id === category)
    ? category
    : "todos";

  const term = search.trim().toLowerCase();
  const visibleProducts = state.products.filter(
    (p) =>
      p.active &&
      (activeCategory === "todos" || p.category === activeCategory) &&
      (!term ||
        p.name.toLowerCase().includes(term) ||
        p.desc.toLowerCase().includes(term)),
  );

  const availableMilks = useMemo(
    () => state.milks.filter((m) => m.available),
    [state.milks],
  );
  const availableExtras = useMemo(
    () => state.extras.filter((e) => e.available),
    [state.extras],
  );

  /* ---------------------------- Precios de línea --------------------------- */

  const lineUnitPrice = (line: CartLine): number => {
    const product = state.products.find((p) => p.id === line.productId);
    if (!product) return 0;
    const milkSurcharge =
      state.milks.find((m) => m.id === line.modifiers.milkId)?.surcharge ?? 0;
    const extrasSum = line.modifiers.extraIds.reduce(
      (sum, id) => sum + (state.extras.find((e) => e.id === id)?.price ?? 0),
      0,
    );
    return product.price + milkSurcharge + extrasSum;
  };

  /*
   * Desglose del precio de un renglón: producto, leche y extras con lo que
   * suma cada uno, para que quien cobra vea de dónde sale el importe. Lo que
   * no cambia el precio (dulzor, temperatura) va aparte, en `detailsFor`.
   */
  const breakdownFor = (line: CartLine): { label: string; amount: string }[] => {
    const product = state.products.find((p) => p.id === line.productId);
    if (!product) return [];
    const rows = [{ label: product.name, amount: money(product.price, currency) }];
    const milk = line.modifiers.milkId
      ? state.milks.find((mi) => mi.id === line.modifiers.milkId)
      : undefined;
    if (milk) {
      rows.push({
        label: `Leche ${milk.name}`,
        amount: milk.surcharge > 0 ? `+${money(milk.surcharge, currency)}` : "sin costo",
      });
    }
    const extras = line.modifiers.extraIds.flatMap(
      (id) => state.extras.find((e) => e.id === id) ?? [],
    );
    for (const extra of groupExtras(extras)) {
      rows.push({ label: extra.label, amount: `+${money(extra.amount, currency)}` });
    }
    return rows;
  };

  const detailsFor = (line: CartLine): string => {
    const parts: string[] = [];
    const m = line.modifiers;
    if (m.sweetness !== undefined) {
      parts.push(m.sweetness === 0 ? "Sin azúcar" : `${m.sweetness}% dulzor`);
    }
    if (m.temperature) parts.push(TEMP_LABEL[m.temperature]);
    return parts.join(" · ");
  };

  const subtotal = cart.reduce((sum, l) => sum + lineUnitPrice(l) * l.qty, 0);
  // Lo que se cobra por el consumo, ya con descuento. La propina se calcula
  // sobre esto y se suma después: una promoción no le recorta al equipo lo que
  // el cliente quiso dejarle.
  const discountTyped = discountCustomPct.trim() !== "";
  const typedDiscount = Number(discountCustomPct) || 0;
  const discountOverflow = discountTyped && typedDiscount > 100;
  const selectedCustomer = state.customers.find((c) => c.id === customerId);
  // El premio es un solo producto en su propio ticket: así el descuento es
  // exacto y el ticket dice por qué salió en $0.
  const { cardDesign } = state.settings;
  const rewardName =
    cart.length === 1 && cart[0].qty === 1
      ? state.products.find((p) => p.id === cart[0].productId)?.name
      : undefined;
  const canRedeem =
    SHOW_LEALTAD_UI &&
    state.flags.lealtad &&
    (selectedCustomer?.stamps ?? 0) >= cardDesign.goal &&
    rewardName !== undefined &&
    isReward(cardDesign, rewardName);
  const redeeming = redeemAsked && canRedeem;
  const discountPct = redeeming
    ? 100
    : discountTyped
    ? Math.min(Math.max(typedDiscount, 0), 100)
    : promoPct;
  const consumo = Math.round(subtotal * (1 - discountPct / 100) * 100) / 100;
  const discountAmount = Math.round((subtotal - consumo) * 100) / 100;

  const tipTyped = tipCustomPct.trim() !== "";
  const typedPct = Number(tipCustomPct);
  const rawTipPct = tipTyped
    ? (Number.isFinite(typedPct) ? typedPct : 0)
    : tipPct;
  // Tope en el 100%: una propina mayor que la cuenta es siempre un dedazo, y
  // el mismo tope lo vuelve a aplicar create_order sobre el consumo.
  const tipPctApplied = Math.max(0, Math.min(rawTipPct, 100));
  const tip = Math.round(consumo * tipPctApplied) / 100;
  const tipOverflow = tipTyped && typedPct > 100;

  const total = Math.round((consumo + tip) * 100) / 100;
  const itemCount = cart.reduce((n, l) => n + l.qty, 0);
  const discountLabel = redeeming
    ? "Premio de lealtad"
    : discountTyped
    ? `Descuento ${pctLabel(discountPct)}%`
    : PROMOS.find((p) => p.pct === promoPct)?.label;

  // Mercado Pago ya no se ofrece en el cobro; si quedara elegido, vale efectivo.
  const activePayment: PaymentMethod =
    payment === "mercadopago" ? "efectivo" : payment;
  const received = Number(cashReceived) || 0;
  // En pago dividido la tarjeta cubre una parte y el efectivo el resto. Si el
  // total cambia (descuento, propina) y la tarjeta ya no deja resto, el pago
  // dividido deja de ser válido hasta corregirlo.
  const cardAmount =
    activePayment === "mixto" ? Math.round((Number(cardSplit) || 0) * 100) / 100 : 0;
  const splitOk = activePayment !== "mixto" || (cardAmount > 0 && cardAmount < total);
  const cashDue =
    activePayment === "mixto" ? Math.round((total - cardAmount) * 100) / 100 : total;
  const paysCash = activePayment === "efectivo" || activePayment === "mixto";
  const cashOk = !paysCash || received >= cashDue;

  // Solo efectivo y tarjeta: Mercado Pago se quitó del cobro a pedido de la
  // dueña. Las ventas viejas con ese método siguen intactas en reportes.
  const paymentOptions: { id: PaymentMethod; emoji: string }[] = [
    { id: "efectivo", emoji: "💵" },
    { id: "tarjeta", emoji: "💳" },
  ];

  /* ------------------------- Borrador (modal de línea) ---------------------- */

  const hasMods = (product: Product) =>
    product.mods.milk ||
    product.mods.sweetness ||
    product.mods.temperature ||
    product.mods.extras;

  /** Lo que lleva un producto si nadie dice otra cosa: lo que se eligió en Productos y 50% de dulzor. */
  const defaultModifiers = (product: Product): LineModifiers => ({
    // La leche del producto, si sigue a la venta; si no, la primera de la lista.
    milkId: product.mods.milk
      ? (availableMilks.find((m) => m.id === product.defaultMilkId) ?? availableMilks[0])?.id
      : undefined,
    sweetness: product.mods.sweetness ? 50 : undefined,
    temperature: product.mods.temperature
      ? (product.defaultTemperature ?? "caliente")
      : undefined,
    extraIds: [],
  });

  const sameModifiers = (a: LineModifiers, b: LineModifiers) =>
    a.milkId === b.milkId &&
    a.sweetness === b.sweetness &&
    a.temperature === b.temperature &&
    !a.notes &&
    !b.notes &&
    a.extraIds.length === b.extraIds.length &&
    [...a.extraIds].sort().join() === [...b.extraIds].sort().join();

  /*
   * Agregar rápido: un toque suma el producto con lo normal. Si ya hay un
   * renglón idéntico, sube su cantidad en lugar de abrir otro. Para cambiar
   * leche, dulzor o extras está «Personalizar» en la tarjeta, o tocar el
   * renglón en la orden.
   */
  const quickAdd = (product: Product) => {
    const modifiers = defaultModifiers(product);
    setCart((c) => {
      const twin = c.find(
        (l) => l.productId === product.id && sameModifiers(l.modifiers, modifiers),
      );
      if (twin) {
        return c.map((l) =>
          l.key === twin.key ? { ...l, qty: Math.min(99, l.qty + 1) } : l,
        );
      }
      const key = `linea-${++lineCounter.current}`;
      return [...c, { key, productId: product.id, qty: 1, modifiers }];
    });
  };

  const repeatLast = () => {
    const stillSold = lastCart.filter((l) =>
      state.products.some((p) => p.id === l.productId && p.active),
    );
    setCart(
      stillSold.map((l) => ({ ...l, key: `linea-${++lineCounter.current}` })),
    );
  };

  const openProduct = (product: Product) => {
    setDraft({
      lineKey: null,
      productId: product.id,
      qty: 1,
      ...defaultModifiers(product),
      notes: "",
    });
  };

  const openLine = (line: CartLine) => {
    setDraft({
      lineKey: line.key,
      productId: line.productId,
      qty: line.qty,
      milkId: line.modifiers.milkId,
      sweetness: line.modifiers.sweetness,
      temperature: line.modifiers.temperature,
      extraIds: [...line.modifiers.extraIds],
      notes: line.modifiers.notes ?? "",
    });
  };

  const confirmDraft = () => {
    if (!draft) return;
    const notes = draft.notes.trim();
    const modifiers: LineModifiers = {
      milkId: draft.milkId,
      sweetness: draft.sweetness,
      temperature: draft.temperature,
      extraIds: [...draft.extraIds],
      notes: notes ? notes : undefined,
    };
    if (draft.lineKey) {
      setCart((c) =>
        c.map((l) =>
          l.key === draft.lineKey ? { ...l, qty: draft.qty, modifiers } : l,
        ),
      );
    } else {
      const key = `linea-${++lineCounter.current}`;
      setCart((c) => [
        ...c,
        { key, productId: draft.productId, qty: draft.qty, modifiers },
      ]);
    }
    setDraft(null);
  };

  const removeLine = (key: string) => {
    setCart((c) => c.filter((l) => l.key !== key));
  };

  const draftProduct = draft
    ? state.products.find((p) => p.id === draft.productId)
    : undefined;
  let draftUnit = 0;
  if (draft && draftProduct) {
    const milkSurcharge =
      state.milks.find((m) => m.id === draft.milkId)?.surcharge ?? 0;
    const extrasSum = draft.extraIds.reduce(
      (sum, id) => sum + (state.extras.find((e) => e.id === id)?.price ?? 0),
      0,
    );
    draftUnit = draftProduct.price + milkSurcharge + extrasSum;
  }

  /* --------------------------------- Cobro --------------------------------- */

  const canCharge =
    cart.length > 0 && !cashClosedToday && cashOk && splitOk && !tipOverflow && !busy;

  // La primera vez que se escanea una tarjeta, aquí nace el cliente.
  const scanCard = async (text: string) => {
    const token = cardTokenFromQr(text);
    const found = token ? state.customers.find((c) => c.cardToken === token) : undefined;
    if (found) return pickCustomer(found.id);
    if (!token || !CARD_TOKEN_RE.test(token)) {
      setScanMsg("Ese código no es una tarjeta de cliente de este negocio.");
      return;
    }
    // La tarjeta sirve en todas las sucursales, pero no la de otro negocio.
    const origins = [window.location.origin, ...BRANCHES.map((branch) => branch.origin)];
    if (!origins.some((origin) => text.trim().startsWith(`${origin}/`))) {
      setScanMsg("Ese código no es una tarjeta de cliente de este negocio.");
      return;
    }
    const card = await submit(() => claimCard(token), { silent: true });
    if (!card) return;
    if ("needsName" in card) setClaimToken(token);
    else selectCard(card.id, card.name);
  };

  const selectCard = (id: string, name: string) => {
    setClaimToken(null);
    setRedeemAsked(false);
    setCustomerId(id);
    setScanMsg(null);
    if (name) setPickupName(name.slice(0, 40));
  };

  const handleCheckout = async () => {
    if (!canCharge) return;
    const chargedTotal = total;
    const givenChange = paysCash ? Math.round((received - cashDue) * 100) / 100 : null;
    const givenCash = received;
    const pay: PaymentMethod = activePayment;
    const name = pickupName.trim();

    const result = await submit(
      () =>
        checkout({
          lines: cart,
          discountPct,
          discountLabel: discountPct > 0 ? discountLabel : undefined,
          payment: pay,
          serviceMode,
          tip,
          pickupName: name || undefined,
          customerId:
            SHOW_LEALTAD_UI && state.flags.lealtad && customerId
              ? customerId
              : undefined,
          redeem: redeeming || undefined,
          cashReceived:
            paysCash && cashReceived !== "" ? received : undefined,
          cardAmount: pay === "mixto" ? cardAmount : undefined,
        }),
      {
        title: (data) => `Venta #${data.folio} registrada`,
        detail: `${money(chargedTotal, currency)} · ${
          pay === "mixto"
            ? `${money(cardAmount, currency)} tarjeta + ${money(cashDue, currency)} efectivo`
            : PAYMENT_META[pay].short
        }${name ? ` · ${name}` : ""}`,
      },
    );

    if (!result) return;

    setLastCart(cart);
    setPickupName("");
    setCart([]);
    setPromoPct(0);
    setDiscountCustomPct("");
    setCustomerId("");
    setRedeemAsked(false);
    setScanMsg(null);
    setPayment("efectivo");
    setServiceMode("llevar");
    setCashReceived("");
    setCardSplit("");
    setTipPct(0);
    setTipCustomPct("");
    setMobileTicketOpen(false);
    setPhase("orden");
    setSuccess({
      folio: result.folio,
      total: chargedTotal,
      change: givenChange,
      received: givenCash,
    });
  };

  /* ----------------------------- Cuerpo del ticket -------------------------- */

  // Productos con algún renglón que depende del modo (`…0024`): solo entonces
  // vale la pena explicar qué cambia al elegir aquí o para llevar.
  const packagingCount = state.products.filter((p) =>
    p.recipe.some((r) => r.services && r.services.length),
  ).length;

  /*
   * El cobro va en dos fases, como en Loyverse: primero se arma la ORDEN
   * (productos, cantidades y precio de cada uno) y luego se pasa al TICKET
   * FINAL, donde se eligen servicio, descuento, propina y método de pago. Así
   * quien toma el pedido no se distrae con el cobro, y el cobro no se mezcla
   * con el catálogo.
   *
   * En la orden cada renglón es una tarjeta editable; en el ticket final los
   * mismos renglones se pintan como recibo (solo lectura, líneas punteadas).
   */
  const lineDetail = (line: CartLine) => {
    const breakdown = breakdownFor(line);
    const details = detailsFor(line);
    const unit = lineUnitPrice(line);
    return (
      <>
        {breakdown.length > 1 || line.qty > 1 ? (
          <span className="mt-1.5 block space-y-0.5 text-[11px] text-muted">
            {breakdown.map((row, i) => (
              <span key={i} className="flex items-baseline gap-2">
                <span className="min-w-0 break-words">{row.label}</span>
                <span
                  aria-hidden
                  className="h-px flex-1 translate-y-[-3px] border-b border-dotted border-line"
                />
                <span className="shrink-0 tabular-nums">{row.amount}</span>
              </span>
            ))}
            {line.qty > 1 ? (
              <span className="block font-extrabold text-ink/70">
                {money(unit, currency)} × {line.qty}
              </span>
            ) : null}
          </span>
        ) : null}
        {details ? (
          <span className="mt-1.5 flex flex-wrap gap-1">
            {details.split(" · ").map((d) => (
              <span
                key={d}
                className="rounded-full bg-cream px-2 py-0.5 text-[10px] font-bold text-muted"
              >
                {d}
              </span>
            ))}
          </span>
        ) : null}
        {line.modifiers.notes ? (
          <span className="mt-1 block break-words text-[11px] italic text-muted">
            📝 {line.modifiers.notes}
          </span>
        ) : null}
      </>
    );
  };

  const cartList = (editable: boolean) =>
    cart.length ? (
      <ul className={editable ? "space-y-2" : ""}>
        {cart.map((line) => {
          const product = state.products.find((p) => p.id === line.productId);
          if (!product) return null;
          const lineTotal = money(lineUnitPrice(line) * line.qty, currency);

          if (!editable) {
            return (
              <li
                key={line.key}
                className="border-b border-dashed border-line py-3 last:border-0"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 break-words text-sm font-extrabold text-ink">
                    <span className="mr-1.5 tabular-nums text-matcha-deep">
                      {line.qty}×
                    </span>
                    {product.name}
                  </span>
                  <span className="display shrink-0 text-base tabular-nums text-ink">
                    {lineTotal}
                  </span>
                </span>
                {lineDetail(line)}
              </li>
            );
          }

          return (
            <li
              key={line.key}
              className="group relative flex gap-3 rounded-2xl border border-line bg-white p-3 transition hover:border-matcha/60 hover:shadow-card"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center self-center rounded-full bg-ink text-xs font-extrabold text-paper">
                {line.qty}
              </span>
              <button
                type="button"
                onClick={() => openLine(line)}
                aria-label={`Editar ${product.name}`}
                className="focus-ring min-w-0 flex-1 rounded-lg text-left"
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 break-words text-sm font-extrabold text-ink">
                    {product.name}
                  </span>
                  <span className="display shrink-0 text-base tabular-nums text-ink">
                    {lineTotal}
                  </span>
                </span>
                {lineDetail(line)}
              </button>
              <button
                type="button"
                onClick={() => removeLine(line.key)}
                aria-label={`Quitar ${product.name}`}
                className="focus-ring absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-white text-[11px] font-bold text-muted shadow-card transition hover:border-danger hover:text-danger"
              >
                ✕
              </button>
            </li>
          );
        })}
      </ul>
    ) : (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line px-4 py-10 text-center">
        <span aria-hidden className="text-4xl">
          🍵
        </span>
        <p className="text-sm font-extrabold text-ink">La orden está vacía</p>
        <p className="text-xs leading-5 text-muted">
          Toca un producto del catálogo para agregarlo.
        </p>
        {lastCart.length ? (
          <button
            type="button"
            onClick={repeatLast}
            className="focus-ring mt-2 inline-flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-xs font-extrabold text-ink transition hover:border-matcha hover:text-matcha-deep"
          >
            ↺ Repetir última venta ·{" "}
            {lastCart.reduce((n, l) => n + l.qty, 0)} artículo
            {lastCart.reduce((n, l) => n + l.qty, 0) === 1 ? "" : "s"}
          </button>
        ) : null}
      </div>
    );

  const orderBody = (
    <div className="space-y-4">
      {cartList(true)}
      {cart.length ? (
        <label className="block">
          <span className="eyebrow">¿A nombre de?</span>
          <Input
            type="text"
            autoComplete="off"
            maxLength={40}
            placeholder="Opcional · para llamarlo en barra"
            value={pickupName}
            onChange={(e) => setPickupName(e.target.value)}
            className="mt-1.5 rounded-full"
          />
        </label>
      ) : null}
      <div className="rounded-2xl bg-ink p-4 text-paper">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-paper/60">
            Subtotal · {itemCount} {itemCount === 1 ? "artículo" : "artículos"}
          </span>
          <span className="display text-3xl tabular-nums">
            {money(subtotal, currency)}
          </span>
        </div>
        <button
          type="button"
          disabled={!cart.length}
          onClick={() => {
            setMobileTicketOpen(false);
            setPhase("cobro");
          }}
          className="focus-ring group mt-3 flex w-full items-center justify-center gap-2 rounded-xl2 bg-matcha-light px-4 py-3.5 text-sm font-extrabold text-ink transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          Continuar al cobro
          <span
            aria-hidden
            className="transition-transform group-hover:translate-x-1 motion-reduce:transition-none"
          >
            →
          </span>
        </button>
      </div>
    </div>
  );

  /* Control segmentado: una sola opción activa, como un interruptor múltiple. */
  const segmented = <T extends string | number>(opts: {
    items: { value: T; label: ReactNode }[];
    value: T | null;
    onChange: (value: T) => void;
    aria: string;
    /** Siempre en una fila: cada opción toma el ancho de su texto. */
    tight?: boolean;
  }) => (
    <div
      role="group"
      aria-label={opts.aria}
      className={cx(
        "flex flex-1 gap-1 rounded-full bg-cream p-1",
        opts.tight ? "flex-nowrap" : "flex-wrap",
      )}
    >
      {opts.items.map((it) => {
        const selected = opts.value === it.value;
        return (
          <button
            key={String(it.value)}
            type="button"
            aria-pressed={selected}
            onClick={() => opts.onChange(it.value)}
            className={cx(
              "focus-ring whitespace-nowrap rounded-full py-2 text-xs font-extrabold transition",
              opts.tight ? "min-w-0 flex-auto px-2" : "flex-1 px-3",
              selected
                ? "bg-white text-ink shadow-card"
                : "text-muted hover:text-ink",
            )}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );

  /* Fila de porcentaje: segmentado + campo libre (descuento y propina). */
  const pctRow = (opts: {
    label: string;
    chips: { pct: number; text: string }[];
    activePct: number | null;
    onChip: (pct: number) => void;
    custom: string;
    onCustom: (text: string) => void;
    aria: string;
  }) => (
    <div>
      <p className="eyebrow">{opts.label}</p>
      <div className="mt-2 flex items-center gap-2">
        {segmented({
          items: opts.chips.map((c) => ({ value: c.pct, label: c.text })),
          value: opts.activePct,
          onChange: opts.onChip,
          aria: opts.label,
        })}
        <Input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={opts.aria}
          placeholder="Otro %"
          value={opts.custom}
          onChange={(e) => {
            const text = numericText(e.target.value);
            if (text !== null) opts.onCustom(text);
          }}
          className={cx(
            "!w-[5.5rem] shrink-0 rounded-full !py-2 text-center",
            opts.custom !== "" && "border-matcha bg-matcha-mist font-extrabold",
          )}
        />
      </div>
    </div>
  );

  /* Desglose del ticket final: subtotal, descuento, propina y total. */
  const ticketTotals = (
    <div className="space-y-1.5 border-t-2 border-dashed border-line pt-4">
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted">
          Subtotal · {itemCount} {itemCount === 1 ? "artículo" : "artículos"}
        </span>
        <span className="font-bold tabular-nums text-ink">{money(subtotal, currency)}</span>
      </div>
      {discountAmount > 0 ? (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted">{discountLabel}</span>
          <span className="font-bold tabular-nums text-matcha-deep">
            −{money(discountAmount, currency)}
          </span>
        </div>
      ) : null}
      {tip > 0 ? (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted">Propina · {pctLabel(tipPctApplied)}%</span>
          <span className="font-bold tabular-nums text-ink">+{money(tip, currency)}</span>
        </div>
      ) : null}
      <div className="flex items-baseline justify-between pt-2">
        <span className="text-xs font-extrabold uppercase tracking-[0.18em] text-ink">
          Total
        </span>
        <span className="display text-3xl tabular-nums text-ink">
          {money(total, currency)}
        </span>
      </div>
    </div>
  );

  const change = Math.round((received - cashDue) * 100) / 100;

  /*
   * Pantalla de cobro: el total como protagonista, controles segmentados y los
   * dos métodos de pago como botones grandes para tocarlos sin fallar.
   */
  const payBody = (
    <div className="space-y-5">
      <div
        className="relative overflow-hidden rounded-3xl px-6 py-6 text-center text-paper shadow-lift"
        style={{
          background:
            "radial-gradient(120% 140% at 100% 0%, rgba(90,125,97,0.55), transparent 55%), radial-gradient(90% 120% at 0% 100%, rgba(136,171,139,0.18), transparent 60%), #231c16",
        }}
      >
        <p className="text-[11px] font-extrabold uppercase tracking-[0.25em] text-paper/60">
          Total a cobrar
        </p>
        <p className="display mt-2 text-6xl leading-none tabular-nums">
          {money(total, currency)}
        </p>
        {discountAmount > 0 || tip > 0 ? (
          <p className="mt-3 text-xs text-paper/60">
            {discountAmount > 0 ? `Descuento −${money(discountAmount, currency)}` : ""}
            {discountAmount > 0 && tip > 0 ? " · " : ""}
            {tip > 0 ? `Propina +${money(tip, currency)}` : ""}
          </p>
        ) : null}
      </div>

      <div>
        <p className="eyebrow">¿Dónde se consume?</p>
        <div className="mt-2 flex">
          {segmented<ServiceMode>({
            items: (["aqui", "aqui_plastico", "llevar"] as ServiceMode[]).map((mode) => ({
              value: mode,
              // Etiqueta corta: con tres opciones, la larga partía la fila en dos.
              label: (
                <span className="inline-flex items-center gap-1 text-[13px]" title={SERVICE_META[mode].label}>
                  <span aria-hidden>{SERVICE_META[mode].emoji}</span>
                  {SERVICE_META[mode].short}
                </span>
              ),
            })),
            value: serviceMode,
            onChange: setServiceMode,
            tight: true,
            aria: "Modo de servicio",
          })}
        </div>
        {state.flags.inventario && packagingCount > 0 ? (
          <p className="mt-1.5 text-xs leading-5 text-muted">
            {serviceMode === "llevar"
              ? "Se descuenta el empaque marcado para llevar en cada producto."
              : serviceMode === "aqui_plastico"
                ? "Se descuenta lo marcado para aquí en plástico en cada producto."
                : "Se descuenta solo lo marcado para comer aquí en cada producto."}
          </p>
        ) : null}
      </div>

      {/*
       * Orden pedido por TOMO: dónde se consume, método de pago, descuento,
       * propina y al final «¿Con cuánto paga?» con el cambio. El efectivo va al
       * último porque es lo último que pasa en la barra.
       */}
      <div>
        <p className="eyebrow">Método de pago</p>
        <div className="mt-2 grid grid-cols-2 gap-3">
          {paymentOptions.map((opt) => {
            const selected = activePayment === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setPayment(opt.id);
                  setCardSplit("");
                }}
                aria-pressed={selected}
                className={cx(
                  "focus-ring relative flex min-h-[8.5rem] flex-col items-center justify-center gap-2 rounded-3xl border-2 px-3 py-5 transition motion-reduce:transition-none",
                  selected
                    ? "border-matcha-deep bg-matcha-deep text-paper shadow-pop"
                    : "border-line bg-white text-ink hover:-translate-y-0.5 hover:border-matcha hover:shadow-card motion-reduce:hover:translate-y-0",
                )}
              >
                {selected ? (
                  <span className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-matcha-light text-xs font-extrabold text-ink">
                    ✓
                  </span>
                ) : null}
                <span aria-hidden className="text-5xl leading-none">
                  {opt.emoji}
                </span>
                <span className="display text-xl">{PAYMENT_META[opt.id].label}</span>
              </button>
            );
          })}
        </div>

      </div>

      {activePayment === "mixto" ? (
        <div className="-mt-2 rounded-2xl border-2 border-matcha-deep bg-matcha-mist px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-extrabold text-ink">💵💳 Pago dividido</p>
            <button
              type="button"
              onClick={() => {
                setPayment("efectivo");
                setCardSplit("");
              }}
              className="focus-ring rounded-full px-3 py-1 text-xs font-extrabold text-muted hover:bg-white hover:text-danger"
            >
              Quitar
            </button>
          </div>
          <p className="mt-1 text-sm tabular-nums text-ink">
            Tarjeta <strong>{money(cardAmount, currency)}</strong> · Efectivo{" "}
            <strong>{money(Math.max(0, cashDue), currency)}</strong>
          </p>
          {!splitOk ? (
            <p className="mt-1 text-xs font-bold text-danger">
              La parte con tarjeta debe ser menor que el total. Ajústala en «Dividir pago».
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Descuento: solo se escribe el porcentaje (vacío = sin descuento). */}
      <div>
        <p className="eyebrow">Descuento</p>
        <div className="mt-2 flex items-center gap-2">
          <div className="relative flex-1">
            <Input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label="Porcentaje de descuento"
              placeholder="Sin descuento · escribe el %"
              value={discountCustomPct}
              onChange={(e) => {
                const text = numericText(e.target.value);
                if (text !== null) setDiscountCustomPct(text);
              }}
              className={cx(
                "rounded-full !py-2.5 pr-10",
                discountCustomPct !== "" && "border-matcha bg-matcha-mist font-extrabold",
              )}
            />
            <span
              aria-hidden
              className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-extrabold text-muted"
            >
              %
            </span>
          </div>
          {discountCustomPct !== "" ? (
            <button
              type="button"
              onClick={() => setDiscountCustomPct("")}
              className="focus-ring shrink-0 rounded-full border border-line bg-white px-3 py-2 text-xs font-extrabold text-muted transition hover:border-danger hover:text-danger"
            >
              Quitar
            </button>
          ) : null}
        </div>
      </div>
      {discountOverflow ? (
        <p className="-mt-3 text-xs font-bold text-danger">
          El descuento no puede pasar de 100%; se aplica 100%.
        </p>
      ) : null}

      {pctRow({
        label: "Propina",
        chips: [{ pct: 0, text: "Sin" }, ...TIP_PCTS.map((pct) => ({ pct, text: `${pct}%` }))],
        activePct: tipTyped ? null : tipPct,
        onChip: (pct) => {
          setTipPct(pct);
          setTipCustomPct("");
        },
        custom: tipCustomPct,
        onCustom: setTipCustomPct,
        aria: "Otro porcentaje de propina",
      })}
      {tipOverflow ? (
        <p className="-mt-3 text-xs font-extrabold text-danger">
          La propina no puede pasar del 100% del consumo.
        </p>
      ) : null}

      {/* ------------------------------- Lealtad -------------------------------- */}
      {SHOW_LEALTAD_UI && state.flags.lealtad ? (
        <div className="border-t border-line pt-4">
          <p className="eyebrow">Cliente</p>
          <div className="mt-2 flex gap-2">
            {state.customers.length ? (
              <select
                aria-label="Cliente de lealtad"
                value={customerId}
                onChange={(e) => pickCustomer(e.target.value)}
                className="focus-ring min-w-0 flex-1 rounded-full border border-line bg-white px-4 py-2.5 text-sm font-bold text-ink"
              >
                <option value="">Venta al público</option>
                {state.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.stamps} {c.stamps === 1 ? "sello" : "sellos"}
                  </option>
                ))}
              </select>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              className="shrink-0"
              disabled={busy}
              onClick={() => {
                setScanMsg(null);
                setScanOpen(true);
              }}
            >
              📷 Escanear
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => setCounterQrOpen(true)}>
              Agregar tarjeta
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setNewCustomerOpen(true)}>
              + Nuevo cliente
            </Button>
          </div>
          {scanMsg ? (
            <p role="alert" className="mt-1.5 text-xs font-extrabold text-danger">{scanMsg}</p>
          ) : null}
          {selectedCustomer && !redeeming ? (
            <p className="mt-1.5 text-xs text-muted">
              {consumo > 0
                ? `Suma 1 sello a ${selectedCustomer.name}: llevará ${selectedCustomer.stamps + 1}.`
                : `${selectedCustomer.name} no suma sello: el ticket va en $0.`}
            </p>
          ) : null}
          {selectedCustomer && selectedCustomer.stamps >= cardDesign.goal ? (
            <div className="mt-2 rounded-2xl border-2 border-matcha-deep bg-matcha-mist px-4 py-3">
              <p className="text-sm font-extrabold text-ink">🎁 Tiene un premio: {cardDesign.rewardText}</p>
              {canRedeem ? (
                <Button
                  variant={redeeming ? "ghost" : "matcha"}
                  size="sm"
                  className="mt-2"
                  onClick={() => {
                    setRedeemAsked(!redeeming);
                    // En $0 no hay nada que dividir ni pasar por la terminal.
                    setPayment("efectivo");
                    setCardSplit("");
                  }}
                >
                  {redeeming ? "Quitar premio" : "Usar premio: este producto gratis"}
                </Button>
              ) : (
                <p className="mt-1 text-xs text-ink">
                  {rewardName === undefined
                    ? "Para usarlo, deja en el ticket solo el producto gratis. Lo demás se cobra en otro ticket."
                    : `${rewardName} no entra en el premio.`}
                </p>
              )}
            </div>
          ) : null}
          <QrScannerModal
            open={scanOpen}
            onClose={() => setScanOpen(false)}
            onResult={(text) => {
              setScanOpen(false);
              void scanCard(text);
            }}
          />
          <ClaimCardModal
            token={claimToken}
            onClose={() => setClaimToken(null)}
            onClaimed={selectCard}
          />
          <CounterQrModal open={counterQrOpen} onClose={() => setCounterQrOpen(false)} />
              <NewCustomerModal
                open={newCustomerOpen}
                onClose={() => setNewCustomerOpen(false)}
                onCreated={(c) => {
                  setNewCustomerOpen(false);
                  setCustomerId(c.id);
                  setScanMsg(null);
                  setPickupName(c.name.slice(0, 40));
                  setShareCard(c);
                }}
              />
              <CardShareModal
                customer={shareCard}
                businessName={state.settings.businessName || "TomoMatcha"}
                onClose={() => setShareCard(null)}
              />
        </div>
      ) : null}

      {paysCash ? (
        <div>
          <p className="eyebrow">
            ¿Con cuánto paga?
            {activePayment === "mixto" ? ` · efectivo ${money(Math.max(0, cashDue), currency)}` : ""}
          </p>
          <div className="relative mt-2">
            <span
              aria-hidden
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg font-extrabold text-muted"
            >
              $
            </span>
            <Input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label="Con cuánto paga"
              placeholder="Con cuánto paga"
              value={cashReceived}
              onChange={(e) => {
                const text = numericText(e.target.value);
                if (text !== null) setCashReceived(text);
              }}
              className="h-14 rounded-2xl !pl-9 text-lg font-extrabold"
            />
          </div>
          {/* El cambio aparece en cuanto se escribe el monto. */}
          {cart.length && cashReceived !== "" ? (
            <div
              aria-live="polite"
              className={cx(
                "mt-2 flex items-center justify-between rounded-2xl border-2 px-5 py-3",
                cashOk ? "border-matcha-deep bg-matcha-mist" : "border-danger bg-danger/10",
              )}
            >
              <span className="text-sm font-extrabold text-ink">
                {cashOk ? "Cambio" : "Faltan"}
              </span>
              <span
                className={cx(
                  "display text-3xl tabular-nums",
                  cashOk ? "text-ink" : "text-danger",
                )}
              >
                {cashOk
                  ? money(change, currency)
                  : money(Math.round((cashDue - received) * 100) / 100, currency)}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      <button
        type="button"
        disabled={!canCharge}
        onClick={() => void handleCheckout()}
        className="focus-ring flex h-16 w-full items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-matcha-deep to-matcha text-lg font-extrabold text-paper shadow-pop transition hover:brightness-110 disabled:cursor-not-allowed disabled:from-line disabled:to-line disabled:text-muted disabled:shadow-none"
      >
        {busy ? "Cobrando…" : (
          <>
            Cobrar
            <span className="display text-2xl tabular-nums">{money(total, currency)}</span>
          </>
        )}
      </button>
      {cashClosedToday ? (
        <p className="text-center text-xs text-muted">
          La caja de hoy está cerrada. Un administrador debe reabrir el turno en
          Corte de caja.
        </p>
      ) : null}
    </div>
  );

  /* --------------------------------- Render --------------------------------- */

  if (!state.products.some((p) => p.active)) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Caja"
          title="Punto de venta"
          desc="Antes de cobrar hace falta tener productos activos en la carta."
        />
        <EmptyState
          emoji="🍵"
          title="La carta está vacía"
          desc={
            state.role === "admin"
              ? "Crea tus productos en el módulo de Productos, o carga el catálogo sugerido desde Ajustes."
              : "Pídele a un administrador que dé de alta los productos del menú."
          }
          action={
            state.role === "admin" ? (
              <Link
                href="/productos"
                className="focus-ring inline-flex items-center rounded-full bg-matcha-deep px-5 py-2.5 text-sm font-bold text-paper shadow-pop hover:bg-matcha"
              >
                Ir a Productos
              </Link>
            ) : null
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10 md:pb-0">
      <PageHeader
        eyebrow={cashClosedToday ? "Día cerrado" : "Caja abierta"}
        title="Punto de venta"
        desc="Fase 1: arma la orden y personaliza cada bebida. Fase 2: ticket final, descuento, propina y pago. Cada venta crea su comanda y descuenta los insumos de la receta."
        actions={
          state.todayShift || cashClosedToday ? (
            <div className="flex flex-wrap items-center gap-2">
              {!cashClosedToday ? (
                <ShiftChip onChange={() => setHandoverOpen(true)} />
              ) : null}
              <button
                type="button"
                onClick={() => setShiftCloseOpen(true)}
                className={cx(
                  "focus-ring inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold transition",
                  cashClosedToday
                    ? "bg-matcha-deep text-paper hover:bg-matcha"
                    : "text-muted hover:bg-cream hover:text-danger",
                )}
              >
                <span aria-hidden>{cashClosedToday ? "📊" : "🌙"}</span>
                {cashClosedToday ? "Resultados del día" : "Cerrar día"}
              </button>
              {/* En «Ticket y pago», debajo de turno y cierre: las dos formas
                  de partir un cobro. */}
              {phase === "cobro" && cart.length > 0 && !cashClosedToday ? (
                <div className="flex w-full flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSplitPayOpen(true)}
                    className={cx(
                      "focus-ring inline-flex items-center gap-2 rounded-full border-2 px-4 py-2 text-xs font-extrabold transition",
                      activePayment === "mixto"
                        ? "border-matcha-deep bg-matcha-deep text-paper"
                        : "border-line bg-white text-ink hover:border-matcha",
                    )}
                  >
                    <span aria-hidden>💵💳</span>
                    Dividir pago
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitBillOpen(true)}
                    className="focus-ring inline-flex items-center gap-2 rounded-full border-2 border-line bg-white px-4 py-2 text-xs font-extrabold text-ink transition hover:border-matcha"
                  >
                    <span aria-hidden>👥</span>
                    Dividir cuenta
                  </button>
                </div>
              ) : null}
            </div>
          ) : null
        }
      />

      <SplitPaymentModal
        open={splitPayOpen}
        total={total}
        initialCard={activePayment === "mixto" ? cardSplit : ""}
        onClose={() => setSplitPayOpen(false)}
        onApply={(card) => {
          setPayment("mixto");
          setCardSplit(String(card));
          // La parte en efectivo queda capturada justa para poder cobrar de
          // inmediato; si pagan con más, se cambia el monto y sale el cambio.
          setCashReceived(String(Math.round((total - card) * 100) / 100));
          setSplitPayOpen(false);
        }}
      />
      <SplitBillModal
        open={splitBillOpen}
        total={total}
        onClose={() => setSplitBillOpen(false)}
        onApply={(card, cash) => {
          if (card > 0 && cash > 0) {
            setPayment("mixto");
            setCardSplit(String(card));
          } else {
            setPayment(card > 0 ? "tarjeta" : "efectivo");
            setCardSplit("");
          }
          // Igual que en Dividir pago: el efectivo queda justo y se puede cobrar.
          setCashReceived(cash > 0 ? String(cash) : "");
          setSplitBillOpen(false);
        }}
      />

      {/* Turno: sin apertura no se vende; el cierre enseña los resultados. */}
      <ShiftCloseModal
        open={shiftCloseOpen}
        onClose={() => setShiftCloseOpen(false)}
      />
      <ShiftHandoverModal
        open={handoverOpen}
        onClose={() => setHandoverOpen(false)}
      />

      {cashClosedToday ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-amber/40 bg-amber/5">
          <div className="flex items-center gap-3">
            <span className="text-2xl" aria-hidden>
              🔒
            </span>
            <div>
              <p className="text-sm font-extrabold text-ink">
                Ventas en pausa: el corte de hoy ya se registró
              </p>
              <p className="mt-0.5 text-xs leading-5 text-muted">
                Para seguir cobrando hay que reabrir el turno desde Corte de caja.
              </p>
            </div>
          </div>
          {state.role === "admin" ? (
            <Link
              href="/corte"
              className="focus-ring rounded-full border border-amber/40 px-4 py-2 text-xs font-extrabold text-amber transition hover:bg-amber/10"
            >
              Ir a Corte de caja
            </Link>
          ) : null}
        </Card>
      ) : null}

      {/* ------------------------------ Fases ------------------------------- */}
      <nav
        aria-label="Fases del cobro"
        className="flex w-full max-w-xl items-center gap-1 rounded-full border border-line bg-white p-1.5 shadow-card"
      >
        {(
          [
            { id: "orden", n: 1, label: "Orden" },
            { id: "cobro", n: 2, label: "Ticket y pago" },
          ] as const
        ).map((step, i) => {
          const current = phase === step.id;
          const done = step.id === "orden" && phase === "cobro";
          const blocked = step.id === "cobro" && !cart.length;
          return (
            <div key={step.id} className="flex flex-1 items-center gap-1">
              {i > 0 ? (
                <span
                  aria-hidden
                  className={cx(
                    "h-0.5 w-6 shrink-0 rounded-full transition-colors",
                    phase === "cobro" ? "bg-matcha" : "bg-line",
                  )}
                />
              ) : null}
              <button
                type="button"
                onClick={() => !blocked && setPhase(step.id)}
                disabled={blocked}
                aria-current={current ? "step" : undefined}
                className={cx(
                  "focus-ring flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-extrabold transition disabled:cursor-not-allowed disabled:opacity-40",
                  current ? "bg-ink text-paper shadow-pop" : "text-ink hover:bg-cream",
                )}
              >
                <span
                  className={cx(
                    "flex h-6 w-6 items-center justify-center rounded-full text-[11px]",
                    current
                      ? "bg-matcha-light text-ink"
                      : done
                        ? "bg-matcha text-paper"
                        : "bg-cream text-muted",
                  )}
                >
                  {done ? "✓" : step.n}
                </span>
                {step.label}
              </button>
            </div>
          );
        })}
      </nav>

      {phase === "cobro" ? (
        /* ----------------------- Fase 2: ticket final y pago ----------------------- */
        <div className="animate-rise gap-6 space-y-6 md:grid md:grid-cols-[minmax(0,1fr)_minmax(360px,460px)] md:items-start md:space-y-0 motion-reduce:animate-none">
          {/* Recibo: papel blanco con borde de corte en zigzag abajo. */}
          <div className="min-w-0">
            <div
              className="overflow-hidden rounded-t-3xl bg-white shadow-lift transition-[height] duration-500 ease-out motion-reduce:transition-none"
              style={rowH !== null ? { height: rowH } : undefined}
            >
              <div ref={receiptTopRef} className="px-6 pt-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.25em] text-matcha-deep">
                      {state.settings.businessName}
                    </p>
                    <h2 className="display mt-1 text-3xl text-ink">Ticket final</h2>
                    <p className="mt-0.5 text-xs text-muted">
                      {new Date().toLocaleString("es-MX", {
                        timeZone: state.settings.timezone,
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}{" "}
                      · {SERVICE_META[serviceMode].emoji} {SERVICE_META[serviceMode].label}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPhase("orden")}
                    className="focus-ring shrink-0 rounded-full border border-line bg-white px-4 py-2 text-xs font-extrabold text-ink transition hover:border-matcha hover:text-matcha-deep"
                  >
                    ← Editar orden
                  </button>
                </div>
                <div className="mt-4 border-t-2 border-dashed border-line">
                  {cartList(false)}
                </div>
              </div>
              {/* Espaciador: empuja los totales abajo y crece con animación. */}
              <div
                aria-hidden
                className="transition-[height] duration-500 ease-out motion-reduce:transition-none"
                style={{ height: rowH !== null ? Math.max(rowH - receiptNatural, 0) : 0 }}
              />
              <div ref={receiptBottomRef} className="px-6 pb-4 pt-2">
                {ticketTotals}
                <p className="mt-5 text-center text-[10px] font-bold uppercase tracking-[0.3em] text-muted/70">
                  ¡Gracias por tu visita!
                </p>
              </div>
            </div>
            <div
              aria-hidden
              className="h-3 drop-shadow-[0_8px_8px_rgba(25,26,20,0.08)]"
              style={{
                background:
                  "linear-gradient(135deg, #fff 6px, transparent 0) 0 0 / 12px 12px repeat-x, linear-gradient(225deg, #fff 6px, transparent 0) 0 0 / 12px 12px repeat-x",
              }}
            />
          </div>
          <div
            className="overflow-hidden rounded-3xl border border-line bg-white shadow-card transition-[height] duration-500 ease-out motion-reduce:transition-none"
            style={rowH !== null ? { height: rowH + 12 } : undefined}
          >
            <div ref={payInnerRef} className="p-5 md:p-6">
              {payBody}
            </div>
          </div>
        </div>
      ) : (
        <>
      <div className="gap-5 md:grid md:grid-cols-[1fr_300px] xl:grid-cols-[1fr_360px]">
        {/* -------------------------------- Catálogo ------------------------------ */}
        <div className="min-w-0 space-y-4">
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar producto…"
            aria-label="Buscar producto"
            className="rounded-full px-5"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCategory("todos")}
              aria-pressed={activeCategory === "todos"}
              className={cx(
                "focus-ring rounded-full px-4 py-2 text-xs font-extrabold transition",
                activeCategory === "todos"
                  ? "bg-ink text-paper"
                  : "border border-line bg-white text-ink hover:border-matcha",
              )}
            >
              Todos
            </button>
            {visibleCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                aria-pressed={activeCategory === c.id}
                className={cx(
                  "focus-ring rounded-full px-4 py-2 text-xs font-extrabold transition",
                  activeCategory === c.id
                    ? "bg-ink text-paper"
                    : "border border-line bg-white text-ink hover:border-matcha",
                )}
              >
                {c.emoji} {c.label}
              </button>
            ))}
          </div>

          {visibleProducts.length ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] xl:grid-cols-[repeat(auto-fill,minmax(165px,1fr))]">
              {visibleProducts.map((p) => {
                // Cuántas piezas de este producto van ya en la orden.
                const inOrder = cart
                  .filter((l) => l.productId === p.id)
                  .reduce((n, l) => n + l.qty, 0);
                const custom = hasMods(p);
                return (
                  /*
                   * Todas las tarjetas miden lo mismo: el nombre reserva dos
                   * renglones. Son compactas a propósito: en el iPad cabían
                   * cuatro productos y había que bajar para casi todo. La
                   * descripción se lee al abrir el producto.
                   * Tocar la tarjeta de un producto personalizable abre su
                   * ventana (leche, dulzor, extras); los demás entran directo.
                   * El + del pie siempre agrega con lo normal, sin preguntar.
                   * Los personalizables llevan un punto naranja sobre la foto.
                   */
                  <div
                    key={p.id}
                    className={cx(
                      "card group relative flex h-full flex-col p-2.5 transition hover:-translate-y-0.5 hover:border-matcha hover:shadow-lift motion-reduce:transition-none motion-reduce:hover:translate-y-0",
                      inOrder > 0 && "border-matcha ring-2 ring-matcha/25",
                    )}
                  >
                    {inOrder > 0 ? (
                      <span className="pointer-events-none absolute -right-2 -top-2 z-10 flex h-7 min-w-7 items-center justify-center rounded-full bg-matcha-deep px-2 text-xs font-extrabold text-paper shadow-pop">
                        {inOrder}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => (custom ? openProduct(p) : quickAdd(p))}
                      aria-label={custom ? `Personalizar ${p.name}` : `Agregar ${p.name}`}
                      className="focus-ring flex flex-1 flex-col gap-2 rounded-xl2 text-left"
                    >
                      <span className="relative flex aspect-[2/1] w-full items-center justify-center overflow-hidden rounded-xl2 bg-gradient-to-br from-matcha-mist to-cream text-3xl">
                        <MediaImage
                          objectKey={p.imageKey}
                          alt=""
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
                          fallback={
                            <span
                              aria-hidden
                              className="transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none"
                            >
                              {p.emoji}
                            </span>
                          }
                        />
                        {p.popular ? (
                          <span
                            title="Popular"
                            className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-ink/85 text-[11px] leading-none text-paper"
                          >
                            <span aria-hidden>★</span>
                            <span className="sr-only">Popular</span>
                          </span>
                        ) : null}
                        {custom ? (
                          <span
                            title="Se puede personalizar"
                            className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full bg-amber ring-2 ring-white/80"
                          >
                            <span className="sr-only">Se puede personalizar</span>
                          </span>
                        ) : null}
                      </span>
                      <span className="min-h-[2.5rem] text-sm font-extrabold leading-5 text-ink line-clamp-2">
                        {p.name}
                      </span>
                    </button>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="display truncate text-lg text-matcha-deep">
                        {money(p.price, currency)}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => (custom ? openProduct(p) : quickAdd(p))}
                          aria-label={custom ? `Personalizar ${p.name}` : `Agregar ${p.name}`}
                          title={custom ? "Personalizar" : "Agregar"}
                          className="focus-ring flex h-8 w-8 items-center justify-center rounded-full bg-ink text-sm font-extrabold text-paper transition hover:bg-matcha-deep"
                        >
                          +
                        </button>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="rounded-xl2 border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
              Sin resultados. Prueba con otro nombre u otra categoría.
            </p>
          )}
        </div>

        {/* --------------------------- Ticket (escritorio) ------------------------- */}
        <div className="hidden self-start md:sticky md:top-24 md:block">
          <div className="scrollbar-slim max-h-[calc(100dvh-8rem)] overflow-y-auto rounded-3xl border border-line bg-white p-4 shadow-card">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="display text-2xl text-ink">Orden</h2>
              <div className="flex items-center gap-2">
                {cart.length ? (
                  <ConfirmButton
                    label="Vaciar"
                    confirmLabel="Sí, vaciar"
                    variant="ghost"
                    onConfirm={() => setCart([])}
                  />
                ) : null}
                <span className="rounded-full bg-matcha-mist px-2.5 py-1 text-[11px] font-extrabold text-matcha-deep">
                  {itemCount} {itemCount === 1 ? "artículo" : "artículos"}
                </span>
              </div>
            </div>
            {orderBody}
          </div>
        </div>
      </div>

      {/* ------------------------ Barra flotante (móvil) -------------------------- */}
      {itemCount > 0 ? (
        <button
          type="button"
          onClick={() => setMobileTicketOpen(true)}
          className="focus-ring animate-rise fixed inset-x-4 bottom-16 z-30 flex items-center justify-between gap-3 rounded-full bg-ink px-5 py-3.5 text-paper shadow-lift md:hidden"
        >
          <span className="text-sm font-extrabold">
            🧾 Orden · {itemCount} {itemCount === 1 ? "artículo" : "artículos"}
          </span>
          <span className="display text-lg">{money(subtotal, currency)}</span>
        </button>
      ) : null}

      <Modal
        open={mobileTicketOpen}
        onClose={() => setMobileTicketOpen(false)}
        title="Orden"
      >
        {orderBody}
      </Modal>
        </>
      )}

      {/* ------------------------ Modal de personalización ------------------------ */}
      <Modal
        open={!!draft && !!draftProduct}
        onClose={() => setDraft(null)}
        title={draftProduct ? `${draftProduct.emoji} ${draftProduct.name}` : ""}
      >
        {draft && draftProduct ? (
          <div className="space-y-3">
            {/* Misma estructura y orden que el menú original (cantidad, leche,
                dulzor, temperatura, extras, notas), rediseñada el 04/12: cada
                grupo en su tarjeta con lo elegido a la derecha del título,
                opciones más claras y el botón de agregar fijo abajo. */}
            <p className="-mt-3 text-sm text-muted">
              {money(draftProduct.price, currency)}
              {draftProduct.desc ? ` · ${draftProduct.desc}` : ""}
            </p>

            <OptionCard label="Cantidad">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted">¿Cuántos?</span>
                <div className="flex items-center gap-1 rounded-full bg-cream p-1">
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, qty: Math.max(1, draft.qty - 1) })}
                    disabled={draft.qty <= 1}
                    aria-label="Restar una unidad"
                    className="focus-ring h-9 w-9 rounded-full bg-white text-lg font-extrabold text-ink shadow-sm disabled:opacity-35"
                  >
                    −
                  </button>
                  <span className="display w-9 text-center text-xl text-ink">{draft.qty}</span>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, qty: Math.min(99, draft.qty + 1) })}
                    disabled={draft.qty >= 99}
                    aria-label="Sumar una unidad"
                    className="focus-ring h-9 w-9 rounded-full bg-white text-lg font-extrabold text-ink shadow-sm disabled:opacity-35"
                  >
                    +
                  </button>
                </div>
              </div>
            </OptionCard>

            {draftProduct.mods.milk ? (
              <OptionCard label="Leche" value={state.milks.find((m) => m.id === draft.milkId)?.name}>
                {availableMilks.length ? (
                  <div className="flex flex-wrap gap-2">
                    {availableMilks.map((m) => (
                      <Pill key={m.id} on={draft.milkId === m.id} onClick={() => setDraft({ ...draft, milkId: m.id })}>
                        {m.name}
                        {m.surcharge > 0 ? <span className="ml-1 font-semibold opacity-75">+{money(m.surcharge, currency)}</span> : null}
                      </Pill>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted">No hay leches activas en la carta.</p>
                )}
              </OptionCard>
            ) : null}

            {draftProduct.mods.sweetness ? (
              <OptionCard label="Dulzor" value={draft.sweetness !== undefined ? sweetnessLabel(draft.sweetness) : undefined}>
                <div className="flex flex-wrap gap-2">
                  {SWEETNESS_STEPS.map((s) => (
                    <Pill key={s} on={draft.sweetness === s} onClick={() => setDraft({ ...draft, sweetness: s })}>
                      {sweetnessLabel(s)}
                    </Pill>
                  ))}
                </div>
              </OptionCard>
            ) : null}

            {draftProduct.mods.temperature ? (
              <OptionCard label="Temperatura" value={draft.temperature ? TEMP_LABEL[draft.temperature] : undefined}>
                <div className="flex flex-wrap gap-2">
                  {(["caliente", "frio"] as Temperature[]).map((t) => (
                    <Pill key={t} on={draft.temperature === t} onClick={() => setDraft({ ...draft, temperature: t })}>
                      {TEMP_LABEL[t]} {TEMP_EMOJI[t]}
                    </Pill>
                  ))}
                </div>
              </OptionCard>
            ) : null}

            {draftProduct.mods.extras && availableExtras.length ? (
              <OptionCard
                label="Extras"
                value={draft.extraIds.length ? `${draft.extraIds.length} elegido${draft.extraIds.length === 1 ? "" : "s"}` : "Opcional"}
                flush
              >
                <ul className="divide-y divide-line">
                  {availableExtras.map((e) => {
                    const units = draft.extraIds.filter((id) => id === e.id).length;
                    const on = units > 0;
                    // Solo se repite lo que gasta un insumo (gramos, porciones).
                    // Un cambio de matcha no se pide «dos veces».
                    const canRepeat = on && e.recipe.length > 0;
                    return (
                      <li
                        key={e.id}
                        className={cx("flex items-center transition", on ? "bg-matcha-mist/70" : "hover:bg-cream/50")}
                      >
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() =>
                            setDraft({
                              ...draft,
                              extraIds: on ? draft.extraIds.filter((id) => id !== e.id) : [...draft.extraIds, e.id],
                            })
                          }
                          className="focus-ring flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left"
                        >
                          <span
                            aria-hidden
                            className={cx(
                              "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 text-[11px] font-extrabold transition",
                              on ? "border-matcha-deep bg-matcha-deep text-paper" : "border-line bg-white",
                            )}
                          >
                            {on ? "✓" : ""}
                          </span>
                          <span className="min-w-0 flex-1 break-words text-sm font-bold text-ink">{e.name}</span>
                          <span className={cx("shrink-0 text-xs font-extrabold", on ? "text-matcha-deep" : "text-muted")}>
                            +{money(e.price * Math.max(units, 1), currency)}
                          </span>
                        </button>
                        {canRepeat ? (
                          <div className="mr-3 flex shrink-0 items-center gap-1 rounded-full bg-cream p-1">
                            <button
                              type="button"
                              onClick={() => {
                                const at = draft.extraIds.lastIndexOf(e.id);
                                setDraft({ ...draft, extraIds: draft.extraIds.filter((_, i) => i !== at) });
                              }}
                              aria-label={`Quitar uno de ${e.name}`}
                              className="focus-ring h-9 w-9 rounded-full bg-white text-lg font-extrabold text-ink shadow-sm"
                            >
                              −
                            </button>
                            <span className="display w-7 text-center text-lg text-ink" aria-live="polite">{units}</span>
                            <button
                              type="button"
                              onClick={() => setDraft({ ...draft, extraIds: [...draft.extraIds, e.id] })}
                              disabled={units >= EXTRA_MAX_UNITS}
                              aria-label={`Agregar otro de ${e.name}`}
                              className="focus-ring h-9 w-9 rounded-full bg-white text-lg font-extrabold text-ink shadow-sm disabled:opacity-35"
                            >
                              +
                            </button>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </OptionCard>
            ) : null}

            <OptionCard label="Notas para barra" value="Opcional">
              <Input
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                placeholder="Ej. sin popote, nombre para el vaso…"
                aria-label="Notas para barra"
                maxLength={200}
                className="rounded-full"
              />
            </OptionCard>

            <div className="sticky -bottom-6 -mx-6 -mb-6 border-t border-line bg-paper px-6 pb-6 pt-3">
              <Button variant="matcha" size="lg" className="w-full" onClick={confirmDraft}>
                {draft.lineKey ? "Guardar" : "Agregar"}
                {draft.qty > 1 ? ` ${draft.qty}` : ""} · {money(draftUnit * draft.qty, currency)}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* ----------------------------- Modal de éxito ----------------------------- */}
      <Modal
        open={!!success}
        onClose={() => setSuccess(null)}
        title="Cobro completado"
      >
        {success ? (
          <div className="text-center">
            <span className="text-5xl" aria-hidden>
              🎉
            </span>
            <p className="display mt-4 text-2xl text-ink">
              Venta #{success.folio} registrada
            </p>
            <p className="display mt-2 text-3xl text-matcha-deep">
              {money(success.total, currency)}
            </p>
            {/* El cambio se entrega después de cobrar: tiene que seguir a la vista. */}
            {success.change !== null ? (
              <div className="mt-4 rounded-2xl border-2 border-matcha-deep bg-matcha-mist px-5 py-4">
                <p className="text-sm font-extrabold text-ink">
                  {success.change > 0 ? "Entrega de cambio" : "Pago justo, sin cambio"}
                </p>
                {success.change > 0 ? (
                  <>
                    <p className="display mt-1 text-5xl tabular-nums text-ink">
                      {money(success.change, currency)}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      Pagó con {money(success.received, currency)} en efectivo
                    </p>
                  </>
                ) : null}
              </div>
            ) : null}
            {/* Botones grandes para seguir rápido: «Nueva venta» es lo más
                común, así que va primero, relleno y con el foco listo para
                Enter. */}
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                autoFocus
                onClick={() => setSuccess(null)}
                className="focus-ring flex h-20 flex-col items-center justify-center gap-1 rounded-2xl bg-gradient-to-r from-matcha-deep to-matcha text-lg font-extrabold text-paper shadow-pop transition hover:brightness-110 active:scale-[0.98] motion-reduce:transition-none"
              >
                <span aria-hidden className="text-2xl leading-none">
                  ＋
                </span>
                Nueva venta
              </button>
              <Link
                href="/comandas"
                onClick={() => notify("Comanda enviada a barra")}
                className="focus-ring flex h-20 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-line bg-white text-lg font-extrabold text-ink transition hover:border-matcha active:scale-[0.98] motion-reduce:transition-none"
              >
                <span aria-hidden className="text-2xl leading-none">
                  🧾
                </span>
                Ver comanda
              </Link>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

/* ------------------------------ Dividir el cobro ----------------------------- */

/**
 * Pago dividido: el cliente paga una parte con tarjeta y el resto en
 * efectivo. Se escribe sólo la parte con tarjeta (es la que se teclea en la
 * terminal); el efectivo se calcula y después se captura con cuánto paga.
 */
function SplitPaymentModal({
  open,
  total,
  initialCard,
  onClose,
  onApply,
}: {
  open: boolean;
  total: number;
  initialCard: string;
  onClose: () => void;
  onApply: (card: number) => void;
}) {
  const { currency } = useStore();
  const [card, setCard] = useState(initialCard);
  const [seenOpen, setSeenOpen] = useState(false);
  // Al abrir, parte de lo que ya estaba elegido.
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) setCard(initialCard);
  }

  const cardNum = Math.round((Number(card) || 0) * 100) / 100;
  const cash = Math.round((total - cardNum) * 100) / 100;
  const valid = cardNum > 0 && cardNum < total;

  return (
    <Modal open={open} onClose={onClose} title="Dividir pago">
      <div className="space-y-4">
        <p className="text-sm leading-6 text-muted">
          Para cuando el cliente paga una parte con tarjeta y el resto en efectivo.
          Total del ticket: <strong className="text-ink">{money(total, currency)}</strong>.
        </p>
        <label className="block">
          <span className="eyebrow">💳 Con tarjeta</span>
          <div className="relative mt-2">
            <span
              aria-hidden
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg font-extrabold text-muted"
            >
              $
            </span>
            <Input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              autoFocus
              aria-label="Parte con tarjeta"
              placeholder="Cuánto va con tarjeta"
              value={card}
              onChange={(e) => {
                const text = numericText(e.target.value);
                if (text !== null) setCard(text);
              }}
              className="h-14 rounded-2xl !pl-9 text-lg font-extrabold"
            />
          </div>
        </label>
        <div
          className={cx(
            "flex items-center justify-between rounded-2xl border-2 px-5 py-3",
            card === "" ? "border-dashed border-line" : valid ? "border-matcha-deep bg-matcha-mist" : "border-danger bg-danger/10",
          )}
        >
          <span className="text-sm font-extrabold text-ink">💵 En efectivo</span>
          <span className={cx("display text-3xl tabular-nums", card !== "" && !valid && "text-danger")}>
            {card === "" ? "—" : money(Math.max(0, cash), currency)}
          </span>
        </div>
        {card !== "" && !valid ? (
          <p className="text-xs font-bold text-danger">
            La parte con tarjeta debe ser mayor a $0 y menor que el total. Si pagan todo con
            tarjeta, elige Tarjeta en el método de pago.
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!valid} onClick={() => onApply(cardNum)}>
            Aplicar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Dividir la cuenta entre N personas: reparte el total en partes iguales (los
 * centavos que sobran van a la primera) y cada quien dice si paga en efectivo
 * o con tarjeta. Al aplicar, el ticket queda en Efectivo, Tarjeta o, si hubo
 * de los dos, en pago dividido con la suma de cada lado. Sigue siendo un solo
 * ticket: la división es del pago, no de la venta.
 */
function SplitBillModal({
  open,
  total,
  onClose,
  onApply,
}: {
  open: boolean;
  total: number;
  onClose: () => void;
  onApply: (card: number, cash: number) => void;
}) {
  const { currency } = useStore();
  const [people, setPeople] = useState(2);
  const [methods, setMethods] = useState<("efectivo" | "tarjeta")[]>(["efectivo", "efectivo"]);
  const [seenOpen, setSeenOpen] = useState(false);
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) {
      setPeople(2);
      setMethods(["efectivo", "efectivo"]);
    }
  }

  const cents = Math.round(total * 100);
  const base = Math.floor(cents / people);
  const extra = cents - base * people;
  const shares = Array.from({ length: people }, (_, i) => (base + (i < extra ? 1 : 0)) / 100);
  const card = Math.round(shares.reduce((s, v, i) => s + (methods[i] === "tarjeta" ? v : 0), 0) * 100) / 100;
  const cash = Math.round((total - card) * 100) / 100;

  const setCount = (n: number) => {
    const next = Math.max(2, Math.min(20, n));
    setPeople(next);
    setMethods((m) => Array.from({ length: next }, (_, i) => m[i] ?? "efectivo"));
  };

  return (
    <Modal open={open} onClose={onClose} title="Dividir cuenta">
      <div className="space-y-4">
        <p className="text-sm leading-6 text-muted">
          Reparte <strong className="text-ink">{money(total, currency)}</strong> en partes
          iguales y marca cómo paga cada quien.
        </p>
        <div className="flex items-center justify-between rounded-2xl border border-line bg-white px-4 py-3">
          <span className="text-sm font-extrabold text-ink">👥 Personas</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Una persona menos"
              onClick={() => setCount(people - 1)}
              disabled={people <= 2}
              className="focus-ring h-10 w-10 rounded-full border-2 border-line text-lg font-extrabold text-ink disabled:opacity-40"
            >
              −
            </button>
            <span className="display w-8 text-center text-2xl tabular-nums">{people}</span>
            <button
              type="button"
              aria-label="Una persona más"
              onClick={() => setCount(people + 1)}
              disabled={people >= 20}
              className="focus-ring h-10 w-10 rounded-full border-2 border-line text-lg font-extrabold text-ink disabled:opacity-40"
            >
              +
            </button>
          </div>
        </div>
        <ul className="max-h-72 space-y-2 overflow-y-auto">
          {shares.map((amount, i) => (
            <li
              key={i}
              className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-2.5"
            >
              <span className="text-sm text-ink">
                Persona {i + 1} ·{" "}
                <strong className="tabular-nums">{money(amount, currency)}</strong>
              </span>
              <div className="flex gap-1">
                {(["efectivo", "tarjeta"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={methods[i] === m}
                    onClick={() =>
                      setMethods((prev) => prev.map((v, j) => (j === i ? m : v)))
                    }
                    className={cx(
                      "focus-ring rounded-full px-3 py-1.5 text-xs font-extrabold transition",
                      methods[i] === m ? "bg-matcha-deep text-paper" : "bg-cream text-muted hover:text-ink",
                    )}
                  >
                    {m === "efectivo" ? "💵 Efectivo" : "💳 Tarjeta"}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <div className="rounded-2xl bg-matcha-mist px-4 py-3 text-sm tabular-nums text-ink">
          💳 Tarjeta <strong>{money(card, currency)}</strong> · 💵 Efectivo{" "}
          <strong>{money(cash, currency)}</strong>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={() => onApply(card, cash)}>Aplicar</Button>
        </div>
      </div>
    </Modal>
  );
}
