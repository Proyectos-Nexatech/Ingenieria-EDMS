"use client";

import React, { useState } from "react";
import { Activity, ArrowLeft, KeyRound, Lock, Mail, ShieldCheck, User, UserPlus } from "lucide-react";
import { Button, Card, CardContent, Input } from "@/components/ui/primitives";
import { useEdms } from "@/lib/data/store";
import { getSupabaseClient } from "@/lib/data/supabase-adapter";

export function AuthGate({ children }: { children: React.ReactNode }) {
  const { dataMode, authLoading, authUser } = useEdms();
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // En modo local-first no se exige login
  if (dataMode !== "supabase") {
    return <>{children}</>;
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-200">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg">
            <Activity className="h-6 w-6 animate-pulse" />
          </div>
          <p className="text-sm font-medium text-slate-300">
            Verificando sesión segura en Supabase Auth...
          </p>
        </div>
      </div>
    );
  }

  if (authUser) {
    return <>{children}</>;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    const client = getSupabaseClient();
    if (!client) {
      setError("Cliente de Supabase no inicializado.");
      return;
    }

    if (mode === "forgot") {
      if (!email.trim()) {
        setError("Ingresa tu correo corporativo para enviarte el enlace de recuperación.");
        return;
      }
      setSubmitting(true);
      try {
        const redirectTo =
          typeof window !== "undefined" ? `${window.location.origin}/reset-password` : undefined;
        const { error: resetErr } = await client.auth.resetPasswordForEmail(email.trim(), {
          redirectTo,
        });
        if (resetErr) {
          setError(resetErr.message);
        } else {
          setInfo(
            "Enlace enviado. Revisa tu bandeja de entrada (o spam) y haz clic en el correo para restablecer tu contraseña."
          );
          setMode("login");
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setError("La contraseña debe tener al menos 6 caracteres.");
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        const { error: signInErr } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) {
          setError(
            signInErr.message.includes("Invalid login credentials")
              ? "Correo o contraseña incorrectos."
              : signInErr.message.includes("Email not confirmed")
                ? "Tu correo aún no está confirmado. Revisa tu bandeja o desactiva 'Confirm email' en Supabase Auth → Providers → Email."
                : signInErr.message
          );
        }
      } else {
        const { data, error: signUpErr } = await client.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() || email.split("@")[0] },
          },
        });
        if (signUpErr) {
          setError(signUpErr.message);
        } else if (!data.session) {
          setInfo(
            "Cuenta creada. Revisa tu correo para confirmar el registro e iniciar sesión (o desactiva 'Confirm email' en Supabase → Authentication → Providers → Email para acceso inmediato)."
          );
          setMode("login");
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        {/* Brand Header */}
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg shadow-blue-900/50">
            <Activity className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-white">
            SPI-Core EDMS
          </h1>
          <p className="mt-1 text-xs text-slate-300">
            Gestión Documental Multi-Disciplina &amp; Ingeniería Data-Centric EPC
          </p>
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" /> Supabase Auth + Row-Level Security (RLS)
          </div>
        </div>

        {/* Auth Card */}
        <Card className="border-slate-800 bg-white shadow-2xl">
          <CardContent className="space-y-4 p-6">
            {mode !== "forgot" ? (
              <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                  }}
                  className={`rounded-md py-2 transition-colors cursor-pointer ${
                    mode === "login"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Iniciar Sesión
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setError(null);
                  }}
                  className={`rounded-md py-2 transition-colors cursor-pointer ${
                    mode === "signup"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Crear Cuenta EPC
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <KeyRound className="h-4 w-4 text-blue-700" /> Recuperar Contraseña
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                    setInfo(null);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Volver
                </button>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                {error}
              </div>
            )}

            {info && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                {info}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "signup" && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Nombre Completo *
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                    <Input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ej: Ing. Carlos Mendoza"
                      className="pl-9"
                      required
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Correo Corporativo *
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ingeniero@empresa-epc.com"
                    className="pl-9"
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              {mode !== "forgot" && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="block text-xs font-medium text-slate-700">
                      Contraseña *
                    </label>
                    {mode === "login" && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode("forgot");
                          setError(null);
                          setInfo(null);
                        }}
                        className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                      >
                        ¿Olvidaste tu contraseña?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                    <Input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="pl-9"
                      autoComplete={mode === "login" ? "current-password" : "new-password"}
                      required
                    />
                  </div>
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={submitting}
              >
                {mode === "forgot" ? (
                  <>
                    <KeyRound className="h-4 w-4" />{" "}
                    {submitting ? "Enviando enlace..." : "Enviar Enlace de Recuperación"}
                  </>
                ) : mode === "login" ? (
                  <>
                    <Lock className="h-4 w-4" />{" "}
                    {submitting ? "Ingresando..." : "Entrar a SPI-Core EDMS"}
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" />{" "}
                    {submitting ? "Registrando..." : "Registrar Usuario EPC"}
                  </>
                )}
              </Button>
            </form>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
              {mode === "forgot" ? (
                <>
                  Recibirás un correo oficial de Supabase Auth con un enlace seguro hacia{" "}
                  <span className="font-mono font-semibold">/reset-password</span> para definir tu
                  nueva contraseña.
                </>
              ) : (
                <>
                  <strong className="text-slate-800">Acceso seguro por roles:</strong> El primer
                  usuario en registrarse recibe automáticamente el rol{" "}
                  <span className="font-mono font-semibold text-purple-800">admin</span> en los
                  proyectos existentes. Los miembros invitados por correo en{" "}
                  <span className="font-semibold">Auditoría &amp; RBAC</span> heredan su rol asignado
                  al registrarse.
                </>
              )}
            </div>
          </CardContent>
        </Card>

        <p className="text-center text-[11px] text-slate-400">
          ISA-5.1 · ISA-20 · ISA-5.4 · IEC 61511 · IEC 60079
        </p>
      </div>
    </div>
  );
}
