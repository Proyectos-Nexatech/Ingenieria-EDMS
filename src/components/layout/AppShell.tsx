"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  Cable,
  CheckSquare,
  ClipboardList,
  CloudOff,
  Cpu,
  Database,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { AuthGate } from "@/components/auth/AuthGate";
import { ProfileModal } from "@/components/auth/ProfileModal";
import { usePwa } from "@/components/pwa/PwaManager";
import { Badge, Button, Input, Modal, Select } from "@/components/ui/primitives";
import { type PhaseFilter, useEdms } from "@/lib/data/store";
import { ROLE_METADATA } from "@/lib/rules/engineering";
import { EPC_PHASES, PROJECT_ROLES, type EpcPhase, type ProjectRole } from "@/lib/types/edms";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard EPC", shortLabel: "Inicio", icon: LayoutDashboard },
  { href: "/mdr", label: "MDR Multi-Disciplina", shortLabel: "MDR", icon: FileSpreadsheet },
  { href: "/instruments", label: "Instrument Index", shortLabel: "Tags", icon: Cpu },
  { href: "/loops", label: "Cableado & Lazos", shortLabel: "Lazos", icon: Cable },
  { href: "/cause-effect", label: "Matriz Causa-Efecto", shortLabel: "C&E", icon: ShieldAlert },
  { href: "/commissioning", label: "Loop Check (Campo)", shortLabel: "Campo", icon: CheckSquare },
  { href: "/reports", label: "Informes Periódicos", shortLabel: "Informes", icon: BarChart3 },
  { href: "/dossier", label: "Dossier PDF Corporativo", shortLabel: "Dossier", icon: FileCheck2 },
  { href: "/audit", label: "Auditoría & RBAC", shortLabel: "Audit", icon: ClipboardList },
];

const MOBILE_TABS = [
  NAV_ITEMS[0],
  NAV_ITEMS[1],
  NAV_ITEMS[2],
  NAV_ITEMS[5],
  NAV_ITEMS[3],
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    db,
    dataMode,
    authUser,
    rlsStrictReady,
    syncStatus,
    syncError,
    isOnline,
    offlineQueue,
    isSyncingOutbox,
    syncOfflineQueueNow,
    activeProject,
    activePhaseFilter,
    activeRole,
    setActiveProjectId,
    setActivePhaseFilter,
    setActiveRole,
    signOut,
    createProject,
    resetDemoData,
    refreshFromSupabase,
  } = useEdms();
  const { canInstall, isInstalled, swRegistered, promptInstall } = usePwa();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [projCode, setProjCode] = useState("");
  const [projName, setProjName] = useState("");
  const [projClient, setProjClient] = useState("");
  const [projPhase, setProjPhase] = useState<EpcPhase>("Conceptual");
  const [projError, setProjError] = useState<string | null>(null);

  const roleMeta = ROLE_METADATA[activeRole];

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projCode.trim() || !projName.trim()) {
      setProjError("Ingresa código y nombre del proyecto.");
      return;
    }
    const res = createProject({
      code: projCode,
      name: projName,
      client: projClient || "Cliente EPC",
      active_phase: projPhase,
    });
    if (!res.ok) {
      setProjError(res.message);
      return;
    }
    setProjCode("");
    setProjName("");
    setProjClient("");
    setProjError(null);
    setNewProjectOpen(false);
  };

  const isNavActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  if (pathname === "/reset-password") {
    return <>{children}</>;
  }

  return (
    <AuthGate>
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-slate-950 text-slate-100 lg:flex">
        <div className="flex items-center gap-2.5 border-b border-slate-800 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
            <Activity className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-tight text-white">SPI-Core EDMS</div>
            <div className="truncate text-[11px] text-slate-400">Data-Centric Engineering</div>
          </div>
        </div>

        {/* Project Switcher */}
        <div className="border-b border-slate-800 px-4 py-3.5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <FolderKanban className="h-3.5 w-3.5" /> Proyecto EPC
            </span>
            {(activeRole === "admin" || activeRole === "approver") && (
              <button
                type="button"
                onClick={() => setNewProjectOpen(true)}
                className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] text-blue-400 hover:bg-slate-800 hover:text-blue-300 cursor-pointer"
                title="Nuevo proyecto EPC"
              >
                <Plus className="h-3 w-3" /> Nuevo
              </button>
            )}
          </div>
          <select
            value={activeProject.id}
            onChange={(e) => setActiveProjectId(e.target.value)}
            aria-label="Seleccionar proyecto EPC"
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-medium text-white focus:border-blue-500 focus:outline-none"
          >
            {db.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
          <p className="mt-1.5 truncate text-[11px] text-slate-400">
            Cliente: {activeProject.client}
          </p>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Footer Status */}
        <div className="border-t border-slate-800 p-4 text-xs">
          <div className="mb-2 flex items-center justify-between text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Database
                className={cn(
                  "h-3.5 w-3.5",
                  dataMode === "supabase" ? "text-emerald-400" : "text-blue-400"
                )}
              />
              {dataMode === "supabase"
                ? syncStatus === "syncing"
                  ? "Sincronizando..."
                  : syncStatus === "error"
                    ? "Error Supabase"
                    : "Supabase Live"
                : "Local-First (V-101)"}
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium",
                isOnline
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-amber-500/20 text-amber-300"
              )}
            >
              {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {isOnline ? "Online" : "Offline"}
            </span>
          </div>
          {syncError && (
            <div className="mb-2 rounded border border-red-500/40 bg-red-950/60 px-2 py-1.5 text-[10px] text-red-200">
              {syncError}
            </div>
          )}
          {offlineQueue.length > 0 && (
            <div className="mb-2 rounded border border-amber-500/40 bg-amber-950/60 p-2 text-[10px] text-amber-200">
              <div className="flex items-center justify-between font-semibold">
                <span className="inline-flex items-center gap-1">
                  <CloudOff className="h-3 w-3" /> {offlineQueue.length} en Cola Offline
                </span>
              </div>
              {isOnline && (
                <button
                  type="button"
                  disabled={isSyncingOutbox}
                  onClick={() => void syncOfflineQueueNow()}
                  className="mt-1.5 flex w-full items-center justify-center gap-1 rounded bg-amber-500 px-2 py-1 text-[10px] font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={cn("h-3 w-3", isSyncingOutbox && "animate-spin")} />
                  {isSyncingOutbox ? "Sincronizando..." : "Sincronizar ahora"}
                </button>
              )}
            </div>
          )}
          {canInstall && (
            <button
              type="button"
              onClick={() => void promptInstall()}
              className="mb-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-500 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Instalar App (PWA)
            </button>
          )}
          {swRegistered && !canInstall && (
            <div className="mb-2 text-center text-[10px] text-slate-400">
              {isInstalled ? "App PWA instalada · Modo campo activo" : "Modo Offline PWA listo"}
            </div>
          )}
          {dataMode === "supabase" ? (
            <button
              type="button"
              onClick={() => void refreshFromSupabase()}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-700/60 bg-emerald-950/50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-900/50 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> Recargar desde Supabase
            </button>
          ) : (
            <button
              type="button"
              onClick={resetDemoData}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> Restablecer Seed V-101
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Slide-over Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-slate-950 text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3.5">
              <div className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-blue-400" />
                <span className="font-bold">SPI-Core EDMS</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="border-b border-slate-800 p-4">
              <label className="mb-1 block text-[11px] uppercase text-slate-400">Proyecto EPC</label>
              <select
                value={activeProject.id}
                onChange={(e) => setActiveProjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
              >
                {db.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium",
                      active ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-slate-800"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-slate-800 p-4">
              <button
                type="button"
                onClick={() => {
                  resetDemoData();
                  setMobileMenuOpen(false);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 py-2 text-xs text-slate-300"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restablecer Seed V-101
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        {/* Topbar */}
        <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 lg:hidden"
                aria-label="Abrir menú"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                    {activeProject.code}
                  </span>
                  <span className="truncate text-sm font-semibold text-slate-900">
                    {activeProject.name}
                  </span>
                </div>
                <p className="hidden text-xs text-slate-500 sm:block">
                  Normas: ISA-5.1 · ISA-20 · ISA-5.4 · IEC 61511 · IEC 60079
                </p>
              </div>
            </div>

            {/* RBAC Role Switcher (Local) o Usuario Autenticado Real (Supabase Auth) */}
            <div className="flex items-center gap-2">
              {dataMode === "supabase" && authUser ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setProfileOpen(true)}
                    title="Abrir perfil y cambiar contraseña"
                    className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40 cursor-pointer"
                  >
                    <UserCog className="h-4 w-4 shrink-0 text-blue-700" />
                    <div className="hidden sm:block">
                      <div className="text-xs font-semibold leading-tight text-slate-900">
                        {authUser.fullName}
                      </div>
                      <div className="text-[10px] leading-tight text-slate-500">
                        {authUser.email}
                      </div>
                    </div>
                    <Badge className={roleMeta.badgeClass}>
                      <ShieldCheck className="mr-1 h-3 w-3" />
                      {roleMeta.shortLabel}
                    </Badge>
                  </button>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    title="Cerrar sesión"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-red-50 hover:border-red-200 hover:text-red-700 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Salir</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-blue-700" />
                  <label htmlFor="rbac-role-select" className="hidden text-xs font-medium text-slate-500 md:inline">
                    Rol RBAC:
                  </label>
                  <select
                    id="rbac-role-select"
                    value={activeRole}
                    onChange={(e) => setActiveRole(e.target.value as ProjectRole)}
                    title={roleMeta.description}
                    className="bg-transparent text-xs font-semibold text-slate-900 focus:outline-none cursor-pointer"
                  >
                    {PROJECT_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {ROLE_METADATA[role].label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {dataMode === "supabase" && authUser && !rlsStrictReady && (
            <div className="border-t border-amber-200 bg-amber-50 px-4 py-1.5 text-[11px] text-amber-900 sm:px-6">
              <strong>Acción recomendada en Supabase:</strong> Ejecuta{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">
                supabase/003_strict_auth_rls.sql
              </code>{" "}
              en tu SQL Editor para activar las políticas RLS estrictas por usuario y la vinculación automática de roles.
            </div>
          )}

          {(!isOnline || offlineQueue.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-950 sm:px-6">
              <span className="inline-flex items-center gap-1.5 font-medium">
                {isOnline ? <RefreshCw className="h-3.5 w-3.5 text-amber-700" /> : <WifiOff className="h-3.5 w-3.5 text-amber-700" />}
                {!isOnline
                  ? "Modo Offline de Campo activo (IndexedDB): puedes ejecutar Loop Checks y firmar sin conexión."
                  : `Tienes ${offlineQueue.length} protocolo(s) de campo listos para sincronizar con Supabase.`}
              </span>
              {isOnline && offlineQueue.length > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={isSyncingOutbox}
                  onClick={() => void syncOfflineQueueNow()}
                >
                  <RefreshCw className={cn("h-3 w-3", isSyncingOutbox && "animate-spin")} />
                  {isSyncingOutbox ? "Sincronizando..." : `Sincronizar (${offlineQueue.length})`}
                </Button>
              )}
            </div>
          )}

          {/* Global EPC Phase Filter Bar */}
          <div className="flex items-center justify-between gap-3 overflow-x-auto border-t border-slate-100 bg-slate-50/80 px-3 py-2 sm:px-6">
            <div className="flex items-center gap-1.5">
              <span className="mr-1 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Fase EPC:
              </span>
              {(["Todas", ...EPC_PHASES] as PhaseFilter[]).map((phase) => {
                const selected = activePhaseFilter === phase;
                return (
                  <button
                    key={phase}
                    type="button"
                    onClick={() => setActivePhaseFilter(phase)}
                    className={cn(
                      "shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                      selected
                        ? "bg-blue-700 text-white shadow-xs"
                        : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                    )}
                  >
                    {phase}
                  </button>
                );
              })}
            </div>
            <span className="hidden shrink-0 text-[11px] text-slate-500 xl:inline">
              {roleMeta.description}
            </span>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 px-3 py-4 pb-20 sm:px-6 sm:py-6 lg:pb-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white lg:hidden">
        {MOBILE_TABS.map((item) => {
          const Icon = item.icon;
          const active = isNavActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium",
                active ? "text-blue-700" : "text-slate-500"
              )}
            >
              <Icon className={cn("h-4 w-4", active && "stroke-[2.5]")} />
              <span>{item.shortLabel}</span>
            </Link>
          );
        })}
      </nav>

      {/* New Project Modal */}
      <Modal
        open={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
        title="Crear Nuevo Proyecto EPC"
        description="Registra un proyecto en SPI-Core EDMS para gestionar su MDR y sus tags de ingeniería."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateProject} className="space-y-3.5">
          {projError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {projError}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Código EPC *</label>
            <Input
              value={projCode}
              onChange={(e) => setProjCode(e.target.value)}
              placeholder="Ej: PRJ-CAS-T301"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Nombre del Proyecto *</label>
            <Input
              value={projName}
              onChange={(e) => setProjName(e.target.value)}
              placeholder="Ej: Tanque de Almacenamiento T-301"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Cliente / Operadora</label>
            <Input
              value={projClient}
              onChange={(e) => setProjClient(e.target.value)}
              placeholder="Ej: Ecopetrol S.A."
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Fase EPC Activa</label>
            <Select
              value={projPhase}
              onChange={(e) => setProjPhase(e.target.value as EpcPhase)}
            >
              {EPC_PHASES.map((ph) => (
                <option key={ph} value={ph}>
                  {ph}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setNewProjectOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit">Crear Proyecto</Button>
          </div>
        </form>
      </Modal>

      <ProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />
    </div>
    </AuthGate>
  );
}
