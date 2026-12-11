"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { SEED_DATABASE } from "@/lib/data/seed-v101";
import {
  fetchEdmsSnapshotFromSupabase,
  getSupabaseClient,
  isSupabaseModeEnabled,
  sbBootstrapMembership,
  sbCertifyLoopCheckRpc,
  sbDeleteById,
  sbInsert,
  sbInsertBatch,
  sbSetCeIntersection,
  sbUpdateById,
  sbUploadSignaturePng,
  sbUpsert,
} from "@/lib/data/supabase-adapter";
import type { InstrumentImportItem, MdrImportItem } from "@/lib/import/importers";
import {
  idbGetOutbox,
  idbLoadCachedUser,
  idbLoadSnapshot,
  idbRemoveOutboxItem,
  idbSaveCachedUser,
  idbSaveSnapshot,
  idbUpsertOutboxItem,
  type OfflineLoopCheckQueueItem,
} from "@/lib/offline/idb";
import {
  canCreateEngineering,
  canDeleteRecords,
  canEditCauseEffect,
  canEditRevision,
  canExecuteLoopCheck,
  canPromoteToAfc,
  evaluateLoopCheck,
  getDefaultStatusForRevision,
  validateBpcsSisSegregation,
} from "@/lib/rules/engineering";
import type {
  AuditLog,
  Cable,
  CeAction,
  CeCause,
  CeEffect,
  CrsSeverity,
  CrsStatus,
  DocRevision,
  EdmsDatabase,
  EpcPhase,
  Instrument,
  InstrumentDatasheet,
  JunctionBox,
  LoopCheck,
  LoopWiring,
  MdrComment,
  MdrDocument,
  MdrDocumentRevision,
  PeriodicReport,
  Project,
  ProjectMember,
  ProjectRole,
  ReportPeriodicity,
} from "@/lib/types/edms";
import { generateId } from "@/lib/utils";

const STORAGE_KEY = "spi_core_edms_db_v1";

export type PhaseFilter = EpcPhase | "Todas";

export interface ActionResult {
  ok: boolean;
  message: string;
}

export interface AuthUserSummary {
  id: string;
  email: string;
  fullName: string;
}

interface EdmsContextValue {
  db: EdmsDatabase;
  dataMode: "local" | "supabase";
  authLoading: boolean;
  authUser: AuthUserSummary | null;
  rlsStrictReady: boolean;
  syncStatus: "idle" | "syncing" | "synced" | "error";
  syncError: string | null;
  isOnline: boolean;
  offlineQueue: OfflineLoopCheckQueueItem[];
  isSyncingOutbox: boolean;
  syncOfflineQueueNow: () => Promise<{ synced: number; failed: number }>;
  discardOfflineItem: (id: string) => Promise<void>;
  activeProjectId: string;
  activeProject: Project;
  activePhaseFilter: PhaseFilter;
  activeRole: ProjectRole;
  activeUserName: string;
  setActiveProjectId: (id: string) => void;
  setActivePhaseFilter: (phase: PhaseFilter) => void;
  setActiveRole: (role: ProjectRole) => void;
  updateUserProfileName: (fullName: string) => Promise<ActionResult>;
  signOut: () => Promise<void>;
  resetDemoData: () => void;
  refreshFromSupabase: () => Promise<void>;

  // Projects
  createProject: (input: Pick<Project, "code" | "name" | "client" | "active_phase">) => ActionResult;
  updateProjectPhase: (projectId: string, phase: EpcPhase) => ActionResult;

  // MDR & CRS
  createMdrDocument: (
    input: Omit<MdrDocument, "id" | "project_id" | "created_at" | "updated_at">
  ) => ActionResult;
  bulkImportMdrDocuments: (items: MdrImportItem[]) => ActionResult;
  updateMdrDocument: (id: string, patch: Partial<MdrDocument>, changeSummary?: string) => ActionResult;
  promoteMdrDocument: (id: string, nextRevision: DocRevision, summary?: string) => ActionResult;
  deleteMdrDocument: (id: string) => ActionResult;
  addMdrComment: (
    documentId: string,
    input: { section_ref: string; severity: CrsSeverity; comment_text: string }
  ) => ActionResult;
  respondMdrComment: (commentId: string, contractorResponse: string) => ActionResult;
  setMdrCommentStatus: (commentId: string, status: CrsStatus) => ActionResult;

  // Instruments & Datasheets
  createInstrument: (
    input: Omit<Instrument, "id" | "project_id" | "created_at" | "updated_at">
  ) => ActionResult;
  bulkImportInstruments: (items: InstrumentImportItem[]) => ActionResult;
  updateInstrument: (id: string, patch: Partial<Instrument>) => ActionResult;
  promoteInstrument: (id: string, nextRevision: DocRevision) => ActionResult;
  deleteInstrument: (id: string) => ActionResult;
  saveDatasheet: (instrumentId: string, data: Omit<InstrumentDatasheet, "id" | "instrument_id" | "updated_at">) => ActionResult;

  // Cableado & Loops
  createJunctionBox: (input: Omit<JunctionBox, "id" | "project_id">) => ActionResult;
  createCable: (input: Omit<Cable, "id" | "project_id">) => ActionResult;
  saveLoopWiring: (
    instrumentId: string,
    data: Omit<LoopWiring, "id" | "instrument_id" | "updated_at">
  ) => ActionResult;

  // Cause & Effect
  createCeCause: (input: Omit<CeCause, "id" | "project_id" | "row_order">) => ActionResult;
  createCeEffect: (input: Omit<CeEffect, "id" | "project_id" | "col_order">) => ActionResult;
  toggleCeIntersection: (causeId: string, effectId: string, action: CeAction | null) => ActionResult;

  // Commissioning Loop Check
  saveLoopCheck: (
    instrumentId: string,
    data: Partial<LoopCheck>,
    certify?: boolean
  ) => ActionResult;

  // Members
  addProjectMember: (input: Pick<ProjectMember, "full_name" | "email" | "role">) => ActionResult;
  updateMemberRole: (memberId: string, role: ProjectRole) => ActionResult;

  // Periodic Reports
  savePeriodicReport: (input: {
    report_code: string;
    periodicity: ReportPeriodicity;
    period_start: string;
    period_end: string;
    phase_scope: string;
    discipline_scope: string;
    weighted_progress_pct: number;
    total_docs: number;
    afc_asbuilt_docs: number;
    changes_count: number;
    executive_notes: string;
    snapshot_data?: Record<string, unknown> | null;
  }) => ActionResult;
  deletePeriodicReport: (id: string) => ActionResult;
}

const EdmsContext = createContext<EdmsContextValue | null>(null);

const ROLE_USER_NAMES: Record<ProjectRole, string> = {
  admin: "Ing. Carlos Mendoza",
  engineer: "Ing. Laura Velásquez",
  approver: "Ing. Ricardo Duarte (Líder I&C)",
  commissioning: "Téc. Andrés Rojas (Campo)",
  viewer: "Auditoría QA/QC Cliente",
};

export function EdmsProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<EdmsDatabase>(SEED_DATABASE);
  const [hydrated, setHydrated] = useState(false);
  const [activeProjectId, setActiveProjectId] = useState<string>(SEED_DATABASE.projects[0].id);
  const [activePhaseFilter, setActivePhaseFilter] = useState<PhaseFilter>("Todas");
  const [simulatedRole, setSimulatedRole] = useState<ProjectRole>("engineer");
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "synced" | "error">("idle");
  const [syncError, setSyncError] = useState<string | null>(null);
  const dataMode: "local" | "supabase" = isSupabaseModeEnabled() ? "supabase" : "local";

  const [authLoading, setAuthLoading] = useState<boolean>(dataMode === "supabase");
  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(null);
  const [rlsStrictReady, setRlsStrictReady] = useState<boolean>(true);
  const [offlineQueue, setOfflineQueue] = useState<OfflineLoopCheckQueueItem[]>([]);
  const [isSyncingOutbox, setIsSyncingOutbox] = useState<boolean>(false);

  const runRemoteSync = useCallback(
    (task: () => Promise<{ ok: boolean; error?: string }>) => {
      if (dataMode !== "supabase") return;
      setSyncStatus("syncing");
      setSyncError(null);
      task()
        .then((res) => {
          if (res.ok) {
            setSyncStatus("synced");
          } else {
            setSyncStatus("error");
            setSyncError(res.error || "Error sincronizando con Supabase");
          }
        })
        .catch((err) => {
          setSyncStatus("error");
          setSyncError(err instanceof Error ? err.message : "Error de red con Supabase");
        });
    },
    [dataMode]
  );

  const refreshFromSupabase = useCallback(async () => {
    if (dataMode !== "supabase") return;
    setSyncStatus("syncing");
    setSyncError(null);
    const { data, error } = await fetchEdmsSnapshotFromSupabase();
    if (error) {
      // Si estamos sin red, intentar respaldar con snapshot de IndexedDB
      const cached = await idbLoadSnapshot();
      if (cached?.projects?.length) {
        setDb(cached);
        setSyncStatus("idle");
        return;
      }
      setSyncStatus("error");
      setSyncError(error);
      return;
    }
    if (data && data.projects && data.projects.length > 0) {
      setDb((prev) => {
        const next = { ...prev, ...data };
        void idbSaveSnapshot(next);
        return next;
      });
      setActiveProjectId((curr) =>
        data.projects!.some((p) => p.id === curr) ? curr : data.projects![0].id
      );
      setSyncStatus("synced");
    } else {
      setSyncStatus("synced");
    }
  }, [dataMode]);

  const syncOfflineQueueNow = useCallback(async (): Promise<{
    synced: number;
    failed: number;
  }> => {
    if (dataMode !== "supabase") return { synced: 0, failed: 0 };
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return { synced: 0, failed: 0 };
    }
    const items = await idbGetOutbox();
    if (items.length === 0) {
      setOfflineQueue([]);
      return { synced: 0, failed: 0 };
    }

    setIsSyncingOutbox(true);
    setSyncStatus("syncing");
    setSyncError(null);
    let synced = 0;
    let failed = 0;

    for (const item of items) {
      try {
        let finalSig = item.loopCheck.signature_url;
        if (item.signatureDataUrl && item.signatureDataUrl.startsWith("data:image/png;base64,")) {
          const up = await sbUploadSignaturePng(
            item.projectId,
            item.instrumentId,
            item.signatureDataUrl
          );
          if (!up.ok) {
            throw new Error(up.error || "No se pudo subir firma PNG desde cola offline.");
          }
          finalSig = up.storageUri ?? finalSig;
        }

        const recordToSync: LoopCheck = {
          ...item.loopCheck,
          signature_url: finalSig,
        };

        if (item.type === "loop_check_certify") {
          const draftPayload = { ...recordToSync, is_certified: false, certified_at: null };
          const upRes = await sbUpsert(
            "loop_checks",
            draftPayload as unknown as Record<string, unknown>,
            "instrument_id"
          );
          if (!upRes.ok) throw new Error(upRes.error || "Error guardando Loop Check");
          const rpcRes = await sbCertifyLoopCheckRpc(item.instrumentId);
          if (!rpcRes.ok) throw new Error(rpcRes.error || "Error certificando Loop Check");
          if (!rpcRes.usedRpc) {
            const certRes = await sbUpsert(
              "loop_checks",
              recordToSync as unknown as Record<string, unknown>,
              "instrument_id"
            );
            if (!certRes.ok) throw new Error(certRes.error || "Error certificando Loop Check");
            await sbUpdateById("instruments", item.instrumentId, {
              revision: "As-Built",
              phase: "Comisionamiento",
            });
          }
        } else {
          const res = await sbUpsert(
            "loop_checks",
            recordToSync as unknown as Record<string, unknown>,
            "instrument_id"
          );
          if (!res.ok) throw new Error(res.error || "Error guardando borrador Loop Check");
        }

        await sbInsert("audit_logs", {
          id: item.auditLog.id,
          project_id: item.auditLog.project_id,
          table_name: item.auditLog.table_name,
          record_id: item.auditLog.record_id,
          record_label: item.auditLog.record_label,
          action: item.auditLog.action,
          changed_by: authUser?.id ?? null,
          changed_by_name: item.auditLog.changed_by_name,
          changed_by_role: item.auditLog.changed_by_role,
          old_data: item.auditLog.old_data,
          new_data: { ...(item.auditLog.new_data || {}), synced_from_offline: true },
          created_at: item.auditLog.created_at,
        });

        await idbRemoveOutboxItem(item.id);
        synced += 1;
      } catch (err) {
        failed += 1;
        const msg = err instanceof Error ? err.message : "Error de sincronización";
        await idbUpsertOutboxItem({
          ...item,
          attempts: item.attempts + 1,
          lastError: msg,
        });
        setSyncError(msg);
      }
    }

    const remaining = await idbGetOutbox();
    setOfflineQueue(remaining);
    setIsSyncingOutbox(false);

    if (synced > 0) {
      await refreshFromSupabase();
    } else if (failed > 0) {
      setSyncStatus("error");
    } else {
      setSyncStatus("synced");
    }
    return { synced, failed };
  }, [authUser?.id, dataMode, refreshFromSupabase]);

  const discardOfflineItem = useCallback(async (id: string) => {
    await idbRemoveOutboxItem(id);
    const remaining = await idbGetOutbox();
    setOfflineQueue(remaining);
  }, []);

  useEffect(() => {
    void idbGetOutbox().then(setOfflineQueue);
  }, []);

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const onOnline = () => {
      setIsOnline(true);
      if (dataMode === "supabase") {
        void syncOfflineQueueNow();
      }
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [dataMode, syncOfflineQueueNow]);

  // Gestión de sesión real con Supabase Auth
  useEffect(() => {
    if (dataMode !== "supabase") {
      setAuthLoading(false);
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    const handleSessionUser = async (
      user: { id: string; email?: string; user_metadata?: Record<string, unknown> } | null
    ) => {
      if (!mounted) return;
      if (!user) {
        setAuthUser(null);
        setAuthLoading(false);
        return;
      }
      const email = user.email ?? "";
      const metaName =
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name.trim()
          : "";
      const fullName = metaName || email.split("@")[0] || "Usuario EPC";
      const summary = { id: user.id, email, fullName };
      setAuthUser(summary);
      void idbSaveCachedUser(summary);

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const cached = await idbLoadSnapshot();
        if (mounted && cached?.projects?.length) {
          setDb(cached);
          setActiveProjectId((curr) =>
            cached.projects.some((p) => p.id === curr) ? curr : cached.projects[0].id
          );
        }
        if (mounted) {
          setHydrated(true);
          setAuthLoading(false);
        }
        return;
      }

      const boot = await sbBootstrapMembership(fullName);
      if (mounted) {
        setRlsStrictReady(boot.installed);
        if (!boot.ok && boot.error) {
          setSyncError(boot.error);
        }
      }
      await refreshFromSupabase();
      if (mounted) {
        setHydrated(true);
        setAuthLoading(false);
      }
    };

    void client.auth
      .getSession()
      .then(({ data }) => {
        if (data.session?.user) {
          void handleSessionUser(data.session.user);
        } else if (typeof navigator !== "undefined" && !navigator.onLine) {
          // Respaldo offline si el usuario ya inició sesión previamente en esta tablet
          void Promise.all([idbLoadCachedUser(), idbLoadSnapshot()]).then(
            ([cachedUser, cachedDb]) => {
              if (!mounted) return;
              if (cachedUser) setAuthUser(cachedUser);
              if (cachedDb?.projects?.length) setDb(cachedDb);
              setHydrated(true);
              setAuthLoading(false);
            }
          );
        } else {
          void handleSessionUser(null);
        }
      })
      .catch(() => {
        if (!mounted) return;
        void Promise.all([idbLoadCachedUser(), idbLoadSnapshot()]).then(
          ([cachedUser, cachedDb]) => {
            if (!mounted) return;
            if (cachedUser) setAuthUser(cachedUser);
            if (cachedDb?.projects?.length) setDb(cachedDb);
            setHydrated(true);
            setAuthLoading(false);
          }
        );
      });

    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && typeof window !== "undefined") {
        if (window.location.pathname !== "/reset-password") {
          window.location.assign("/reset-password");
          return;
        }
      }
      void handleSessionUser(session?.user ?? null);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [dataMode, refreshFromSupabase]);

  // Hidratación en modo local-first
  useEffect(() => {
    if (dataMode === "supabase") return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as EdmsDatabase;
        if (parsed?.projects?.length > 0) {
          setDb(parsed);
          setActiveProjectId(parsed.projects[0].id);
        }
      }
    } catch {
      // fallback to seed
    }
    setHydrated(true);
  }, [dataMode]);

  useEffect(() => {
    if (!hydrated) return;
    void idbSaveSnapshot(db);
    if (dataMode === "supabase") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // ignore storage quota errors
    }
  }, [db, hydrated, dataMode]);

  const activeProject = useMemo(
    () => db.projects.find((p) => p.id === activeProjectId) ?? db.projects[0],
    [db.projects, activeProjectId]
  );

  // Rol real en Supabase (desde project_members) o rol simulado en modo local
  const activeRole: ProjectRole = useMemo(() => {
    if (dataMode !== "supabase") return simulatedRole;
    if (!authUser) return "viewer";
    const match = db.project_members.find(
      (m) =>
        m.project_id === activeProject.id &&
        (m.user_id === authUser.id ||
          (m.email && authUser.email && m.email.toLowerCase() === authUser.email.toLowerCase()))
    );
    if (match) return match.role;
    return rlsStrictReady ? "viewer" : "admin";
  }, [activeProject.id, authUser, dataMode, db.project_members, rlsStrictReady, simulatedRole]);

  const setActiveRole = useCallback(
    (role: ProjectRole) => {
      if (dataMode === "local") {
        setSimulatedRole(role);
      }
    },
    [dataMode]
  );

  const activeUserName = useMemo(() => {
    if (dataMode === "supabase" && authUser) {
      return authUser.fullName;
    }
    return ROLE_USER_NAMES[activeRole];
  }, [activeRole, authUser, dataMode]);

  const updateUserProfileName = useCallback(
    async (newName: string): Promise<ActionResult> => {
      const clean = newName.trim();
      if (!clean) return { ok: false, message: "El nombre no puede estar vacío." };
      if (!authUser) return { ok: false, message: "No hay una sesión autenticada activa." };

      const client = getSupabaseClient();
      if (client) {
        const { error } = await client.auth.updateUser({
          data: { full_name: clean },
        });
        if (error) {
          return { ok: false, message: error.message };
        }
        // Sincronizar también en project_members para el usuario actual (si tiene permisos)
        const matchingMembers = db.project_members.filter((m) => m.user_id === authUser.id);
        for (const m of matchingMembers) {
          await sbUpdateById("project_members", m.id, { full_name: clean });
        }
      }

      const updatedUser = { ...authUser, fullName: clean };
      setAuthUser(updatedUser);
      void idbSaveCachedUser(updatedUser);
      setDb((prev) => ({
        ...prev,
        project_members: prev.project_members.map((m) =>
          m.user_id === authUser.id ? { ...m, full_name: clean } : m
        ),
      }));
      return { ok: true, message: `Perfil actualizado a "${clean}".` };
    },
    [authUser, db.project_members]
  );

  const signOut = useCallback(async () => {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut();
    }
    await idbSaveCachedUser(null);
    setAuthUser(null);
  }, []);

  const buildAuditLog = useCallback(
    (
      entry: Omit<AuditLog, "id" | "changed_by_name" | "changed_by_role" | "created_at">
    ): AuditLog => ({
      ...entry,
      id: generateId(),
      changed_by_name: activeUserName,
      changed_by_role: activeRole,
      created_at: new Date().toISOString(),
    }),
    [activeRole, activeUserName]
  );

  const persistAuditLog = useCallback(
    (log: AuditLog) => {
      runRemoteSync(() =>
        sbInsert("audit_logs", {
          id: log.id,
          project_id: log.project_id,
          table_name: log.table_name,
          record_id: log.record_id,
          record_label: log.record_label,
          action: log.action,
          changed_by: authUser?.id ?? null,
          changed_by_name: log.changed_by_name,
          changed_by_role: log.changed_by_role,
          old_data: log.old_data,
          new_data: log.new_data,
          created_at: log.created_at,
        })
      );
    },
    [authUser?.id, runRemoteSync]
  );

  const resetDemoData = useCallback(() => {
    setDb(SEED_DATABASE);
    setActiveProjectId(SEED_DATABASE.projects[0].id);
    setActivePhaseFilter("Todas");
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const createProject: EdmsContextValue["createProject"] = useCallback(
    (input) => {
      if (activeRole !== "admin" && activeRole !== "approver") {
        return { ok: false, message: "Solo Admin o Aprobador pueden crear proyectos EPC." };
      }
      if (db.projects.some((p) => p.code.toLowerCase() === input.code.trim().toLowerCase())) {
        return { ok: false, message: `El código de proyecto ${input.code} ya existe.` };
      }
      const now = new Date().toISOString();
      const proj: Project = {
        id: generateId(),
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        client: input.client.trim(),
        active_phase: input.active_phase,
        created_at: now,
        updated_at: now,
      };
      const audit = buildAuditLog({
        project_id: proj.id,
        table_name: "projects",
        record_id: proj.id,
        record_label: proj.code,
        action: "INSERT",
        old_data: null,
        new_data: proj as unknown as Record<string, unknown>,
      });
      setDb((prev) => ({
        ...prev,
        projects: [...prev.projects, proj],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      setActiveProjectId(proj.id);
      runRemoteSync(async () => {
        const res = await sbInsert("projects", proj as unknown as Record<string, unknown>);
        if (res.ok) await sbInsert("audit_logs", audit as unknown as Record<string, unknown>);
        return res;
      });
      return { ok: true, message: `Proyecto ${proj.code} creado correctamente.` };
    },
    [activeRole, buildAuditLog, db.projects, runRemoteSync]
  );

  const updateProjectPhase: EdmsContextValue["updateProjectPhase"] = useCallback(
    (projectId, phase) => {
      if (activeRole !== "admin" && activeRole !== "approver") {
        return { ok: false, message: "Solo Admin o Aprobador pueden cambiar la fase activa del proyecto." };
      }
      const existing = db.projects.find((p) => p.id === projectId);
      if (!existing) return { ok: false, message: "Proyecto no encontrado." };
      const now = new Date().toISOString();
      const audit = buildAuditLog({
        project_id: projectId,
        table_name: "projects",
        record_id: projectId,
        record_label: existing.code,
        action: "UPDATE",
        old_data: { active_phase: existing.active_phase },
        new_data: { active_phase: phase },
      });
      setDb((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId ? { ...p, active_phase: phase, updated_at: now } : p
        ),
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbUpdateById("projects", projectId, { active_phase: phase }));
      persistAuditLog(audit);
      return { ok: true, message: `Fase activa actualizada a ${phase}.` };
    },
    [activeRole, buildAuditLog, db.projects, persistAuditLog, runRemoteSync]
  );

  const createMdrDocument: EdmsContextValue["createMdrDocument"] = useCallback(
    (input) => {
      if (!canCreateEngineering(activeRole)) {
        return { ok: false, message: `El rol "${activeRole}" no tiene permisos para crear documentos MDR.` };
      }
      if (
        db.mdr_documents.some(
          (d) => d.project_id === activeProjectId && d.doc_code.toLowerCase() === input.doc_code.trim().toLowerCase()
        )
      ) {
        return { ok: false, message: `Ya existe un entregable con código ${input.doc_code}.` };
      }
      const now = new Date().toISOString();
      const doc: MdrDocument = {
        ...input,
        id: generateId(),
        project_id: activeProjectId,
        doc_code: input.doc_code.trim().toUpperCase(),
        created_at: now,
        updated_at: now,
      };
      const revEntry: MdrDocumentRevision = {
        id: generateId(),
        document_id: doc.id,
        revision: doc.revision,
        status: doc.status,
        file_name: doc.file_name || `${doc.doc_code}_${doc.revision.replace(/\s+/g, "")}.pdf`,
        file_url: doc.file_url ?? null,
        change_summary: "Creación inicial en Registro Maestro de Entregables (MDR).",
        issued_by_name: activeUserName,
        created_at: now,
      };
      const audit = buildAuditLog({
        project_id: activeProjectId,
        table_name: "mdr_documents",
        record_id: doc.id,
        record_label: doc.doc_code,
        action: "INSERT",
        old_data: null,
        new_data: { doc_code: doc.doc_code, discipline: doc.discipline, phase: doc.phase, revision: doc.revision },
      });
      setDb((prev) => ({
        ...prev,
        mdr_documents: [doc, ...prev.mdr_documents],
        mdr_document_revisions: [revEntry, ...prev.mdr_document_revisions],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(async () => {
        const res = await sbInsert("mdr_documents", doc as unknown as Record<string, unknown>);
        if (res.ok) {
          await sbInsert("mdr_document_revisions", revEntry as unknown as Record<string, unknown>);
          await sbInsert("audit_logs", audit as unknown as Record<string, unknown>);
        }
        return res;
      });
      return { ok: true, message: `Entregable ${doc.doc_code} registrado en MDR.` };
    },
    [activeProjectId, activeRole, activeUserName, buildAuditLog, db.mdr_documents, runRemoteSync]
  );

  const updateMdrDocument: EdmsContextValue["updateMdrDocument"] = useCallback(
    (id, patch, changeSummary) => {
      const existing = db.mdr_documents.find((d) => d.id === id);
      if (!existing) return { ok: false, message: "Documento no encontrado." };
      if (!canEditRevision(activeRole, existing.revision)) {
        return {
          ok: false,
          message: `Bloqueo EPC: El rol "${activeRole}" no puede editar documentos en ${existing.revision}.`,
        };
      }
      const now = new Date().toISOString();
      const updated: MdrDocument = { ...existing, ...patch, updated_at: now };
      const revEntry: MdrDocumentRevision | null =
        patch.file_name || changeSummary
          ? {
              id: generateId(),
              document_id: id,
              revision: updated.revision,
              status: updated.status,
              file_name: updated.file_name || `${updated.doc_code}.pdf`,
              file_url: updated.file_url ?? null,
              change_summary: changeSummary || "Actualización de metadatos / archivo.",
              issued_by_name: activeUserName,
              created_at: now,
            }
          : null;
      const audit = buildAuditLog({
        project_id: existing.project_id,
        table_name: "mdr_documents",
        record_id: id,
        record_label: existing.doc_code,
        action: "UPDATE",
        old_data: { title: existing.title, status: existing.status, revision: existing.revision, file_name: existing.file_name },
        new_data: { title: updated.title, status: updated.status, revision: updated.revision, file_name: updated.file_name },
      });
      setDb((prev) => ({
        ...prev,
        mdr_documents: prev.mdr_documents.map((d) => (d.id === id ? updated : d)),
        mdr_document_revisions: revEntry
          ? [revEntry, ...prev.mdr_document_revisions]
          : prev.mdr_document_revisions,
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(async () => {
        const res = await sbUpdateById("mdr_documents", id, patch as Record<string, unknown>);
        if (res.ok && revEntry) {
          await sbInsert("mdr_document_revisions", revEntry as unknown as Record<string, unknown>);
        }
        return res;
      });
      persistAuditLog(audit);
      return { ok: true, message: `Documento ${existing.doc_code} actualizado.` };
    },
    [activeRole, activeUserName, buildAuditLog, db.mdr_documents, persistAuditLog, runRemoteSync]
  );

  const promoteMdrDocument: EdmsContextValue["promoteMdrDocument"] = useCallback(
    (id, nextRevision, summary) => {
      const existing = db.mdr_documents.find((d) => d.id === id);
      if (!existing) return { ok: false, message: "Documento no encontrado." };
      if ((nextRevision === "Rev. 0 AFC" || nextRevision === "As-Built") && !canPromoteToAfc(activeRole)) {
        return {
          ok: false,
          message: "Bloqueo RBAC: Solo Líder / Aprobador o Admin pueden promover entregables a Rev. 0 AFC / As-Built.",
        };
      }
      if (nextRevision === "Rev. B IFA" && !canCreateEngineering(activeRole)) {
        return { ok: false, message: "Sin permisos para emitir a Rev. B IFA." };
      }
      if (nextRevision === "Rev. 0 AFC") {
        const openCriticalOrMajor = (db.mdr_comments ?? []).filter(
          (c) =>
            c.document_id === id &&
            (c.severity === "Crítico" || c.severity === "Mayor") &&
            (c.status === "Abierto" || c.status === "Respondido")
        );
        if (openCriticalOrMajor.length > 0) {
          return {
            ok: false,
            message: `Bloqueo QA/QC (CRS): Cierra los ${openCriticalOrMajor.length} comentario(s) Crítico/Mayor pendientes en la Hoja CRS de ${existing.doc_code} antes de aprobar Rev. 0 AFC.`,
          };
        }
      }

      const now = new Date().toISOString();
      const nextStatus = getDefaultStatusForRevision(nextRevision);
      const patch: Partial<MdrDocument> = {
        revision: nextRevision,
        status: nextStatus,
        approved_by_name:
          nextRevision === "Rev. 0 AFC" || nextRevision === "As-Built"
            ? activeUserName
            : existing.approved_by_name,
        approved_at:
          nextRevision === "Rev. 0 AFC" || nextRevision === "As-Built" ? now : existing.approved_at,
      };
      const updated: MdrDocument = { ...existing, ...patch, updated_at: now };
      const revEntry: MdrDocumentRevision = {
        id: generateId(),
        document_id: id,
        revision: nextRevision,
        status: nextStatus,
        file_name: updated.file_name || `${updated.doc_code}_${nextRevision.replace(/\s+/g, "")}.pdf`,
        file_url: updated.file_url ?? null,
        change_summary: summary || `Promoción controlada de ${existing.revision} → ${nextRevision}.`,
        issued_by_name: activeUserName,
        created_at: now,
      };
      const audit = buildAuditLog({
        project_id: existing.project_id,
        table_name: "mdr_documents",
        record_id: id,
        record_label: existing.doc_code,
        action: "UPDATE",
        old_data: { revision: existing.revision, status: existing.status },
        new_data: { revision: nextRevision, status: nextStatus },
      });

      setDb((prev) => ({
        ...prev,
        mdr_documents: prev.mdr_documents.map((d) => (d.id === id ? updated : d)),
        mdr_document_revisions: [revEntry, ...prev.mdr_document_revisions],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(async () => {
        const res = await sbUpdateById("mdr_documents", id, patch as Record<string, unknown>);
        if (res.ok) {
          await sbInsert("mdr_document_revisions", revEntry as unknown as Record<string, unknown>);
        }
        return res;
      });
      persistAuditLog(audit);
      return { ok: true, message: `${existing.doc_code} promovido a ${nextRevision}.` };
    },
    [activeRole, activeUserName, buildAuditLog, db.mdr_comments, db.mdr_documents, persistAuditLog, runRemoteSync]
  );

  const bulkImportMdrDocuments: EdmsContextValue["bulkImportMdrDocuments"] = useCallback(
    (items) => {
      if (!canCreateEngineering(activeRole)) {
        return { ok: false, message: `El rol "${activeRole}" no tiene permisos para importar entregables.` };
      }
      if (items.length === 0) {
        return { ok: false, message: "No hay registros válidos para importar." };
      }
      const existingCodes = new Set(
        db.mdr_documents
          .filter((d) => d.project_id === activeProjectId)
          .map((d) => d.doc_code.toUpperCase())
      );
      const now = new Date().toISOString();
      const newDocs: MdrDocument[] = [];
      const newRevs: MdrDocumentRevision[] = [];

      for (const item of items) {
        const code = item.doc_code.trim().toUpperCase();
        if (existingCodes.has(code)) continue;
        existingCodes.add(code);
        const safeRev: DocRevision =
          activeRole === "engineer" &&
          (item.revision === "Rev. 0 AFC" || item.revision === "As-Built")
            ? "Rev. A"
            : item.revision;
        const doc: MdrDocument = {
          id: generateId(),
          project_id: activeProjectId,
          doc_code: code,
          title: item.title,
          discipline: item.discipline,
          phase: item.phase,
          revision: safeRev,
          status: item.status,
          responsible_name: item.responsible_name || activeUserName,
          planned_date: item.planned_date,
          weight_pct: item.weight_pct,
          file_name: null,
          file_url: null,
          notes: item.notes,
          created_at: now,
          updated_at: now,
        };
        newDocs.push(doc);
        newRevs.push({
          id: generateId(),
          document_id: doc.id,
          revision: safeRev,
          status: doc.status,
          file_name: `${doc.doc_code}_${safeRev.replace(/\s+/g, "")}.pdf`,
          file_url: null,
          change_summary: "Carga masiva desde Excel/CSV.",
          issued_by_name: activeUserName,
          created_at: now,
        });
      }

      if (newDocs.length === 0) {
        return { ok: false, message: "Todos los documentos del archivo ya existían en el MDR." };
      }

      const audit = buildAuditLog({
        project_id: activeProjectId,
        table_name: "mdr_documents",
        record_id: activeProjectId,
        record_label: `IMPORT-MDR (${newDocs.length})`,
        action: "INSERT",
        old_data: null,
        new_data: { imported_count: newDocs.length, codes: newDocs.slice(0, 10).map((d) => d.doc_code) },
      });

      setDb((prev) => ({
        ...prev,
        mdr_documents: [...newDocs, ...prev.mdr_documents],
        mdr_document_revisions: [...newRevs, ...prev.mdr_document_revisions],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));

      runRemoteSync(async () => {
        const res = await sbInsertBatch(
          "mdr_documents",
          newDocs as unknown as Record<string, unknown>[]
        );
        if (res.ok) {
          await sbInsertBatch(
            "mdr_document_revisions",
            newRevs as unknown as Record<string, unknown>[]
          );
        }
        return res;
      });
      persistAuditLog(audit);

      return { ok: true, message: `${newDocs.length} entregable(s) importados correctamente al MDR.` };
    },
    [activeProjectId, activeRole, activeUserName, buildAuditLog, db.mdr_documents, persistAuditLog, runRemoteSync]
  );

  const addMdrComment: EdmsContextValue["addMdrComment"] = useCallback(
    (documentId, input) => {
      if (activeRole === "viewer") {
        return { ok: false, message: "El rol Lector no puede emitir comentarios CRS." };
      }
      const doc = db.mdr_documents.find((d) => d.id === documentId);
      if (!doc) return { ok: false, message: "Documento no encontrado." };
      const existingForDoc = (db.mdr_comments ?? []).filter((c) => c.document_id === documentId);
      const nextNo =
        existingForDoc.length === 0
          ? 1
          : Math.max(...existingForDoc.map((c) => c.comment_no)) + 1;
      const now = new Date().toISOString();
      const comment: MdrComment = {
        id: generateId(),
        document_id: documentId,
        project_id: doc.project_id,
        revision: doc.revision,
        comment_no: nextNo,
        section_ref: input.section_ref.trim(),
        severity: input.severity,
        comment_text: input.comment_text.trim(),
        author_name: activeUserName,
        author_role: activeRole,
        contractor_response: "",
        responded_by_name: null,
        responded_at: null,
        status: "Abierto",
        closed_by_name: null,
        closed_at: null,
        created_at: now,
        updated_at: now,
      };
      const audit = buildAuditLog({
        project_id: doc.project_id,
        table_name: "mdr_comments",
        record_id: comment.id,
        record_label: `CRS #${nextNo} (${doc.doc_code})`,
        action: "INSERT",
        old_data: null,
        new_data: { severity: comment.severity, section_ref: comment.section_ref, status: comment.status },
      });
      setDb((prev) => ({
        ...prev,
        mdr_comments: [...(prev.mdr_comments ?? []), comment],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbInsert("mdr_comments", comment as unknown as Record<string, unknown>));
      persistAuditLog(audit);
      return { ok: true, message: `Comentario CRS #${nextNo} registrado en ${doc.doc_code}.` };
    },
    [activeRole, activeUserName, buildAuditLog, db.mdr_comments, db.mdr_documents, persistAuditLog, runRemoteSync]
  );

  const respondMdrComment: EdmsContextValue["respondMdrComment"] = useCallback(
    (commentId, contractorResponse) => {
      if (!canCreateEngineering(activeRole)) {
        return { ok: false, message: "Sin permisos para responder comentarios CRS." };
      }
      const existing = (db.mdr_comments ?? []).find((c) => c.id === commentId);
      if (!existing) return { ok: false, message: "Comentario CRS no encontrado." };
      const now = new Date().toISOString();
      const patch = {
        contractor_response: contractorResponse.trim(),
        responded_by_name: activeUserName,
        responded_at: now,
        status: "Respondido" as CrsStatus,
        updated_at: now,
      };
      const audit = buildAuditLog({
        project_id: existing.project_id,
        table_name: "mdr_comments",
        record_id: commentId,
        record_label: `CRS #${existing.comment_no}`,
        action: "UPDATE",
        old_data: { status: existing.status, contractor_response: existing.contractor_response },
        new_data: { status: patch.status, contractor_response: patch.contractor_response },
      });
      setDb((prev) => ({
        ...prev,
        mdr_comments: (prev.mdr_comments ?? []).map((c) =>
          c.id === commentId ? { ...c, ...patch } : c
        ),
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbUpdateById("mdr_comments", commentId, patch));
      persistAuditLog(audit);
      return { ok: true, message: `Respuesta guardada en CRS #${existing.comment_no}.` };
    },
    [activeRole, activeUserName, buildAuditLog, db.mdr_comments, persistAuditLog, runRemoteSync]
  );

  const setMdrCommentStatus: EdmsContextValue["setMdrCommentStatus"] = useCallback(
    (commentId, status) => {
      if (!canPromoteToAfc(activeRole)) {
        return { ok: false, message: "Solo Aprobador o Admin pueden cerrar o reabrir comentarios CRS." };
      }
      const existing = (db.mdr_comments ?? []).find((c) => c.id === commentId);
      if (!existing) return { ok: false, message: "Comentario CRS no encontrado." };
      const now = new Date().toISOString();
      const patch = {
        status,
        closed_by_name: status === "Cerrado" ? activeUserName : null,
        closed_at: status === "Cerrado" ? now : null,
        updated_at: now,
      };
      const audit = buildAuditLog({
        project_id: existing.project_id,
        table_name: "mdr_comments",
        record_id: commentId,
        record_label: `CRS #${existing.comment_no}`,
        action: "UPDATE",
        old_data: { status: existing.status },
        new_data: { status },
      });
      setDb((prev) => ({
        ...prev,
        mdr_comments: (prev.mdr_comments ?? []).map((c) =>
          c.id === commentId ? { ...c, ...patch } : c
        ),
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbUpdateById("mdr_comments", commentId, patch));
      persistAuditLog(audit);
      return { ok: true, message: `CRS #${existing.comment_no} actualizado a "${status}".` };
    },
    [activeRole, activeUserName, buildAuditLog, db.mdr_comments, persistAuditLog, runRemoteSync]
  );

  const deleteMdrDocument: EdmsContextValue["deleteMdrDocument"] = useCallback(
    (id) => {
      if (!canDeleteRecords(activeRole)) {
        return { ok: false, message: "Solo Admin o Aprobador pueden eliminar entregables del MDR." };
      }
      const existing = db.mdr_documents.find((d) => d.id === id);
      if (!existing) return { ok: false, message: "Documento no encontrado." };
      const audit = buildAuditLog({
        project_id: existing.project_id,
        table_name: "mdr_documents",
        record_id: id,
        record_label: existing.doc_code,
        action: "DELETE",
        old_data: { doc_code: existing.doc_code, title: existing.title },
        new_data: null,
      });
      setDb((prev) => ({
        ...prev,
        mdr_documents: prev.mdr_documents.filter((d) => d.id !== id),
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbDeleteById("mdr_documents", id));
      persistAuditLog(audit);
      return { ok: true, message: `Documento ${existing.doc_code} eliminado.` };
    },
    [activeRole, buildAuditLog, db.mdr_documents, persistAuditLog, runRemoteSync]
  );

  const createInstrument: EdmsContextValue["createInstrument"] = useCallback(
    (input) => {
      if (!canCreateEngineering(activeRole)) {
        return { ok: false, message: `El rol "${activeRole}" no puede crear Tags en el Instrument Index.` };
      }
      const cleanTag = input.tag.trim().toUpperCase();
      if (
        db.instruments.some(
          (i) => i.project_id === activeProjectId && i.tag.toLowerCase() === cleanTag.toLowerCase()
        )
      ) {
        return { ok: false, message: `El Tag ${cleanTag} ya existe en este proyecto.` };
      }
      const now = new Date().toISOString();
      const inst: Instrument = {
        ...input,
        id: generateId(),
        project_id: activeProjectId,
        tag: cleanTag,
        revision: activeRole === "engineer" ? "Rev. A" : input.revision,
        created_at: now,
        updated_at: now,
      };
      const audit = buildAuditLog({
        project_id: activeProjectId,
        table_name: "instruments",
        record_id: inst.id,
        record_label: inst.tag,
        action: "INSERT",
        old_data: null,
        new_data: { tag: inst.tag, system: inst.system, calibrated_range: inst.calibrated_range, revision: inst.revision },
      });
      setDb((prev) => ({
        ...prev,
        instruments: [inst, ...prev.instruments],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbInsert("instruments", inst as unknown as Record<string, unknown>));
      persistAuditLog(audit);
      return { ok: true, message: `Instrumento ${inst.tag} creado en Instrument Index.` };
    },
    [activeProjectId, activeRole, buildAuditLog, db.instruments, persistAuditLog, runRemoteSync]
  );

  const bulkImportInstruments: EdmsContextValue["bulkImportInstruments"] = useCallback(
    (items) => {
      if (!canCreateEngineering(activeRole)) {
        return { ok: false, message: `El rol "${activeRole}" no puede importar Tags.` };
      }
      if (items.length === 0) {
        return { ok: false, message: "No hay Tags válidos para importar." };
      }
      const existingTags = new Set(
        db.instruments
          .filter((i) => i.project_id === activeProjectId)
          .map((i) => i.tag.toUpperCase())
      );
      const now = new Date().toISOString();
      const newInstruments: Instrument[] = [];

      for (const item of items) {
        const cleanTag = item.tag.trim().toUpperCase();
        if (existingTags.has(cleanTag)) continue;
        existingTags.add(cleanTag);
        const safeRev: DocRevision =
          activeRole === "engineer" ? "Rev. A" : item.revision;
        newInstruments.push({
          id: generateId(),
          project_id: activeProjectId,
          tag: cleanTag,
          service: item.service,
          instrument_type: item.instrument_type,
          pid_ref: item.pid_ref,
          line_or_equipment: item.line_or_equipment,
          system: item.system,
          sil_level: item.sil_level,
          hazardous_area: item.hazardous_area,
          calibrated_range: item.calibrated_range,
          lrv: item.lrv,
          urv: item.urv,
          eng_unit: item.eng_unit,
          signal_protocol: item.signal_protocol,
          revision: safeRev,
          phase: item.phase,
          created_at: now,
          updated_at: now,
        });
      }

      if (newInstruments.length === 0) {
        return { ok: false, message: "Todos los Tags del archivo ya existían en este proyecto." };
      }

      const audit = buildAuditLog({
        project_id: activeProjectId,
        table_name: "instruments",
        record_id: activeProjectId,
        record_label: `IMPORT-TAGS (${newInstruments.length})`,
        action: "INSERT",
        old_data: null,
        new_data: {
          imported_count: newInstruments.length,
          tags: newInstruments.slice(0, 12).map((i) => i.tag),
        },
      });

      setDb((prev) => ({
        ...prev,
        instruments: [...newInstruments, ...prev.instruments],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));

      runRemoteSync(() =>
        sbInsertBatch("instruments", newInstruments as unknown as Record<string, unknown>[])
      );
      persistAuditLog(audit);

      return {
        ok: true,
        message: `${newInstruments.length} Tag(s) importados al Instrument Index ISA-5.1.`,
      };
    },
    [activeProjectId, activeRole, buildAuditLog, db.instruments, persistAuditLog, runRemoteSync]
  );

  const updateInstrument: EdmsContextValue["updateInstrument"] = useCallback(
    (id, patch) => {
      const existing = db.instruments.find((i) => i.id === id);
      if (!existing) return { ok: false, message: "Instrumento no encontrado." };
      if (!canEditRevision(activeRole, existing.revision)) {
        return {
          ok: false,
          message: `Bloqueo RLS EPC: El Tag ${existing.tag} está en ${existing.revision} y no puede ser editado por el rol "${activeRole}".`,
        };
      }
      const now = new Date().toISOString();
      const updated: Instrument = { ...existing, ...patch, updated_at: now };
      const audit = buildAuditLog({
        project_id: existing.project_id,
        table_name: "instruments",
        record_id: id,
        record_label: existing.tag,
        action: "UPDATE",
        old_data: {
          service: existing.service,
          system: existing.system,
          calibrated_range: existing.calibrated_range,
          revision: existing.revision,
        },
        new_data: {
          service: updated.service,
          system: updated.system,
          calibrated_range: updated.calibrated_range,
          revision: updated.revision,
        },
      });
      setDb((prev) => ({
        ...prev,
        instruments: prev.instruments.map((i) => (i.id === id ? updated : i)),
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbUpdateById("instruments", id, patch as Record<string, unknown>));
      persistAuditLog(audit);
      return { ok: true, message: `Tag ${existing.tag} actualizado correctamente.` };
    },
    [activeRole, buildAuditLog, db.instruments, persistAuditLog, runRemoteSync]
  );

  const promoteInstrument: EdmsContextValue["promoteInstrument"] = useCallback(
    (id, nextRevision) => {
      const existing = db.instruments.find((i) => i.id === id);
      if (!existing) return { ok: false, message: "Instrumento no encontrado." };
      if ((nextRevision === "Rev. 0 AFC" || nextRevision === "As-Built") && !canPromoteToAfc(activeRole)) {
        return {
          ok: false,
          message: "Bloqueo RBAC: Solo Aprobador o Admin pueden promover Tags a Rev. 0 AFC / As-Built.",
        };
      }
      if (nextRevision === "Rev. B IFA" && !canCreateEngineering(activeRole)) {
        return { ok: false, message: "Sin permisos para promover a Rev. B IFA." };
      }
      const now = new Date().toISOString();
      const audit = buildAuditLog({
        project_id: existing.project_id,
        table_name: "instruments",
        record_id: id,
        record_label: existing.tag,
        action: "UPDATE",
        old_data: { revision: existing.revision },
        new_data: { revision: nextRevision },
      });
      setDb((prev) => ({
        ...prev,
        instruments: prev.instruments.map((i) =>
          i.id === id ? { ...i, revision: nextRevision, updated_at: now } : i
        ),
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbUpdateById("instruments", id, { revision: nextRevision }));
      persistAuditLog(audit);
      return { ok: true, message: `Tag ${existing.tag} promovido a ${nextRevision}.` };
    },
    [activeRole, buildAuditLog, db.instruments, persistAuditLog, runRemoteSync]
  );

  const deleteInstrument: EdmsContextValue["deleteInstrument"] = useCallback(
    (id) => {
      if (!canDeleteRecords(activeRole)) {
        return { ok: false, message: "Solo Admin o Aprobador pueden eliminar Tags." };
      }
      const existing = db.instruments.find((i) => i.id === id);
      if (!existing) return { ok: false, message: "Instrumento no encontrado." };
      const audit = buildAuditLog({
        project_id: existing.project_id,
        table_name: "instruments",
        record_id: id,
        record_label: existing.tag,
        action: "DELETE",
        old_data: { tag: existing.tag, service: existing.service },
        new_data: null,
      });
      setDb((prev) => ({
        ...prev,
        instruments: prev.instruments.filter((i) => i.id !== id),
        instrument_datasheets: prev.instrument_datasheets.filter((d) => d.instrument_id !== id),
        loop_wirings: prev.loop_wirings.filter((l) => l.instrument_id !== id),
        loop_checks: prev.loop_checks.filter((lc) => lc.instrument_id !== id),
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbDeleteById("instruments", id));
      persistAuditLog(audit);
      return { ok: true, message: `Tag ${existing.tag} eliminado.` };
    },
    [activeRole, buildAuditLog, db.instruments, persistAuditLog, runRemoteSync]
  );

  const saveDatasheet: EdmsContextValue["saveDatasheet"] = useCallback(
    (instrumentId, data) => {
      const inst = db.instruments.find((i) => i.id === instrumentId);
      if (!inst) return { ok: false, message: "Instrumento no encontrado." };
      if (!canEditRevision(activeRole, inst.revision)) {
        return {
          ok: false,
          message: `Bloqueo EPC: No puedes modificar la Datasheet de ${inst.tag} porque está en ${inst.revision}.`,
        };
      }
      const existing = db.instrument_datasheets.find((d) => d.instrument_id === instrumentId);
      const now = new Date().toISOString();
      const record: InstrumentDatasheet = {
        ...data,
        id: existing?.id ?? generateId(),
        instrument_id: instrumentId,
        updated_at: now,
      };
      const audit = buildAuditLog({
        project_id: inst.project_id,
        table_name: "instrument_datasheets",
        record_id: record.id,
        record_label: record.doc_number,
        action: existing ? "UPDATE" : "INSERT",
        old_data: existing
          ? {
              wetted_parts_material: existing.wetted_parts_material,
              fail_action: existing.fail_action,
              manufacturer_model: existing.manufacturer_model,
            }
          : null,
        new_data: {
          wetted_parts_material: record.wetted_parts_material,
          fail_action: record.fail_action,
          manufacturer_model: record.manufacturer_model,
        },
      });
      setDb((prev) => ({
        ...prev,
        instrument_datasheets: existing
          ? prev.instrument_datasheets.map((d) => (d.instrument_id === instrumentId ? record : d))
          : [...prev.instrument_datasheets, record],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() =>
        sbUpsert(
          "instrument_datasheets",
          record as unknown as Record<string, unknown>,
          "instrument_id"
        )
      );
      persistAuditLog(audit);
      return { ok: true, message: `Datasheet ISA-20 (${record.doc_number}) guardada.` };
    },
    [activeRole, buildAuditLog, db.instrument_datasheets, db.instruments, persistAuditLog, runRemoteSync]
  );

  const createJunctionBox: EdmsContextValue["createJunctionBox"] = useCallback(
    (input) => {
      if (!canCreateEngineering(activeRole)) {
        return { ok: false, message: "Sin permisos para crear Cajas de Empalme (JB)." };
      }
      const jb: JunctionBox = {
        ...input,
        id: generateId(),
        project_id: activeProjectId,
        jb_tag: input.jb_tag.trim().toUpperCase(),
      };
      const audit = buildAuditLog({
        project_id: activeProjectId,
        table_name: "junction_boxes",
        record_id: jb.id,
        record_label: jb.jb_tag,
        action: "INSERT",
        old_data: null,
        new_data: { jb_tag: jb.jb_tag, system: jb.system, location: jb.location },
      });
      setDb((prev) => ({
        ...prev,
        junction_boxes: [...prev.junction_boxes, jb],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbInsert("junction_boxes", jb as unknown as Record<string, unknown>));
      persistAuditLog(audit);
      return { ok: true, message: `Junction Box ${jb.jb_tag} (${jb.system}) creada.` };
    },
    [activeProjectId, activeRole, buildAuditLog, persistAuditLog, runRemoteSync]
  );

  const createCable: EdmsContextValue["createCable"] = useCallback(
    (input) => {
      if (!canCreateEngineering(activeRole)) {
        return { ok: false, message: "Sin permisos para crear Cables." };
      }
      const cable: Cable = {
        ...input,
        id: generateId(),
        project_id: activeProjectId,
        cable_tag: input.cable_tag.trim().toUpperCase(),
      };
      const audit = buildAuditLog({
        project_id: activeProjectId,
        table_name: "cables",
        record_id: cable.id,
        record_label: cable.cable_tag,
        action: "INSERT",
        old_data: null,
        new_data: { cable_tag: cable.cable_tag, estimated_length_m: cable.estimated_length_m },
      });
      setDb((prev) => ({
        ...prev,
        cables: [...prev.cables, cable],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbInsert("cables", cable as unknown as Record<string, unknown>));
      persistAuditLog(audit);
      return { ok: true, message: `Cable ${cable.cable_tag} añadido al Cable Schedule.` };
    },
    [activeProjectId, activeRole, buildAuditLog, persistAuditLog, runRemoteSync]
  );

  const saveLoopWiring: EdmsContextValue["saveLoopWiring"] = useCallback(
    (instrumentId, data) => {
      const inst = db.instruments.find((i) => i.id === instrumentId);
      if (!inst) return { ok: false, message: "Instrumento no encontrado." };
      if (!canEditRevision(activeRole, inst.revision)) {
        return {
          ok: false,
          message: `Bloqueo EPC: El lazo de ${inst.tag} está en ${inst.revision} y no puede ser modificado por "${activeRole}".`,
        };
      }
      if (data.junction_box_id) {
        const jb = db.junction_boxes.find((j) => j.id === data.junction_box_id);
        const segCheck = validateBpcsSisSegregation(inst.system, jb?.system);
        if (!segCheck.valid) {
          return { ok: false, message: segCheck.message || "Error de segregación BPCS vs SIS." };
        }
      }

      const existing = db.loop_wirings.find((w) => w.instrument_id === instrumentId);
      const now = new Date().toISOString();
      const record: LoopWiring = {
        ...data,
        id: existing?.id ?? generateId(),
        instrument_id: instrumentId,
        updated_at: now,
      };
      const audit = buildAuditLog({
        project_id: inst.project_id,
        table_name: "loop_wirings",
        record_id: record.id,
        record_label: `LAZO-${inst.tag}`,
        action: existing ? "UPDATE" : "INSERT",
        old_data: existing
          ? { jb_terminals: existing.jb_terminals, io_card_channel: existing.io_card_channel, plc_tag_address: existing.plc_tag_address }
          : null,
        new_data: { jb_terminals: record.jb_terminals, io_card_channel: record.io_card_channel, plc_tag_address: record.plc_tag_address },
      });
      setDb((prev) => ({
        ...prev,
        loop_wirings: existing
          ? prev.loop_wirings.map((w) => (w.instrument_id === instrumentId ? record : w))
          : [...prev.loop_wirings, record],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() =>
        sbUpsert("loop_wirings", record as unknown as Record<string, unknown>, "instrument_id")
      );
      persistAuditLog(audit);
      return { ok: true, message: `Diagrama de Lazo ISA-5.4 guardado para ${inst.tag}.` };
    },
    [activeRole, buildAuditLog, db.instruments, db.junction_boxes, db.loop_wirings, persistAuditLog, runRemoteSync]
  );

  const createCeCause: EdmsContextValue["createCeCause"] = useCallback(
    (input) => {
      if (!canEditCauseEffect(activeRole)) {
        return { ok: false, message: "Sin permisos para editar la Matriz Causa-Efecto." };
      }
      const currentCount = db.ce_causes.filter((c) => c.project_id === activeProjectId).length;
      const cause: CeCause = {
        ...input,
        id: generateId(),
        project_id: activeProjectId,
        cause_tag: input.cause_tag.trim().toUpperCase(),
        row_order: currentCount + 1,
      };
      const audit = buildAuditLog({
        project_id: activeProjectId,
        table_name: "ce_causes",
        record_id: cause.id,
        record_label: cause.cause_tag,
        action: "INSERT",
        old_data: null,
        new_data: { cause_tag: cause.cause_tag, trip_setpoint: cause.trip_setpoint, sil_rating: cause.sil_rating },
      });
      setDb((prev) => ({
        ...prev,
        ce_causes: [...prev.ce_causes, cause],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbInsert("ce_causes", cause as unknown as Record<string, unknown>));
      persistAuditLog(audit);
      return { ok: true, message: `Causa ${cause.cause_tag} agregada a la Matriz C&E.` };
    },
    [activeProjectId, activeRole, buildAuditLog, db.ce_causes, persistAuditLog, runRemoteSync]
  );

  const createCeEffect: EdmsContextValue["createCeEffect"] = useCallback(
    (input) => {
      if (!canEditCauseEffect(activeRole)) {
        return { ok: false, message: "Sin permisos para editar la Matriz Causa-Efecto." };
      }
      const currentCount = db.ce_effects.filter((e) => e.project_id === activeProjectId).length;
      const effect: CeEffect = {
        ...input,
        id: generateId(),
        project_id: activeProjectId,
        effect_tag: input.effect_tag.trim().toUpperCase(),
        col_order: currentCount + 1,
      };
      const audit = buildAuditLog({
        project_id: activeProjectId,
        table_name: "ce_effects",
        record_id: effect.id,
        record_label: effect.effect_tag,
        action: "INSERT",
        old_data: null,
        new_data: { effect_tag: effect.effect_tag, safe_state: effect.safe_state },
      });
      setDb((prev) => ({
        ...prev,
        ce_effects: [...prev.ce_effects, effect],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbInsert("ce_effects", effect as unknown as Record<string, unknown>));
      persistAuditLog(audit);
      return { ok: true, message: `Efecto ${effect.effect_tag} agregado a la Matriz C&E.` };
    },
    [activeProjectId, activeRole, buildAuditLog, db.ce_effects, persistAuditLog, runRemoteSync]
  );

  const toggleCeIntersection: EdmsContextValue["toggleCeIntersection"] = useCallback(
    (causeId, effectId, action) => {
      if (!canEditCauseEffect(activeRole)) {
        return { ok: false, message: "Bloqueo RBAC: Tu rol actual no puede modificar intersecciones SIS." };
      }
      const cause = db.ce_causes.find((c) => c.id === causeId);
      const effect = db.ce_effects.find((e) => e.id === effectId);
      const existing = db.ce_intersections.find(
        (it) => it.cause_id === causeId && it.effect_id === effectId
      );
      const audit = buildAuditLog({
        project_id: cause?.project_id ?? activeProjectId,
        table_name: "ce_intersections",
        record_id: `${causeId}:${effectId}`,
        record_label: `${cause?.cause_tag ?? "?"} → ${effect?.effect_tag ?? "?"}`,
        action: action ? (existing ? "UPDATE" : "INSERT") : "DELETE",
        old_data: existing ? { action: existing.action } : null,
        new_data: action ? { action } : null,
      });

      setDb((prev) => {
        const filtered = prev.ce_intersections.filter(
          (it) => !(it.cause_id === causeId && it.effect_id === effectId)
        );
        const nextList = action ? [...filtered, { cause_id: causeId, effect_id: effectId, action }] : filtered;
        return {
          ...prev,
          ce_intersections: nextList,
          audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
        };
      });
      runRemoteSync(() => sbSetCeIntersection(causeId, effectId, action));
      persistAuditLog(audit);
      return { ok: true, message: "Intersección C&E actualizada." };
    },
    [activeProjectId, activeRole, buildAuditLog, db.ce_causes, db.ce_effects, db.ce_intersections, persistAuditLog, runRemoteSync]
  );

  const saveLoopCheck: EdmsContextValue["saveLoopCheck"] = useCallback(
    (instrumentId, data, certify = false) => {
      if (!canExecuteLoopCheck(activeRole)) {
        return {
          ok: false,
          message: "Bloqueo RBAC: Solo Técnico de Comisionamiento, Aprobador o Admin pueden ejecutar Loop Checks.",
        };
      }
      const inst = db.instruments.find((i) => i.id === instrumentId);
      if (!inst) return { ok: false, message: "Instrumento no encontrado." };

      const existing = db.loop_checks.find((lc) => lc.instrument_id === instrumentId);
      const merged: LoopCheck = {
        id: existing?.id ?? generateId(),
        instrument_id: instrumentId,
        chk_mechanical_mounting: data.chk_mechanical_mounting ?? existing?.chk_mechanical_mounting ?? false,
        chk_atex_certification: data.chk_atex_certification ?? existing?.chk_atex_certification ?? false,
        chk_continuity_megger: data.chk_continuity_megger ?? existing?.chk_continuity_megger ?? false,
        chk_tubing_leak_test: data.chk_tubing_leak_test ?? existing?.chk_tubing_leak_test ?? false,
        point_0_ma: data.point_0_ma !== undefined ? data.point_0_ma : (existing?.point_0_ma ?? null),
        point_25_ma: data.point_25_ma !== undefined ? data.point_25_ma : (existing?.point_25_ma ?? null),
        point_50_ma: data.point_50_ma !== undefined ? data.point_50_ma : (existing?.point_50_ma ?? null),
        point_75_ma: data.point_75_ma !== undefined ? data.point_75_ma : (existing?.point_75_ma ?? null),
        point_100_ma: data.point_100_ma !== undefined ? data.point_100_ma : (existing?.point_100_ma ?? null),
        max_error_pct: null,
        test_equipment: data.test_equipment ?? existing?.test_equipment ?? "",
        engineer_name: data.engineer_name ?? existing?.engineer_name ?? activeUserName,
        signature_url: data.signature_url !== undefined ? data.signature_url : (existing?.signature_url ?? null),
        is_certified: existing?.is_certified ?? false,
        certified_at: existing?.certified_at ?? null,
        updated_at: new Date().toISOString(),
      };

      const evaluation = evaluateLoopCheck(merged);
      merged.max_error_pct = evaluation.maxErrorPct;

      if (certify) {
        if (!evaluation.canCertify) {
          return {
            ok: false,
            message: `No se puede certificar: ${evaluation.blockingReasons[0]}`,
          };
        }
        merged.is_certified = true;
        merged.certified_at = new Date().toISOString();
      }

      const audit = buildAuditLog({
        project_id: inst.project_id,
        table_name: "loop_checks",
        record_id: merged.id,
        record_label: inst.tag,
        action: existing ? "UPDATE" : "INSERT",
        old_data: existing
          ? { is_certified: existing.is_certified, max_error_pct: existing.max_error_pct }
          : null,
        new_data: {
          is_certified: merged.is_certified,
          max_error_pct: merged.max_error_pct,
          promoted_as_built: certify,
        },
      });

      setDb((prev) => ({
        ...prev,
        loop_checks: existing
          ? prev.loop_checks.map((lc) => (lc.instrument_id === instrumentId ? merged : lc))
          : [...prev.loop_checks, merged],
        instruments: certify
          ? prev.instruments.map((i) =>
              i.id === instrumentId
                ? { ...i, revision: "As-Built", phase: "Comisionamiento", updated_at: merged.updated_at }
                : i
            )
          : prev.instruments,
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));

      const currentlyOffline = typeof navigator !== "undefined" && !navigator.onLine;
      if (dataMode === "supabase" && currentlyOffline) {
        const queueItem: OfflineLoopCheckQueueItem = {
          id: `lc_${instrumentId}`,
          createdAt: new Date().toISOString(),
          type: certify ? "loop_check_certify" : "loop_check_save",
          projectId: inst.project_id,
          instrumentId,
          instrumentTag: inst.tag,
          loopCheck: merged,
          signatureDataUrl:
            merged.signature_url && merged.signature_url.startsWith("data:image/png;base64,")
              ? merged.signature_url
              : null,
          auditLog: audit,
          attempts: 0,
          lastError: null,
        };
        void idbUpsertOutboxItem(queueItem).then(async () => {
          const all = await idbGetOutbox();
          setOfflineQueue(all);
        });
        return {
          ok: true,
          message: certify
            ? `Sin conexión: Certificación As-Built de ${inst.tag} encolada en IndexedDB. Se sincronizará automáticamente al recuperar señal.`
            : `Sin conexión: Borrador de ${inst.tag} guardado en Cola Offline (IndexedDB).`,
        };
      }

      runRemoteSync(async () => {
        if (certify) {
          const draftPayload = { ...merged, is_certified: false, certified_at: null };
          const upRes = await sbUpsert(
            "loop_checks",
            draftPayload as unknown as Record<string, unknown>,
            "instrument_id"
          );
          if (!upRes.ok) return upRes;
          const rpcRes = await sbCertifyLoopCheckRpc(instrumentId);
          if (rpcRes.usedRpc) return rpcRes;
          // Fallback si 003_strict_auth_rls.sql aún no se ha aplicado
          const certRes = await sbUpsert(
            "loop_checks",
            merged as unknown as Record<string, unknown>,
            "instrument_id"
          );
          if (certRes.ok) {
            await sbUpdateById("instruments", instrumentId, {
              revision: "As-Built",
              phase: "Comisionamiento",
            });
          }
          return certRes;
        }
        return sbUpsert(
          "loop_checks",
          merged as unknown as Record<string, unknown>,
          "instrument_id"
        );
      });
      persistAuditLog(audit);

      return {
        ok: true,
        message: certify
          ? `Loop Check de ${inst.tag} CERTIFICADO (Error máx: ${merged.max_error_pct}%) y promovido a As-Built.`
          : `Borrador de Loop Check guardado para ${inst.tag}.`,
      };
    },
    [activeRole, activeUserName, buildAuditLog, dataMode, db.instruments, db.loop_checks, persistAuditLog, runRemoteSync]
  );

  const addProjectMember: EdmsContextValue["addProjectMember"] = useCallback(
    (input) => {
      if (activeRole !== "admin") {
        return { ok: false, message: "Solo el Administrador EPC puede agregar miembros al proyecto." };
      }
      const member: ProjectMember = {
        id: generateId(),
        project_id: activeProjectId,
        user_id: generateId(),
        full_name: input.full_name.trim(),
        email: input.email.trim().toLowerCase(),
        role: input.role,
        created_at: new Date().toISOString(),
      };
      const audit = buildAuditLog({
        project_id: activeProjectId,
        table_name: "project_members",
        record_id: member.id,
        record_label: member.full_name,
        action: "INSERT",
        old_data: null,
        new_data: { full_name: member.full_name, role: member.role },
      });
      setDb((prev) => ({
        ...prev,
        project_members: [...prev.project_members, member],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbInsert("project_members", member as unknown as Record<string, unknown>));
      persistAuditLog(audit);
      return { ok: true, message: `${member.full_name} agregado como ${member.role}.` };
    },
    [activeProjectId, activeRole, buildAuditLog, persistAuditLog, runRemoteSync]
  );

  const updateMemberRole: EdmsContextValue["updateMemberRole"] = useCallback(
    (memberId, role) => {
      if (activeRole !== "admin") {
        return { ok: false, message: "Solo el Administrador EPC puede cambiar roles RBAC." };
      }
      const existing = db.project_members.find((m) => m.id === memberId);
      if (!existing) return { ok: false, message: "Miembro no encontrado." };
      const audit = buildAuditLog({
        project_id: existing.project_id,
        table_name: "project_members",
        record_id: memberId,
        record_label: existing.full_name,
        action: "UPDATE",
        old_data: { role: existing.role },
        new_data: { role },
      });
      setDb((prev) => ({
        ...prev,
        project_members: prev.project_members.map((m) => (m.id === memberId ? { ...m, role } : m)),
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbUpdateById("project_members", memberId, { role }));
      persistAuditLog(audit);
      return { ok: true, message: `Rol de ${existing.full_name} actualizado a ${role}.` };
    },
    [activeRole, buildAuditLog, db.project_members, persistAuditLog, runRemoteSync]
  );

  const savePeriodicReport: EdmsContextValue["savePeriodicReport"] = useCallback(
    (input) => {
      if (activeRole === "viewer") {
        return { ok: false, message: "El rol Lector no puede guardar cortes históricos de informes." };
      }
      const now = new Date().toISOString();
      const report: PeriodicReport = {
        ...input,
        id: generateId(),
        project_id: activeProjectId,
        report_code: input.report_code.trim().toUpperCase(),
        generated_by_name: activeUserName,
        generated_by_role: activeRole,
        snapshot_data: input.snapshot_data ?? null,
        created_at: now,
      };
      const audit = buildAuditLog({
        project_id: activeProjectId,
        table_name: "periodic_reports",
        record_id: report.id,
        record_label: report.report_code,
        action: "INSERT",
        old_data: null,
        new_data: {
          periodicity: report.periodicity,
          period: `${report.period_start} a ${report.period_end}`,
          weighted_progress_pct: report.weighted_progress_pct,
          changes_count: report.changes_count,
        },
      });
      setDb((prev) => ({
        ...prev,
        periodic_reports: [report, ...(prev.periodic_reports ?? [])],
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() =>
        sbInsert("periodic_reports", report as unknown as Record<string, unknown>)
      );
      persistAuditLog(audit);
      return {
        ok: true,
        message: `Corte ${report.report_code} (${report.periodicity}) guardado en el histórico.`,
      };
    },
    [activeProjectId, activeRole, activeUserName, buildAuditLog, persistAuditLog, runRemoteSync]
  );

  const deletePeriodicReport: EdmsContextValue["deletePeriodicReport"] = useCallback(
    (id) => {
      if (!canDeleteRecords(activeRole)) {
        return { ok: false, message: "Solo Admin o Aprobador pueden eliminar cortes históricos." };
      }
      const existing = (db.periodic_reports ?? []).find((r) => r.id === id);
      if (!existing) return { ok: false, message: "Informe no encontrado." };
      const audit = buildAuditLog({
        project_id: existing.project_id,
        table_name: "periodic_reports",
        record_id: id,
        record_label: existing.report_code,
        action: "DELETE",
        old_data: { report_code: existing.report_code, periodicity: existing.periodicity },
        new_data: null,
      });
      setDb((prev) => ({
        ...prev,
        periodic_reports: (prev.periodic_reports ?? []).filter((r) => r.id !== id),
        audit_logs: [audit, ...prev.audit_logs].slice(0, 300),
      }));
      runRemoteSync(() => sbDeleteById("periodic_reports", id));
      persistAuditLog(audit);
      return { ok: true, message: `Informe ${existing.report_code} eliminado del histórico.` };
    },
    [activeRole, buildAuditLog, db.periodic_reports, persistAuditLog, runRemoteSync]
  );

  const value: EdmsContextValue = {
    db,
    dataMode,
    authLoading,
    authUser,
    rlsStrictReady,
    syncStatus,
    syncError,
    isOnline,
    offlineQueue,
    isSyncingOutbox,
    syncOfflineQueueNow,
    discardOfflineItem,
    activeProjectId: activeProject.id,
    activeProject,
    activePhaseFilter,
    activeRole,
    activeUserName,
    setActiveProjectId,
    setActivePhaseFilter,
    setActiveRole,
    updateUserProfileName,
    signOut,
    resetDemoData,
    refreshFromSupabase,
    createProject,
    updateProjectPhase,
    createMdrDocument,
    bulkImportMdrDocuments,
    updateMdrDocument,
    promoteMdrDocument,
    deleteMdrDocument,
    addMdrComment,
    respondMdrComment,
    setMdrCommentStatus,
    createInstrument,
    bulkImportInstruments,
    updateInstrument,
    promoteInstrument,
    deleteInstrument,
    saveDatasheet,
    createJunctionBox,
    createCable,
    saveLoopWiring,
    createCeCause,
    createCeEffect,
    toggleCeIntersection,
    saveLoopCheck,
    addProjectMember,
    updateMemberRole,
    savePeriodicReport,
    deletePeriodicReport,
  };

  return <EdmsContext.Provider value={value}>{children}</EdmsContext.Provider>;
}

export function useEdms() {
  const ctx = useContext(EdmsContext);
  if (!ctx) throw new Error("useEdms debe usarse dentro de EdmsProvider");
  return ctx;
}
