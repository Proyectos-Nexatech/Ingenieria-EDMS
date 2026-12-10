"use client";

import React from "react";
import { X } from "lucide-react";
import type { ControlSystem, DocRevision, DocStatus, EngineeringDiscipline, EpcPhase } from "@/lib/types/edms";
import { cn } from "@/lib/utils";

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-slate-200 bg-white shadow-xs",
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 border-b border-slate-100 px-4 py-3.5 sm:px-5",
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardContent({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("p-4 sm:p-5", className)}>{children}</div>;
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger" | "success";
  size?: "sm" | "md" | "lg";
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonProps) {
  const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
    primary: "bg-blue-700 text-white hover:bg-blue-800 border-transparent shadow-xs",
    secondary: "bg-slate-900 text-white hover:bg-slate-800 border-transparent",
    outline: "bg-white text-slate-700 border-slate-300 hover:bg-slate-50",
    ghost: "bg-transparent text-slate-600 border-transparent hover:bg-slate-100 hover:text-slate-900",
    danger: "bg-red-600 text-white hover:bg-red-700 border-transparent",
    success: "bg-emerald-600 text-white hover:bg-emerald-700 border-transparent",
  };
  const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
    sm: "h-8 px-2.5 text-xs gap-1.5",
    md: "h-9 px-3.5 text-sm gap-2",
    lg: "h-11 px-5 text-sm gap-2",
  };
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center rounded-lg border font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-100 disabled:text-slate-500",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-100 disabled:text-slate-500",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-100 disabled:text-slate-500",
        className
      )}
      {...props}
    />
  );
}

export function Badge({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        className
      )}
    >
      {children}
    </span>
  );
}

export function RevisionBadge({ revision }: { revision: DocRevision }) {
  const styles: Record<DocRevision, string> = {
    "Rev. A": "bg-slate-100 text-slate-700 border-slate-300",
    "Rev. B IFA": "bg-amber-50 text-amber-800 border-amber-300",
    "Rev. 0 AFC": "bg-blue-50 text-blue-800 border-blue-300",
    "As-Built": "bg-emerald-50 text-emerald-800 border-emerald-300",
  };
  return <Badge className={cn("font-mono", styles[revision])}>{revision}</Badge>;
}

export function SystemBadge({ system }: { system: ControlSystem }) {
  const styles: Record<ControlSystem, string> = {
    BPCS: "bg-sky-50 text-sky-800 border-sky-300",
    SIS: "bg-red-50 text-red-800 border-red-300 font-semibold",
    "F&G": "bg-orange-50 text-orange-800 border-orange-300",
    MEC: "bg-slate-100 text-slate-700 border-slate-300",
  };
  return <Badge className={cn("font-mono", styles[system])}>{system}</Badge>;
}

export function PhaseBadge({ phase }: { phase: EpcPhase }) {
  const styles: Record<EpcPhase, string> = {
    Conceptual: "bg-indigo-50 text-indigo-700 border-indigo-200",
    Básica: "bg-cyan-50 text-cyan-800 border-cyan-200",
    Detalle: "bg-blue-50 text-blue-800 border-blue-200",
    Comisionamiento: "bg-emerald-50 text-emerald-800 border-emerald-200",
  };
  return <Badge className={styles[phase]}>{phase}</Badge>;
}

export function StatusBadge({ status }: { status: DocStatus }) {
  const styles: Record<DocStatus, string> = {
    Borrador: "bg-slate-100 text-slate-600 border-slate-200",
    "En Revisión": "bg-violet-50 text-violet-700 border-violet-200",
    "Emitido IFR": "bg-amber-50 text-amber-800 border-amber-200",
    "Aprobado con Comentarios": "bg-yellow-50 text-yellow-800 border-yellow-300",
    "Aprobado AFC": "bg-blue-50 text-blue-800 border-blue-200",
    "As-Built": "bg-emerald-50 text-emerald-800 border-emerald-200",
  };
  return <Badge className={styles[status]}>{status}</Badge>;
}

export function DisciplineBadge({ discipline }: { discipline: EngineeringDiscipline }) {
  const styles: Record<EngineeringDiscipline, string> = {
    Procesos: "bg-teal-50 text-teal-800 border-teal-200",
    Mecánica: "bg-zinc-100 text-zinc-800 border-zinc-300",
    Eléctrica: "bg-yellow-50 text-yellow-800 border-yellow-300",
    Tuberías: "bg-orange-50 text-orange-800 border-orange-200",
    Civil: "bg-stone-100 text-stone-800 border-stone-300",
    "Instrumentación y Control": "bg-blue-50 text-blue-800 border-blue-200",
    "Seguridad Funcional": "bg-rose-50 text-rose-800 border-rose-200",
  };
  return <Badge className={styles[discipline]}>{discipline}</Badge>;
}

export function FeedbackBanner({
  feedback,
  onClose,
}: {
  feedback: { ok: boolean; message: string } | null;
  onClose: () => void;
}) {
  if (!feedback) return null;
  return (
    <div
      role="status"
      className={cn(
        "flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm shadow-xs",
        feedback.ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
          : "border-red-200 bg-red-50 text-red-900"
      )}
    >
      <span>{feedback.message}</span>
      <button
        type="button"
        onClick={onClose}
        className="rounded p-0.5 hover:bg-black/5 cursor-pointer"
        aria-label="Cerrar notificación"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = "max-w-2xl",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-xs sm:p-4">
      <div
        className={cn(
          "flex max-h-[92vh] w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl",
          maxWidth
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}
