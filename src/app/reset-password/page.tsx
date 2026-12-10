"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, ArrowLeft, CheckCircle2, KeyRound, Lock } from "lucide-react";
import { Button, Card, CardContent, Input } from "@/components/ui/primitives";
import { getSupabaseClient } from "@/lib/data/supabase-adapter";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [ready, setReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setReady(true);
      return;
    }

    // Supabase procesa automáticamente el hash/code de recuperación en la URL
    void client.auth.getSession().then(() => {
      setReady(true);
    });

    const { data: sub } = client.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") {
        setReady(true);
      }
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError("La nueva contraseña debe tener al menos 6 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setError("Supabase no está activo en este entorno.");
      return;
    }

    setSubmitting(true);
    try {
      const { error: updErr } = await client.auth.updateUser({
        password: newPassword,
      });
      if (updErr) {
        setError(
          updErr.message.includes("Auth session missing")
            ? "El enlace de recuperación expiró o es inválido. Solicita uno nuevo desde el inicio de sesión."
            : updErr.message
        );
      } else {
        setDone(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg">
            <Activity className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-white">
            Restablecer Contraseña
          </h1>
          <p className="mt-1 text-xs text-slate-300">SPI-Core EDMS · Supabase Auth</p>
        </div>

        <Card className="border-slate-800 bg-white shadow-2xl">
          <CardContent className="space-y-4 p-6">
            {done ? (
              <div className="space-y-4 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Contraseña actualizada correctamente
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Ya puedes continuar trabajando en tu espacio de ingeniería EPC.
                  </p>
                </div>
                <Button className="w-full" onClick={() => router.push("/")}>
                  Ir al Dashboard EPC
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5">
                {error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                    {error}
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Nueva Contraseña *
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                    <Input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Confirmar Nueva Contraseña *
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                    <Input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repite tu contraseña"
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={!ready || submitting}
                >
                  {submitting ? "Actualizando..." : "Guardar Nueva Contraseña"}
                </Button>

                <div className="pt-1 text-center">
                  <Link
                    href="/"
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-700"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Volver al inicio de sesión
                  </Link>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
