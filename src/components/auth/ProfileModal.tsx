"use client";

import React, { useEffect, useMemo, useState } from "react";
import { KeyRound, LogOut, Save, ShieldCheck, User } from "lucide-react";
import {
  Badge,
  Button,
  FeedbackBanner,
  Input,
  Modal,
} from "@/components/ui/primitives";
import { useEdms } from "@/lib/data/store";
import { getSupabaseClient } from "@/lib/data/supabase-adapter";
import { ROLE_METADATA } from "@/lib/rules/engineering";

export function ProfileModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    db,
    authUser,
    activeRole,
    updateUserProfileName,
    signOut,
  } = useEdms();

  const [fullName, setFullName] = useState("");
  const [savingName, setSavingName] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPass, setSavingPass] = useState(false);

  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (open && authUser) {
      setFullName(authUser.fullName);
      setNewPassword("");
      setConfirmPassword("");
      setFeedback(null);
    }
  }, [open, authUser]);

  const memberships = useMemo(() => {
    if (!authUser) return [];
    const projMap = new Map(db.projects.map((p) => [p.id, p]));
    return db.project_members
      .filter(
        (m) =>
          m.user_id === authUser.id ||
          (m.email && authUser.email && m.email.toLowerCase() === authUser.email.toLowerCase())
      )
      .map((m) => ({
        ...m,
        project: projMap.get(m.project_id),
      }));
  }, [authUser, db.project_members, db.projects]);

  if (!authUser) return null;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSavingName(true);
    try {
      const res = await updateUserProfileName(fullName);
      setFeedback(res);
    } finally {
      setSavingName(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setFeedback({ ok: false, message: "La contraseña debe tener al menos 6 caracteres." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ ok: false, message: "Las contraseñas no coinciden." });
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      setFeedback({ ok: false, message: "Cliente Supabase no disponible." });
      return;
    }
    setSavingPass(true);
    try {
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (error) {
        setFeedback({ ok: false, message: error.message });
      } else {
        setNewPassword("");
        setConfirmPassword("");
        setFeedback({ ok: true, message: "Contraseña actualizada correctamente." });
      }
    } finally {
      setSavingPass(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Perfil de Usuario & Seguridad EPC"
      description={authUser.email}
      maxWidth="max-w-lg"
    >
      <div className="space-y-5">
        <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

        {/* Profile Identity */}
        <form
          onSubmit={handleSaveName}
          className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <User className="h-4 w-4 text-blue-700" /> Datos de Identidad
            </span>
            <Badge className={ROLE_METADATA[activeRole].badgeClass}>
              <ShieldCheck className="mr-1 h-3 w-3" /> {ROLE_METADATA[activeRole].label}
            </Badge>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Correo Corporativo
            </label>
            <Input value={authUser.email} disabled className="font-mono text-xs" />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Nombre Completo (aparece en Audit Trail, MDR y Firmas)
            </label>
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ej: Ing. Carlos Mendoza"
              required
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={savingName}>
              <Save className="h-3.5 w-3.5" /> {savingName ? "Guardando..." : "Actualizar Nombre"}
            </Button>
          </div>
        </form>

        {/* Assigned Projects & Roles */}
        {memberships.length > 0 && (
          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-semibold text-slate-800">
              Proyectos EPC y Roles Asignados (RLS)
            </div>
            <div className="divide-y divide-slate-100">
              {memberships.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 py-2 text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-slate-900">
                      {m.project?.code || "Proyecto"}
                    </div>
                    <div className="text-slate-500">{m.project?.name || m.project_id}</div>
                  </div>
                  <Badge className={ROLE_METADATA[m.role].badgeClass}>
                    {ROLE_METADATA[m.role].shortLabel}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Change Password */}
        <form
          onSubmit={handleChangePassword}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
        >
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <KeyRound className="h-4 w-4 text-blue-700" /> Cambiar Contraseña
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Nueva Contraseña
              </label>
              <Input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Confirmar Contraseña
              </label>
              <Input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repite contraseña"
                required
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" size="sm" variant="outline" disabled={savingPass}>
              <KeyRound className="h-3.5 w-3.5" />{" "}
              {savingPass ? "Actualizando..." : "Cambiar Contraseña"}
            </Button>
          </div>
        </form>

        {/* Footer Sign Out */}
        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onClose();
              void signOut();
            }}
            className="text-red-700 hover:bg-red-50 hover:text-red-800"
          >
            <LogOut className="h-4 w-4" /> Cerrar Sesión
          </Button>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cerrar
          </Button>
        </div>
      </div>
    </Modal>
  );
}
