-- ============================================================================
-- SPI-CORE EDMS: PASO 1 PRODUCCIÓN — SUPABASE AUTH + RLS ESTRICTO POR ROL EPC
-- Proyecto: Ingenieria-EDMS (https://xagmkzfkiddupwepnsvi.supabase.co)
-- Ejecutar en: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

-- 1. FUNCIÓN HELPER RBAC BASADA EN auth.uid()
CREATE OR REPLACE FUNCTION public.has_project_role(
    p_project_id UUID,
    p_roles project_role_enum[]
)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.project_members pm
        WHERE pm.project_id = p_project_id
          AND pm.user_id = auth.uid()
          AND pm.role = ANY(p_roles)
    );
$$;

-- 2. VINCULACIÓN AUTOMÁTICA DE USUARIO AUTENTICADO A PROYECTOS (EVITA LOCKOUT)
-- - Si su correo ya fue pre-asignado en project_members, vincula su auth.uid() y hereda su rol.
-- - Si es el PRIMER usuario real en registrarse, se le asigna rol 'admin' en los proyectos existentes.
-- - Cualquier usuario nuevo sin invitación previa entra como 'viewer' en el proyecto base hasta que un admin le cambie el rol.
CREATE OR REPLACE FUNCTION public.bootstrap_current_user_membership(
    p_full_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_email TEXT;
    v_name TEXT;
    v_linked_count INT := 0;
    v_has_real_admin BOOLEAN := FALSE;
    v_assigned_role project_role_enum := 'viewer';
    v_proj RECORD;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Usuario no autenticado.';
    END IF;

    SELECT
        LOWER(COALESCE(u.email, '')),
        COALESCE(
            NULLIF(TRIM(p_full_name), ''),
            NULLIF(TRIM(u.raw_user_meta_data->>'full_name'), ''),
            SPLIT_PART(COALESCE(u.email, 'usuario'), '@', 1)
        )
    INTO v_email, v_name
    FROM auth.users u
    WHERE u.id = v_uid;

    -- 1) Vincular filas invitadas por correo
    IF v_email <> '' THEN
        UPDATE public.project_members
        SET user_id = v_uid,
            full_name = CASE WHEN COALESCE(full_name, '') = '' THEN v_name ELSE full_name END
        WHERE LOWER(COALESCE(email, '')) = v_email
          AND user_id <> v_uid;
        GET DIAGNOSTICS v_linked_count = ROW_COUNT;
    END IF;

    -- 2) Verificar si el usuario ya pertenece a algún proyecto
    IF EXISTS (SELECT 1 FROM public.project_members WHERE user_id = v_uid) THEN
        RETURN jsonb_build_object('status', 'member_ready', 'linked', v_linked_count);
    END IF;

    -- 3) Verificar si ya existe algún admin real vinculado a auth.users
    SELECT EXISTS (
        SELECT 1
        FROM public.project_members pm
        JOIN auth.users au ON au.id = pm.user_id
        WHERE pm.role = 'admin'
    ) INTO v_has_real_admin;

    IF NOT v_has_real_admin THEN
        v_assigned_role := 'admin';
    ELSE
        v_assigned_role := 'viewer';
    END IF;

    -- 4) Asignar a proyectos existentes
    FOR v_proj IN SELECT id FROM public.projects LOOP
        INSERT INTO public.project_members (project_id, user_id, full_name, email, role)
        VALUES (v_proj.id, v_uid, v_name, v_email, v_assigned_role)
        ON CONFLICT (project_id, user_id) DO NOTHING;
    END LOOP;

    RETURN jsonb_build_object(
        'status', 'bootstrapped',
        'role', v_assigned_role::TEXT,
        'email', v_email
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.bootstrap_current_user_membership(TEXT) TO authenticated;

-- 3. AL CREAR UN PROYECTO NUEVO, AGREGAR AL CREADOR COMO ADMIN AUTOMÁTICAMENTE
CREATE OR REPLACE FUNCTION public.add_creator_as_project_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_email TEXT := '';
    v_name TEXT := 'Administrador EPC';
BEGIN
    IF v_uid IS NOT NULL THEN
        SELECT
            LOWER(COALESCE(email, '')),
            COALESCE(NULLIF(TRIM(raw_user_meta_data->>'full_name'), ''), SPLIT_PART(COALESCE(email, 'admin'), '@', 1))
        INTO v_email, v_name
        FROM auth.users WHERE id = v_uid;

        INSERT INTO public.project_members (project_id, user_id, full_name, email, role)
        VALUES (NEW.id, v_uid, v_name, v_email, 'admin')
        ON CONFLICT (project_id, user_id) DO NOTHING;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_project_add_creator_admin ON public.projects;
CREATE TRIGGER trg_project_add_creator_admin
AFTER INSERT ON public.projects
FOR EACH ROW EXECUTE FUNCTION public.add_creator_as_project_admin();

-- 4. RPC SEGURA PARA CERTIFICAR LOOP CHECK Y PROMOVER TAG A AS-BUILT
-- Permite que el rol 'commissioning' certifique y promueva a As-Built sin dar UPDATE libre sobre instruments
CREATE OR REPLACE FUNCTION public.certify_loop_check(p_instrument_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_project_id UUID;
BEGIN
    SELECT project_id INTO v_project_id FROM public.instruments WHERE id = p_instrument_id;
    IF v_project_id IS NULL THEN
        RAISE EXCEPTION 'Instrumento no encontrado.';
    END IF;

    IF NOT public.has_project_role(v_project_id, ARRAY['admin', 'approver', 'commissioning']::project_role_enum[]) THEN
        RAISE EXCEPTION 'Sin permisos RBAC para certificar Loop Check.';
    END IF;

    -- Dispara trigger trg_validate_loop_check (valida 4 pre-checks y tolerancia <= 0.50%)
    UPDATE public.loop_checks
    SET is_certified = TRUE,
        certified_at = COALESCE(certified_at, NOW())
    WHERE instrument_id = p_instrument_id;

    UPDATE public.instruments
    SET revision = 'As-Built',
        phase = 'Comisionamiento'
    WHERE id = p_instrument_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.certify_loop_check(UUID) TO authenticated;

-- 5. ELIMINAR POLÍTICAS ABIERTAS DEL MVP Y ACTIVAR RLS ESTRICTO EN LAS 14 TABLAS
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'projects','project_members','mdr_documents','mdr_document_revisions',
        'instruments','instrument_datasheets','junction_boxes','cables',
        'loop_wirings','ce_causes','ce_effects','ce_intersections',
        'loop_checks','audit_logs'
    ] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
        EXECUTE format('DROP POLICY IF EXISTS "mvp_full_access_%s" ON public.%I;', t, t);
    END LOOP;
END $$;

-- 5.1 PROJECTS
DROP POLICY IF EXISTS "projects_select_member" ON public.projects;
DROP POLICY IF EXISTS "projects_insert_auth" ON public.projects;
DROP POLICY IF EXISTS "projects_update_admin" ON public.projects;

CREATE POLICY "projects_select_member" ON public.projects
FOR SELECT TO authenticated
USING (public.has_project_role(id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));

CREATE POLICY "projects_insert_auth" ON public.projects
FOR INSERT TO authenticated
WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "projects_update_admin" ON public.projects
FOR UPDATE TO authenticated
USING (public.has_project_role(id, ARRAY['admin','approver']::project_role_enum[]));

-- 5.2 PROJECT MEMBERS
DROP POLICY IF EXISTS "members_select_same_project" ON public.project_members;
DROP POLICY IF EXISTS "members_insert_admin" ON public.project_members;
DROP POLICY IF EXISTS "members_update_admin" ON public.project_members;
DROP POLICY IF EXISTS "members_delete_admin" ON public.project_members;

CREATE POLICY "members_select_same_project" ON public.project_members
FOR SELECT TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));

CREATE POLICY "members_insert_admin" ON public.project_members
FOR INSERT TO authenticated
WITH CHECK (public.has_project_role(project_id, ARRAY['admin']::project_role_enum[]));

CREATE POLICY "members_update_admin" ON public.project_members
FOR UPDATE TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin']::project_role_enum[]));

CREATE POLICY "members_delete_admin" ON public.project_members
FOR DELETE TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin']::project_role_enum[]));

-- 5.3 MDR DOCUMENTS & REVISIONS
DROP POLICY IF EXISTS "mdr_select" ON public.mdr_documents;
DROP POLICY IF EXISTS "mdr_insert" ON public.mdr_documents;
DROP POLICY IF EXISTS "mdr_update_rbac" ON public.mdr_documents;
DROP POLICY IF EXISTS "mdr_delete_admin" ON public.mdr_documents;

CREATE POLICY "mdr_select" ON public.mdr_documents
FOR SELECT TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));

CREATE POLICY "mdr_insert" ON public.mdr_documents
FOR INSERT TO authenticated
WITH CHECK (
    public.has_project_role(project_id, ARRAY['admin','approver']::project_role_enum[])
    OR (public.has_project_role(project_id, ARRAY['engineer']::project_role_enum[]) AND revision IN ('Rev. A', 'Rev. B IFA'))
);

CREATE POLICY "mdr_update_rbac" ON public.mdr_documents
FOR UPDATE TO authenticated
USING (
    public.has_project_role(project_id, ARRAY['admin','approver']::project_role_enum[])
    OR (public.has_project_role(project_id, ARRAY['engineer']::project_role_enum[]) AND revision IN ('Rev. A', 'Rev. B IFA'))
)
WITH CHECK (
    public.has_project_role(project_id, ARRAY['admin','approver']::project_role_enum[])
    OR (public.has_project_role(project_id, ARRAY['engineer']::project_role_enum[]) AND revision IN ('Rev. A', 'Rev. B IFA'))
);

CREATE POLICY "mdr_delete_admin" ON public.mdr_documents
FOR DELETE TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','approver']::project_role_enum[]));

DROP POLICY IF EXISTS "mdr_revisions_select" ON public.mdr_document_revisions;
DROP POLICY IF EXISTS "mdr_revisions_insert" ON public.mdr_document_revisions;

CREATE POLICY "mdr_revisions_select" ON public.mdr_document_revisions
FOR SELECT TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.mdr_documents d
    WHERE d.id = document_id
      AND public.has_project_role(d.project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[])
));

CREATE POLICY "mdr_revisions_insert" ON public.mdr_document_revisions
FOR INSERT TO authenticated
WITH CHECK (EXISTS (
    SELECT 1 FROM public.mdr_documents d
    WHERE d.id = document_id
      AND public.has_project_role(d.project_id, ARRAY['admin','approver','engineer']::project_role_enum[])
));

-- 5.4 INSTRUMENTS (BLOQUEO ESTRICTO AFC/AS-BUILT PARA ENGINEER)
DROP POLICY IF EXISTS "instruments_select" ON public.instruments;
DROP POLICY IF EXISTS "instruments_insert" ON public.instruments;
DROP POLICY IF EXISTS "instruments_update_rbac" ON public.instruments;
DROP POLICY IF EXISTS "instruments_delete_admin" ON public.instruments;

CREATE POLICY "instruments_select" ON public.instruments
FOR SELECT TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));

CREATE POLICY "instruments_insert" ON public.instruments
FOR INSERT TO authenticated
WITH CHECK (
    public.has_project_role(project_id, ARRAY['admin','approver']::project_role_enum[])
    OR (public.has_project_role(project_id, ARRAY['engineer']::project_role_enum[]) AND revision IN ('Rev. A', 'Rev. B IFA'))
);

CREATE POLICY "instruments_update_rbac" ON public.instruments
FOR UPDATE TO authenticated
USING (
    public.has_project_role(project_id, ARRAY['admin','approver']::project_role_enum[])
    OR (public.has_project_role(project_id, ARRAY['engineer']::project_role_enum[]) AND revision IN ('Rev. A', 'Rev. B IFA'))
)
WITH CHECK (
    public.has_project_role(project_id, ARRAY['admin','approver']::project_role_enum[])
    OR (public.has_project_role(project_id, ARRAY['engineer']::project_role_enum[]) AND revision IN ('Rev. A', 'Rev. B IFA'))
);

CREATE POLICY "instruments_delete_admin" ON public.instruments
FOR DELETE TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','approver']::project_role_enum[]));

-- 5.5 DATASHEETS ISA-20
DROP POLICY IF EXISTS "datasheets_select" ON public.instrument_datasheets;
DROP POLICY IF EXISTS "datasheets_write" ON public.instrument_datasheets;

CREATE POLICY "datasheets_select" ON public.instrument_datasheets
FOR SELECT TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.instruments i
    WHERE i.id = instrument_id
      AND public.has_project_role(i.project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[])
));

CREATE POLICY "datasheets_write" ON public.instrument_datasheets
FOR ALL TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.instruments i
    WHERE i.id = instrument_id AND (
        public.has_project_role(i.project_id, ARRAY['admin','approver']::project_role_enum[])
        OR (public.has_project_role(i.project_id, ARRAY['engineer']::project_role_enum[]) AND i.revision IN ('Rev. A', 'Rev. B IFA'))
    )
))
WITH CHECK (EXISTS (
    SELECT 1 FROM public.instruments i
    WHERE i.id = instrument_id AND (
        public.has_project_role(i.project_id, ARRAY['admin','approver']::project_role_enum[])
        OR (public.has_project_role(i.project_id, ARRAY['engineer']::project_role_enum[]) AND i.revision IN ('Rev. A', 'Rev. B IFA'))
    )
));

-- 5.6 JUNCTION BOXES, CABLES, LOOP WIRINGS
DROP POLICY IF EXISTS "jb_select" ON public.junction_boxes;
DROP POLICY IF EXISTS "jb_write" ON public.junction_boxes;
CREATE POLICY "jb_select" ON public.junction_boxes FOR SELECT TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));
CREATE POLICY "jb_write" ON public.junction_boxes FOR ALL TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','approver','engineer']::project_role_enum[]))
WITH CHECK (public.has_project_role(project_id, ARRAY['admin','approver','engineer']::project_role_enum[]));

DROP POLICY IF EXISTS "cables_select" ON public.cables;
DROP POLICY IF EXISTS "cables_write" ON public.cables;
CREATE POLICY "cables_select" ON public.cables FOR SELECT TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));
CREATE POLICY "cables_write" ON public.cables FOR ALL TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','approver','engineer']::project_role_enum[]))
WITH CHECK (public.has_project_role(project_id, ARRAY['admin','approver','engineer']::project_role_enum[]));

DROP POLICY IF EXISTS "loop_wirings_select" ON public.loop_wirings;
DROP POLICY IF EXISTS "loop_wirings_write" ON public.loop_wirings;
CREATE POLICY "loop_wirings_select" ON public.loop_wirings FOR SELECT TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.instruments i
    WHERE i.id = instrument_id
      AND public.has_project_role(i.project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[])
));
CREATE POLICY "loop_wirings_write" ON public.loop_wirings FOR ALL TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.instruments i
    WHERE i.id = instrument_id AND (
        public.has_project_role(i.project_id, ARRAY['admin','approver']::project_role_enum[])
        OR (public.has_project_role(i.project_id, ARRAY['engineer']::project_role_enum[]) AND i.revision IN ('Rev. A', 'Rev. B IFA'))
    )
))
WITH CHECK (EXISTS (
    SELECT 1 FROM public.instruments i
    WHERE i.id = instrument_id AND (
        public.has_project_role(i.project_id, ARRAY['admin','approver']::project_role_enum[])
        OR (public.has_project_role(i.project_id, ARRAY['engineer']::project_role_enum[]) AND i.revision IN ('Rev. A', 'Rev. B IFA'))
    )
));

-- 5.7 MATRIZ CAUSA-EFECTO (SIS)
DROP POLICY IF EXISTS "ce_causes_select" ON public.ce_causes;
DROP POLICY IF EXISTS "ce_causes_write" ON public.ce_causes;
CREATE POLICY "ce_causes_select" ON public.ce_causes FOR SELECT TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));
CREATE POLICY "ce_causes_write" ON public.ce_causes FOR ALL TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','approver','engineer']::project_role_enum[]))
WITH CHECK (public.has_project_role(project_id, ARRAY['admin','approver','engineer']::project_role_enum[]));

DROP POLICY IF EXISTS "ce_effects_select" ON public.ce_effects;
DROP POLICY IF EXISTS "ce_effects_write" ON public.ce_effects;
CREATE POLICY "ce_effects_select" ON public.ce_effects FOR SELECT TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));
CREATE POLICY "ce_effects_write" ON public.ce_effects FOR ALL TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','approver','engineer']::project_role_enum[]))
WITH CHECK (public.has_project_role(project_id, ARRAY['admin','approver','engineer']::project_role_enum[]));

DROP POLICY IF EXISTS "ce_intersections_select" ON public.ce_intersections;
DROP POLICY IF EXISTS "ce_intersections_write" ON public.ce_intersections;
CREATE POLICY "ce_intersections_select" ON public.ce_intersections FOR SELECT TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.ce_causes c
    WHERE c.id = cause_id
      AND public.has_project_role(c.project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[])
));
CREATE POLICY "ce_intersections_write" ON public.ce_intersections FOR ALL TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.ce_causes c
    WHERE c.id = cause_id
      AND public.has_project_role(c.project_id, ARRAY['admin','approver','engineer']::project_role_enum[])
))
WITH CHECK (EXISTS (
    SELECT 1 FROM public.ce_causes c
    WHERE c.id = cause_id
      AND public.has_project_role(c.project_id, ARRAY['admin','approver','engineer']::project_role_enum[])
));

-- 5.8 LOOP CHECKS (COMISIONAMIENTO)
DROP POLICY IF EXISTS "loop_checks_select" ON public.loop_checks;
DROP POLICY IF EXISTS "loop_checks_write" ON public.loop_checks;
CREATE POLICY "loop_checks_select" ON public.loop_checks FOR SELECT TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.instruments i
    WHERE i.id = instrument_id
      AND public.has_project_role(i.project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[])
));
CREATE POLICY "loop_checks_write" ON public.loop_checks FOR ALL TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.instruments i
    WHERE i.id = instrument_id
      AND public.has_project_role(i.project_id, ARRAY['admin','approver','commissioning']::project_role_enum[])
))
WITH CHECK (EXISTS (
    SELECT 1 FROM public.instruments i
    WHERE i.id = instrument_id
      AND public.has_project_role(i.project_id, ARRAY['admin','approver','commissioning']::project_role_enum[])
));

-- 5.9 AUDIT LOGS (INMUTABLE: SOLO SELECT E INSERT PARA MIEMBROS DEL PROYECTO)
DROP POLICY IF EXISTS "audit_logs_select" ON public.audit_logs;
DROP POLICY IF EXISTS "audit_logs_insert" ON public.audit_logs;
CREATE POLICY "audit_logs_select" ON public.audit_logs FOR SELECT TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));
CREATE POLICY "audit_logs_insert" ON public.audit_logs FOR INSERT TO authenticated
WITH CHECK (public.has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning']::project_role_enum[]));
