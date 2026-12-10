"use client";

import React, { useEffect, useRef, useState } from "react";
import { Cloud, Eraser, PenTool } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { isStorageUri, sbCreateSignedUrl } from "@/lib/data/supabase-adapter";

interface SignaturePadProps {
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  disabled?: boolean;
}

export function SignaturePad({ value, onChange, disabled }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setHasStroke(Boolean(value));

    if (!value) {
      setPreviewSrc(null);
      return;
    }

    if (isStorageUri(value)) {
      void sbCreateSignedUrl(value).then((res) => {
        if (active && res.ok && res.url) {
          setPreviewSrc(res.url);
        }
      });
    } else {
      setPreviewSrc(value);
    }

    return () => {
      active = false;
    };
  }, [value]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getCoords(e);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    setDrawing(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing || disabled) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasStroke(true);
  };

  const handlePointerUp = () => {
    if (!drawing) return;
    setDrawing(false);
    const canvas = canvasRef.current;
    if (canvas) {
      onChange(canvas.toDataURL("image/png"));
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasStroke(false);
    setPreviewSrc(null);
    onChange(null);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
          <PenTool className="h-3.5 w-3.5 text-blue-700" /> Firma Digital (Táctil / Mouse)
        </span>
        {!disabled && (
          <Button size="sm" variant="ghost" onClick={handleClear}>
            <Eraser className="h-3.5 w-3.5" /> Limpiar
          </Button>
        )}
      </div>

      {previewSrc && !drawing && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewSrc}
            alt="Firma digital registrada"
            className="mx-auto h-20 object-contain"
          />
          <p className="mt-1 flex items-center justify-center gap-1 text-center text-[11px] text-emerald-800">
            {isStorageUri(value) && <Cloud className="h-3 w-3" />}
            {isStorageUri(value)
              ? "Firma PNG guardada en Supabase Storage privado."
              : "Firma lista para guardar."}
            {!disabled && " Puedes volver a firmar abajo o limpiar."}
          </p>
        </div>
      )}

      {!disabled && (
        <div className="relative overflow-hidden rounded-lg border-2 border-dashed border-slate-300 bg-white">
          <canvas
            ref={canvasRef}
            width={520}
            height={140}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="h-32 w-full touch-none cursor-crosshair"
          />
          {!hasStroke && (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
              Firma aquí con el dedo o el cursor
            </span>
          )}
        </div>
      )}
    </div>
  );
}
