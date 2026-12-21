"use client";

/* ============================================================================
 * Lector de QR con la cámara del equipo.
 *
 * Existe para que en la caja se elija al cliente de lealtad escaneando su
 * tarjeta digital en lugar de buscarlo en una lista larga en horas pico. Se
 * decodifica con jsQR sobre cuadros del video, y no con BarcodeDetector,
 * porque Safari en iPad (donde cobra TomoMatcha) no trae BarcodeDetector.
 * La cámara se apaga en cuanto se lee un código o se cierra la ventana.
 * ========================================================================== */

import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";
import { Button, Modal } from "@/components/ui";

/** Saca el token de la tarjeta de lo que trae el QR (URL /tarjeta/<token> o el token solo). */
export function cardTokenFromQr(text: string): string | null {
  const limpio = text.trim();
  const m = limpio.match(/\/tarjeta\/([^/?#\s]+)/);
  if (m) return decodeURIComponent(m[1]);
  return /^[A-Za-z0-9_-]{6,}$/.test(limpio) ? limpio : null;
}

export function QrScannerModal({
  open,
  onClose,
  onResult,
  title = "Escanear tarjeta",
}: {
  open: boolean;
  onClose: () => void;
  onResult: (text: string) => void;
  title?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const resultRef = useRef(onResult);
  resultRef.current = onResult;

  useEffect(() => {
    if (!open) return;
    setError(null);
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;
    let last = 0;

    const stop = () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
    };

    const tick = (now: number) => {
      if (stopped) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      // Unas 7 lecturas por segundo bastan y no calientan el iPad.
      if (video && canvas && video.readyState >= 2 && now - last > 140) {
        last = now;
        const w = video.videoWidth;
        const h = video.videoHeight;
        if (w && h) {
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, w, h);
            const img = ctx.getImageData(0, 0, w, h);
            const code = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" });
            if (code?.data) {
              stop();
              resultRef.current(code.data);
              return;
            }
          }
        }
      }
      frame = requestAnimationFrame(tick);
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Este equipo o navegador no permite usar la cámara.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        frame = requestAnimationFrame(tick);
      } catch (e) {
        const name = e instanceof DOMException ? e.name : "";
        setError(
          name === "NotAllowedError"
            ? "No se dio permiso para usar la cámara. Actívalo en los ajustes del navegador y vuelve a intentar."
            : "No se pudo abrir la cámara. Revisa que ninguna otra app la esté usando.",
        );
      }
    })();

    return stop;
  }, [open]);

  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="space-y-3">
        {error ? (
          <p className="rounded-xl2 bg-danger/10 p-4 text-sm font-bold text-danger">{error}</p>
        ) : (
          <>
            <div className="relative overflow-hidden rounded-xl2 bg-ink">
              <video
                ref={videoRef}
                className="aspect-square w-full object-cover"
                playsInline
                muted
              />
              <div className="pointer-events-none absolute inset-[18%] rounded-xl2 border-4 border-paper/80" />
            </div>
            <p className="text-center text-sm text-muted">
              Pide al cliente que abra su tarjeta y acerca el código al recuadro.
            </p>
          </>
        )}
        <canvas ref={canvasRef} className="hidden" />
        <Button variant="ghost" className="w-full" onClick={onClose}>
          Cancelar
        </Button>
      </div>
    </Modal>
  );
}
