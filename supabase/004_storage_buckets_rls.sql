-- ============================================================================
-- SPI-CORE EDMS: PASO 2 PRODUCCIÓN — SUPABASE STORAGE PRIVADO + RLS POR PROYECTO
-- Proyecto: Ingenieria-EDMS (https://xagmkzfkiddupwepnsvi.supabase.co)
-- Ejecutar en: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

-- 1. CREAR BUCKETS PRIVADOS (PLANOS/DOCUMENTOS MDR Y FIRMAS PNG DE COMISIONAMIENTO)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
(
    'edms-documents',
    'edms-documents',
    FALSE,
    26214400, -- 25 MB
    ARRAY[
        'application/pdf',
        'image/svg+xml',
        'image/png',
        'image/jpeg',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-excel',
        'text/csv',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/octet-stream' -- DWG / DXF / planos CAD
    ]
),
(
    'edms-signatures',
    'edms-signatures',
    FALSE,
    5242880, -- 5 MB
    ARRAY['image/png', 'image/jpeg', 'image/svg+xml', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. HELPER SEGURO PARA EXTRAER project_id DEL PRIMER SEGMENTO DE LA RUTA
-- Convención de ruta: {project_id}/{doc_code_o_instrument_id}/{archivo}
CREATE OR REPLACE FUNCTION public.storage_extract_project_id(p_object_name TEXT)
RETURNS UUID
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_first TEXT;
BEGIN
    v_first := SPLIT_PART(COALESCE(p_object_name, ''), '/', 1);
    IF v_first ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RETURN v_first::UUID;
    END IF;
    RETURN NULL;
END;
$$;

-- 3. POLÍTICAS RLS EN storage.objects PARA BUCKET edms-documents
DROP POLICY IF EXISTS "edms_docs_select" ON storage.objects;
DROP POLICY IF EXISTS "edms_docs_insert" ON storage.objects;
DROP POLICY IF EXISTS "edms_docs_update" ON storage.objects;
DROP POLICY IF EXISTS "edms_docs_delete" ON storage.objects;

CREATE POLICY "edms_docs_select" ON storage.objects
FOR SELECT TO authenticated
USING (
    bucket_id = 'edms-documents'
    AND public.has_project_role(
        public.storage_extract_project_id(name),
        ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]
    )
);

CREATE POLICY "edms_docs_insert" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'edms-documents'
    AND public.has_project_role(
        public.storage_extract_project_id(name),
        ARRAY['admin','approver','engineer']::project_role_enum[]
    )
);

CREATE POLICY "edms_docs_update" ON storage.objects
FOR UPDATE TO authenticated
USING (
    bucket_id = 'edms-documents'
    AND public.has_project_role(
        public.storage_extract_project_id(name),
        ARRAY['admin','approver','engineer']::project_role_enum[]
    )
);

CREATE POLICY "edms_docs_delete" ON storage.objects
FOR DELETE TO authenticated
USING (
    bucket_id = 'edms-documents'
    AND public.has_project_role(
        public.storage_extract_project_id(name),
        ARRAY['admin','approver']::project_role_enum[]
    )
);

-- 4. POLÍTICAS RLS EN storage.objects PARA BUCKET edms-signatures
DROP POLICY IF EXISTS "edms_sigs_select" ON storage.objects;
DROP POLICY IF EXISTS "edms_sigs_insert" ON storage.objects;
DROP POLICY IF EXISTS "edms_sigs_update" ON storage.objects;
DROP POLICY IF EXISTS "edms_sigs_delete" ON storage.objects;

CREATE POLICY "edms_sigs_select" ON storage.objects
FOR SELECT TO authenticated
USING (
    bucket_id = 'edms-signatures'
    AND public.has_project_role(
        public.storage_extract_project_id(name),
        ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]
    )
);

CREATE POLICY "edms_sigs_insert" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'edms-signatures'
    AND public.has_project_role(
        public.storage_extract_project_id(name),
        ARRAY['admin','approver','commissioning']::project_role_enum[]
    )
);

CREATE POLICY "edms_sigs_update" ON storage.objects
FOR UPDATE TO authenticated
USING (
    bucket_id = 'edms-signatures'
    AND public.has_project_role(
        public.storage_extract_project_id(name),
        ARRAY['admin','approver','commissioning']::project_role_enum[]
    )
);

CREATE POLICY "edms_sigs_delete" ON storage.objects
FOR DELETE TO authenticated
USING (
    bucket_id = 'edms-signatures'
    AND public.has_project_role(
        public.storage_extract_project_id(name),
        ARRAY['admin','approver']::project_role_enum[]
    )
);
