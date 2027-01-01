"use client";

/* ============================================================================
 * Alta de cliente en la caja y entrega de su tarjeta.
 *
 * Existe porque en mostrador el flujo real es «¿ya tienes cuenta? no, te creo
 * una» con el cliente enfrente y la venta a medio armar: se registra con
 * nombre y teléfono, queda puesto en esa misma venta y en ese momento se le
 * entrega la tarjeta. La tarjeta llega por dos caminos que no cuestan nada:
 * un QR grande en la pantalla que el cliente escanea con su celular, y un
 * mensaje de WhatsApp ya escrito a su número. No se usa correo porque pide un
 * servicio de envío aparte y en mostrador casi nadie da el suyo.
 * ========================================================================== */

import { useEffect, useState } from "react";
import { claimCard, registerCustomerAtCheckout } from "@/lib/actions";
import { useStore } from "@/lib/store";
import { Button, Field, Input, Modal, QrCode } from "@/components/ui";

/** Número para wa.me: solo dígitos, con 52 al frente si es un celular de 10. */
export function whatsappNumber(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.length === 10 ? `52${d}` : d;
}

export function cardUrl(origin: string, token: string): string {
  return `${origin}/tarjeta/${token}`;
}

export function NewCustomerModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (c: { id: string; name: string; phone: string; cardToken: string }) => void;
}) {
  const { submit, busy } = useStore();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  useEffect(() => {
    if (open) {
      setName("");
      setPhone("");
    }
  }, [open]);

  const save = async () => {
    const res = await submit(
      () => registerCustomerAtCheckout({ name, phone }),
      { title: "Cliente registrado", detail: name.trim() },
    );
    if (res) onCreated({ id: res.id, name: name.trim(), phone, cardToken: res.cardToken });
  };

  return (
    <Modal open={open} onClose={onClose} title="Nuevo cliente">
      <div className="space-y-4">
        <Field label="Nombre">
          <Input
            autoFocus
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Pepe Martínez"
          />
        </Field>
        <Field label="Teléfono (WhatsApp)" hint="Por aquí le llega su tarjeta.">
          <Input
            type="tel"
            inputMode="tel"
            maxLength={40}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="10 dígitos"
          />
        </Field>
        <p className="text-xs text-muted">
          Al guardar, el cliente queda puesto en esta venta y suma su sello al cobrar.
        </p>
        <div className="flex gap-2">
          <Button variant="ghost" className="flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="matcha"
            className="flex-1"
            disabled={busy || !name.trim() || phone.replace(/\D/g, "").length < 10}
            onClick={save}
          >
            Guardar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** Primera vez que se escanea una tarjeta: el nombre es opcional y sale en ella. */
export function ClaimCardModal({
  token,
  onClose,
  onClaimed,
}: {
  token: string | null;
  onClose: () => void;
  onClaimed: (id: string, name: string) => void;
}) {
  const { submit, busy } = useStore();
  const [name, setName] = useState("");

  useEffect(() => {
    if (token) setName("");
  }, [token]);

  const save = async () => {
    if (!token) return;
    const res = await submit(() => claimCard(token, name.trim() || undefined), {
      title: "Tarjeta registrada",
      detail: "El sello se suma al cobrar.",
    });
    if (res) onClaimed(res.id, name.trim());
  };

  return (
    <Modal open={token !== null} onClose={onClose} title="Tarjeta nueva">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Nombre (opcional)" hint="Sale en su tarjeta. Si no lo da, déjalo vacío.">
          <Input
            autoFocus
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Mariana"
          />
        </Field>
        <Button type="submit" variant="matcha" className="w-full" disabled={busy}>
          Registrar tarjeta
        </Button>
      </form>
    </Modal>
  );
}

/**
 * El código del mostrador: el cliente lo escanea y agrega su tarjeta solo, sin
 * dar datos. Es el mismo para todos, así que también se puede imprimir.
 */
export function CounterQrModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  return (
    <Modal open={open} onClose={onClose} title="Agregar tarjeta">
      <div className="flex flex-col items-center space-y-4 text-center">
        {origin ? (
          <QrCode
            value={`${origin}/tarjeta/nueva`}
            alt="Código QR para agregar la tarjeta de sellos"
            className="w-60 max-w-full"
          />
        ) : null}
        <p className="text-sm text-muted">
          El cliente lo escanea con la cámara de su celular y agrega su tarjeta. Después toca
          «📷 Escanear» y lee la tarjeta para darle su sello.
        </p>
        <Button variant="ghost" className="w-full" onClick={onClose}>
          Listo
        </Button>
      </div>
    </Modal>
  );
}

export function CardShareModal({
  customer,
  businessName,
  onClose,
}: {
  customer: { name: string; phone: string; cardToken: string } | null;
  businessName: string;
  onClose: () => void;
}) {
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  if (!customer || !origin) return null;
  const url = cardUrl(origin, customer.cardToken);
  const firstName = customer.name.trim().split(/\s+/)[0] ?? customer.name;
  const text = `Hola ${firstName}, esta es tu tarjeta de lealtad de ${businessName}: ${url}\nMuéstrala en la caja en cada visita para juntar tus sellos.`;
  const wa = `https://wa.me/${whatsappNumber(customer.phone)}?text=${encodeURIComponent(text)}`;

  return (
    <Modal open onClose={onClose} title={`Tarjeta de ${firstName}`}>
      <div className="flex flex-col items-center space-y-4 text-center">
        <QrCode value={url} alt={`Código QR de la tarjeta de ${firstName}`} className="w-60 max-w-full" />
        <p className="text-sm text-muted">
          Pídele que lo escanee con la cámara de su celular para abrir su tarjeta y guardarla.
        </p>
        <a
          href={wa}
          target="_blank"
          rel="noopener noreferrer"
          className="focus-ring inline-flex w-full items-center justify-center gap-2 rounded-full bg-matcha-deep px-5 py-2.5 text-sm font-bold text-paper"
        >
          💬 Enviar por WhatsApp
        </a>
        <Button variant="ghost" className="w-full" onClick={onClose}>
          Listo
        </Button>
      </div>
    </Modal>
  );
}
