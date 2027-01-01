"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";

export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
}: {
  open: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let controls: { stop: () => void } | null = null;
    let stream: MediaStream | null = null;

    const cleanup = () => {
      try {
        controls?.stop();
      } catch {
        // ignore
      }
      if (stream) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        stream = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const start = async () => {
      setError(null);
      setStarting(true);

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setError("Camera access requires HTTPS and a supported mobile browser.");
        setStarting(false);
        return;
      }

      try {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] =
          await Promise.all([
            import("@zxing/browser"),
            import("@zxing/library"),
          ]);

        if (cancelled) return;

        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.EAN_13,
          BarcodeFormat.EAN_8,
          BarcodeFormat.UPC_A,
          BarcodeFormat.UPC_E,
          BarcodeFormat.CODE_128,
        ]);

        const reader = new BrowserMultiFormatReader(hints, {
          delayBetweenScanAttempts: 180,
        });

        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled || !videoRef.current) {
          cleanup();
          return;
        }

        setStarting(false);
        let found = false;

        controls = await reader.decodeFromStream(
          stream,
          videoRef.current,
          (result) => {
            if (found || cancelled || !result) return;
            const text = result.getText()?.trim();
            if (text && /^\d{8,14}$/.test(text)) {
              found = true;
              cleanup();
              onDetected(text);
            }
          },
        );
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.name === "NotAllowedError"
            ? "Camera permission denied. Allow camera access in Safari/Browser settings."
            : err instanceof Error
              ? err.message
              : "Could not start camera.";
        setError(msg);
        setStarting(false);
      }
    };

    void start();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      cancelled = true;
      document.removeEventListener("keydown", onKeyDown);
      cleanup();
    };
  }, [open, onClose, onDetected]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan food barcode"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-popover w-full max-w-[400px] overflow-hidden rounded-[10px] p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-[14px] font-medium text-[var(--ink-primary)]">
            <Camera className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.7} />
            <span>Scan barcode</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-line)] bg-[var(--bg-cream)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.8} />
          </button>
        </div>

        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[5px] bg-black">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="h-full w-full object-cover"
          />

          {/* Viewfinder guide */}
          {!error && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative h-28 w-56 rounded-[5px] border-2 border-white/75 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]">
                <span className="absolute inset-x-3 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-[#3dd6c8] opacity-85" />
              </div>
            </div>
          )}

          {starting && !error && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-[12px] text-white/80">
              Starting camera…
            </div>
          )}

          {error && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/85 p-5 text-center text-[13px] text-[var(--accent-danger)]">
              {error}
            </div>
          )}
        </div>

        <div className="mt-3 text-center text-[12px] text-[var(--ink-muted)]">
          Point your camera at a product barcode (EAN / UPC)
        </div>
      </div>
    </div>
  );
}
