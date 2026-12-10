"use client";

import React, { useMemo, useState } from "react";
import { ClipboardList, Plus, ShieldCheck, Users } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  FeedbackBanner,
  Input,
  Modal,
  Select,
} from "@/components/ui/primitives";
import { useEdms } from "@/lib/data/store";
import { ROLE_METADATA } from "@/lib/rules/engineering";
import { PROJECT_ROLES, type ProjectRole } from "@/lib/types/edms";
import { cn, formatDateTime } from "@/lib/utils";

export default function AuditAndRbacPage() {
  const {
    db,
    activeProjectId,
    activeRole,
    addProjectMember,
    updateMemberRole,
  } = useEdms();

  const [tab, setTab] = useState<"audit" | "team">("audit");
  const [tableFilter, setTableFilter] = useState("Todas");
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [memberModal, setMemberModal] = useState(false);
  const [memberForm, setMemberForm] = useState({
    full_name: "",
    email: "",
    role: "engineer" as ProjectRole,
  });

  const audits = useMemo(() => {
    return db.audit_logs.filter((a) => {
      if (a.project_id !== activeProjectId) return false;
      if (tableFilter !== "Todas" && a.table_name !== tableFilter) return false;
      return true;
    });
  }, [db.audit_logs, activeProjectId, tableFilter]);

  const members = useMemo(
    () => db.project_members.filter((m) => m.project_id === activeProjectId),
    [db.project_members, activeProjectId]
  );

  const tables = useMemo(() => {
    const set = new Set(db.audit_logs.map((a) => a.table_name));
    return Array.from(set).sort();
  }, [db.audit_logs]);

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addProjectMember(memberForm);
    setFeedback(res);
    if (res.ok) {
      setMemberForm({ full_name: "", email: "", role: "engineer" });
      setMemberModal(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Auditoría EPC (Audit Trail) & Gobernanza RBAC
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Registro inmutable de modificaciones de ingeniería y matriz de permisos por rol EPC.
          </p>
        </div>
        {tab === "team" && activeRole === "admin" && (
          <Button onClick={() => setMemberModal(true)}>
            <Plus className="h-4 w-4" /> Agregar Miembro
          </Button>
        )}
      </div>

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setTab("audit")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer",
            tab === "audit"
              ? "bg-slate-900 text-white"
              : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          )}
        >
          <ClipboardList className="h-3.5 w-3.5" /> Audit Trail ({audits.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("team")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer",
            tab === "team"
              ? "bg-slate-900 text-white"
              : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          )}
        >
          <Users className="h-3.5 w-3.5" /> Equipo y Matriz RBAC ({members.length})
        </button>
      </div>

      {/* TAB 1: Audit Trail */}
      {tab === "audit" && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <label className="text-xs font-medium text-slate-600">Filtrar por tabla:</label>
            <Select
              value={tableFilter}
              onChange={(e) => setTableFilter(e.target.value)}
              className="w-56"
            >
              <option value="Todas">Todas las tablas</option>
              {tables.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-3">
            {audits.length === 0 ? (
              <Card>
                <CardContent className="text-center text-sm text-slate-500">
                  No hay eventos de auditoría registrados para este filtro.
                </CardContent>
              </Card>
            ) : (
              audits.map((log) => (
                <Card key={log.id}>
                  <CardContent className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge
                          className={cn(
                            "font-mono text-[10px]",
                            log.action === "INSERT"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : log.action === "DELETE"
                                ? "border-red-200 bg-red-50 text-red-800"
                                : "border-blue-200 bg-blue-50 text-blue-800"
                          )}
                        >
                          {log.action}
                        </Badge>
                        <span className="font-mono font-bold text-slate-900">
                          {log.record_label}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                          {log.table_name}
                        </span>
                        <span className="text-slate-600">
                          por <strong>{log.changed_by_name}</strong> ({log.changed_by_role})
                        </span>
                      </div>
                      <span className="text-xs text-slate-400">
                        {formatDateTime(log.created_at)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <div className="mb-1 text-[10px] font-bold uppercase text-slate-400">
                          Valor Anterior (old_data)
                        </div>
                        <pre className="overflow-x-auto font-mono text-[11px] text-slate-700">
                          {log.old_data ? JSON.stringify(log.old_data, null, 2) : "— (Nuevo registro)"}
                        </pre>
                      </div>
                      <div className="rounded-lg border border-blue-100 bg-blue-50/40 p-2.5">
                        <div className="mb-1 text-[10px] font-bold uppercase text-blue-700">
                          Valor Nuevo (new_data)
                        </div>
                        <pre className="overflow-x-auto font-mono text-[11px] text-slate-900">
                          {log.new_data ? JSON.stringify(log.new_data, null, 2) : "— (Eliminado)"}
                        </pre>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Project Members & RBAC Matrix */}
      {tab === "team" && (
        <div className="space-y-5">
          <Card className="overflow-hidden">
            <CardHeader>
              <h2 className="text-sm font-semibold text-slate-900">
                Miembros Asignados al Proyecto
              </h2>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                    <th className="px-4 py-3">Nombre</th>
                    <th className="px-4 py-3">Correo</th>
                    <th className="px-4 py-3">Rol EPC</th>
                    <th className="px-4 py-3">Permisos Clave</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">{m.full_name}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">{m.email}</td>
                      <td className="px-4 py-3">
                        {activeRole === "admin" ? (
                          <Select
                            value={m.role}
                            onChange={(e) =>
                              setFeedback(updateMemberRole(m.id, e.target.value as ProjectRole))
                            }
                            className="w-44"
                          >
                            {PROJECT_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_METADATA[r].label}
                              </option>
                            ))}
                          </Select>
                        ) : (
                          <Badge className={ROLE_METADATA[m.role].badgeClass}>
                            {ROLE_METADATA[m.role].label}
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {ROLE_METADATA[m.role].description}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Reference RBAC Matrix from Architecture Doc */}
          <Card className="overflow-hidden">
            <CardHeader>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-blue-700" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Matriz de Control de Acceso por Roles (RBAC EPC — RLS PostgreSQL)
                </h2>
              </div>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold uppercase text-slate-500">
                    <th className="px-4 py-3">Módulo / Acción</th>
                    <th className="px-3 py-3 text-center">engineer</th>
                    <th className="px-3 py-3 text-center">approver</th>
                    <th className="px-3 py-3 text-center">commissioning</th>
                    <th className="px-3 py-3 text-center">viewer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[
                    ["Crear / Editar MDR y Tags en Rev. A y Rev. B IFA", "Sí", "Sí", "No", "No"],
                    ["Editar MDR y Tags aprobados en Rev. 0 AFC", "No (Bloqueado)", "Sí", "No", "No"],
                    ["Promover entregables/Tags a Rev. 0 AFC", "No", "Sí", "No", "No"],
                    ["Editar Matriz Causa-Efecto (SIS)", "Sí", "Sí", "No", "No"],
                    ["Ejecutar Loop Check (±0.5%) y firmar As-Built", "No", "Sí", "Sí", "No"],
                    ["Exportar Excel / Tabla PLC / Diagrama SVG / PDF", "Sí", "Sí", "Sí", "Sí"],
                  ].map((row, idx) => (
                    <tr key={idx}>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{row[0]}</td>
                      {row.slice(1).map((cell, ci) => (
                        <td
                          key={ci}
                          className={cn(
                            "px-3 py-2.5 text-center font-semibold",
                            cell.startsWith("Sí")
                              ? "text-emerald-700"
                              : cell.includes("Bloqueado")
                                ? "text-amber-700"
                                : "text-slate-400"
                          )}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Add Member Modal */}
      <Modal
        open={memberModal}
        onClose={() => setMemberModal(false)}
        title="Agregar Miembro al Equipo EPC"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAddMember} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Nombre Completo *</label>
            <Input
              value={memberForm.full_name}
              onChange={(e) => setMemberForm({ ...memberForm, full_name: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Correo *</label>
            <Input
              type="email"
              value={memberForm.email}
              onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Rol EPC</label>
            <Select
              value={memberForm.role}
              onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value as ProjectRole })}
            >
              {PROJECT_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_METADATA[r].label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setMemberModal(false)}>Cancelar</Button>
            <Button type="submit">Agregar</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
