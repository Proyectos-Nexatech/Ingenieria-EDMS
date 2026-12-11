import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { EdmsDatabase } from "@/lib/types/edms";

/**
 * Adaptador Supabase completo (Auth + CRUD + RPCs seguras).
 */
export function isSupabaseModeEnabled(): boolean {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
  return (
    process.env.NEXT_PUBLIC_DATA_MODE === "supabase" &&
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) &&
    Boolean(key) &&
    !key.startsWith("PEGA_AQUI")
  );
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseModeEnabled()) return null;
  if (!cachedClient) {
    const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
    const baseUrl = rawUrl.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
    cachedClient = createClient(
      baseUrl,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim()
    );
  }
  return cachedClient;
}

export interface SupabaseSyncResult {
  ok: boolean;
  error?: string;
}

export async function sbBootstrapMembership(
  fullName?: string
): Promise<{ installed: boolean; ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { installed: false, ok: true };

  const { error } = await client.rpc("bootstrap_current_user_membership", {
    p_full_name: fullName || null,
  });

  if (error) {
    // Si 003_strict_auth_rls.sql aún no fue ejecutado en Supabase
    if (error.message.includes("Could not find the function") || error.code === "PGRST202") {
      return { installed: false, ok: true };
    }
    return { installed: true, ok: false, error: error.message };
  }
  return { installed: true, ok: true };
}

export async function sbCertifyLoopCheckRpc(
  instrumentId: string
): Promise<{ usedRpc: boolean; ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { usedRpc: false, ok: true };

  const { error } = await client.rpc("certify_loop_check", {
    p_instrument_id: instrumentId,
  });

  if (error) {
    if (error.message.includes("Could not find the function") || error.code === "PGRST202") {
      return { usedRpc: false, ok: true };
    }
    return { usedRpc: true, ok: false, error: error.message };
  }
  return { usedRpc: true, ok: true };
}

export async function fetchEdmsSnapshotFromSupabase(): Promise<{
  data: Partial<EdmsDatabase> | null;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) return { data: null };

  const [
    projects,
    project_members,
    mdr_documents,
    mdr_document_revisions,
    mdr_comments,
    periodic_reports,
    instruments,
    instrument_datasheets,
    junction_boxes,
    cables,
    loop_wirings,
    ce_causes,
    ce_effects,
    ce_intersections,
    loop_checks,
    audit_logs,
  ] = await Promise.all([
    client.from("projects").select("*").order("created_at", { ascending: true }),
    client.from("project_members").select("*").order("created_at", { ascending: true }),
    client.from("mdr_documents").select("*").order("doc_code", { ascending: true }),
    client.from("mdr_document_revisions").select("*").order("created_at", { ascending: false }),
    client.from("mdr_comments").select("*").order("comment_no", { ascending: true }),
    client.from("periodic_reports").select("*").order("created_at", { ascending: false }),
    client.from("instruments").select("*").order("tag", { ascending: true }),
    client.from("instrument_datasheets").select("*"),
    client.from("junction_boxes").select("*").order("jb_tag", { ascending: true }),
    client.from("cables").select("*").order("cable_tag", { ascending: true }),
    client.from("loop_wirings").select("*"),
    client.from("ce_causes").select("*").order("row_order", { ascending: true }),
    client.from("ce_effects").select("*").order("col_order", { ascending: true }),
    client.from("ce_intersections").select("*"),
    client.from("loop_checks").select("*"),
    client.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(200),
  ]);

  if (projects.error) {
    return { data: null, error: projects.error.message };
  }

  return {
    data: {
      projects: projects.data ?? [],
      project_members: project_members.data ?? [],
      mdr_documents: mdr_documents.data ?? [],
      mdr_document_revisions: mdr_document_revisions.data ?? [],
      mdr_comments: mdr_comments.error ? [] : (mdr_comments.data ?? []),
      periodic_reports: periodic_reports.error ? [] : (periodic_reports.data ?? []),
      instruments: instruments.data ?? [],
      instrument_datasheets: instrument_datasheets.data ?? [],
      junction_boxes: junction_boxes.data ?? [],
      cables: cables.data ?? [],
      loop_wirings: loop_wirings.data ?? [],
      ce_causes: ce_causes.data ?? [],
      ce_effects: ce_effects.data ?? [],
      ce_intersections: ce_intersections.data ?? [],
      loop_checks: loop_checks.data ?? [],
      audit_logs: audit_logs.data ?? [],
    },
  };
}

export async function sbInsert(
  table: string,
  row: Record<string, unknown>
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: true };
  const { error } = await client.from(table).insert(row);
  if (error) return { ok: false, error: `[${table}] ${error.message}` };
  return { ok: true };
}

export async function sbInsertBatch(
  table: string,
  rows: Record<string, unknown>[]
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client || rows.length === 0) return { ok: true };
  const { error } = await client.from(table).insert(rows);
  if (error) return { ok: false, error: `[${table}] ${error.message}` };
  return { ok: true };
}

export async function sbUpdateById(
  table: string,
  id: string,
  patch: Record<string, unknown>
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: true };
  const { error } = await client.from(table).update(patch).eq("id", id);
  if (error) return { ok: false, error: `[${table}] ${error.message}` };
  return { ok: true };
}

export async function sbUpsert(
  table: string,
  row: Record<string, unknown>,
  onConflict: string
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: true };
  const { error } = await client.from(table).upsert(row, { onConflict });
  if (error) return { ok: false, error: `[${table}] ${error.message}` };
  return { ok: true };
}

export async function sbDeleteById(table: string, id: string): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: true };
  const { error } = await client.from(table).delete().eq("id", id);
  if (error) return { ok: false, error: `[${table}] ${error.message}` };
  return { ok: true };
}

export async function sbSetCeIntersection(
  causeId: string,
  effectId: string,
  action: string | null
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: true };
  if (action) {
    const { error } = await client
      .from("ce_intersections")
      .upsert(
        { cause_id: causeId, effect_id: effectId, action },
        { onConflict: "cause_id,effect_id" }
      );
    if (error) return { ok: false, error: `[ce_intersections] ${error.message}` };
    return { ok: true };
  }
  const { error } = await client
    .from("ce_intersections")
    .delete()
    .eq("cause_id", causeId)
    .eq("effect_id", effectId);
  if (error) return { ok: false, error: `[ce_intersections] ${error.message}` };
  return { ok: true };
}

// ============================================================================
// SUPABASE STORAGE (BUCKETS PRIVADOS: edms-documents & edms-signatures)
// Convención canónica en BD: storage://{bucket}/{project_id}/{folder}/{filename}
// ============================================================================

export const STORAGE_PREFIX = "storage://";

export function isStorageUri(url?: string | null): boolean {
  return Boolean(url && url.startsWith(STORAGE_PREFIX));
}

function parseStorageUri(uri: string): { bucket: string; path: string } | null {
  if (!uri.startsWith(STORAGE_PREFIX)) return null;
  const rest = uri.slice(STORAGE_PREFIX.length);
  const slashIdx = rest.indexOf("/");
  if (slashIdx <= 0) return null;
  return {
    bucket: rest.slice(0, slashIdx),
    path: rest.slice(slashIdx + 1),
  };
}

function sanitizeFileName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 120);
}

export async function sbUploadMdrFile(
  projectId: string,
  docCode: string,
  file: File
): Promise<{ ok: boolean; storageUri?: string; fileName?: string; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    // Modo local: fallback a Blob URL temporal
    return {
      ok: true,
      storageUri: URL.createObjectURL(file),
      fileName: file.name,
    };
  }

  const safeDoc = sanitizeFileName(docCode || "DOC");
  const safeFile = sanitizeFileName(file.name);
  const path = `${projectId}/${safeDoc}/${Date.now()}_${safeFile}`;

  const { error } = await client.storage.from("edms-documents").upload(path, file, {
    cacheControl: "3600",
    upsert: false,
    contentType: file.type || "application/octet-stream",
  });

  if (error) {
    const hint = error.message.toLowerCase().includes("bucket")
      ? " Ejecuta supabase/004_storage_buckets_rls.sql en el SQL Editor de Supabase para crear los buckets privados."
      : "";
    return { ok: false, error: `Error subiendo archivo: ${error.message}.${hint}` };
  }

  return {
    ok: true,
    storageUri: `${STORAGE_PREFIX}edms-documents/${path}`,
    fileName: file.name,
  };
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",");
  const mimeMatch = /data:(.*?);/.exec(header || "");
  const mime = mimeMatch ? mimeMatch[1] : "image/png";
  const binary = atob(base64 || "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function sbUploadSignaturePng(
  projectId: string,
  instrumentId: string,
  dataUrl: string
): Promise<{ ok: boolean; storageUri?: string; error?: string }> {
  const client = getSupabaseClient();
  if (!client || !dataUrl.startsWith("data:image/png;base64,")) {
    return { ok: true, storageUri: dataUrl };
  }

  const blob = dataUrlToBlob(dataUrl);
  const path = `${projectId}/${instrumentId}/${Date.now()}_signature.png`;

  const { error } = await client.storage.from("edms-signatures").upload(path, blob, {
    cacheControl: "3600",
    upsert: true,
    contentType: "image/png",
  });

  if (error) {
    const hint = error.message.toLowerCase().includes("bucket")
      ? " Ejecuta supabase/004_storage_buckets_rls.sql en el SQL Editor de Supabase."
      : "";
    return { ok: false, error: `Error subiendo firma PNG: ${error.message}.${hint}` };
  }

  return {
    ok: true,
    storageUri: `${STORAGE_PREFIX}edms-signatures/${path}`,
  };
}

export async function sbCreateSignedUrl(
  urlOrUri?: string | null,
  expiresInSeconds = 3600
): Promise<{ ok: boolean; url?: string; error?: string }> {
  if (!urlOrUri) return { ok: false, error: "Sin archivo asociado." };
  if (!isStorageUri(urlOrUri)) {
    return { ok: true, url: urlOrUri };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: "Supabase no está activo para resolver URLs privadas." };
  }
  const parsed = parseStorageUri(urlOrUri);
  if (!parsed) return { ok: false, error: "Ruta de Storage inválida." };

  const { data, error } = await client.storage
    .from(parsed.bucket)
    .createSignedUrl(parsed.path, expiresInSeconds);

  if (error || !data?.signedUrl) {
    return { ok: false, error: error?.message || "No se pudo generar URL firmada." };
  }
  return { ok: true, url: data.signedUrl };
}
