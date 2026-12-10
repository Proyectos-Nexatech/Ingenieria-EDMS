-- ============================================================================
-- SPI-CORE EDMS: ESQUEMA COMPLETO DE BASE DE DATOS (POSTGRESQL / SUPABASE)
-- Ingeniería de Instrumentación, Automatización y Control (Oil & Gas)
-- Normas: ISA-5.1, ISA-20, ISA-5.4, IEC 61511, IEC 60079
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. TIPOS ENUMERADOS (DOMINIOS CONTROLADOS DE INGENIERÍA)
CREATE TYPE epc_phase_enum AS ENUM ('Conceptual', 'Básica', 'Detalle', 'Comisionamiento');
CREATE TYPE doc_rev_enum AS ENUM ('Rev. A', 'Rev. B IFA', 'Rev. 0 AFC', 'As-Built');
CREATE TYPE control_system_enum AS ENUM ('BPCS', 'SIS', 'F&G', 'MEC');
CREATE TYPE project_role_enum AS ENUM ('admin', 'engineer', 'approver', 'commissioning', 'viewer');
CREATE TYPE ce_action_enum AS ENUM ('X', 'A', 'O', 'S'); -- X: Disparo/Cierre, A: Alarma, O: Apertura, S: Paro Motor

-- ============================================================================
-- 2. GOBERNANZA DE PROYECTOS Y CONTROL DOCUMENTAL (MDR)
-- ============================================================================

CREATE TABLE projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code VARCHAR(50) UNIQUE NOT NULL,              -- Ej: PRJ-RUB-V101
    name VARCHAR(200) NOT NULL,                    -- Ej: Separador Trifásico V-101 - Campo Rubiales
    client VARCHAR(150),
    active_phase epc_phase_enum NOT NULL DEFAULT 'Detalle',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE project_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,                         -- Referencia a auth.users
    full_name VARCHAR(150) NOT NULL,
    role project_role_enum NOT NULL DEFAULT 'engineer',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(project_id, user_id)
);

CREATE TABLE mdr_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    doc_code VARCHAR(80) NOT NULL,                 -- Ej: PRJ-100-INS-001
    title VARCHAR(250) NOT NULL,
    phase epc_phase_enum NOT NULL,
    revision doc_rev_enum NOT NULL DEFAULT 'Rev. A',
    file_url TEXT,                                 -- Ruta en Storage S3/Supabase
    approved_by UUID,
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(project_id, doc_code)
);

-- ============================================================================
-- 3. DOMINIO MAESTRO: INSTRUMENT INDEX Y DATASHEETS (ISA-5.1 / ISA-20)
-- ============================================================================

CREATE TABLE instruments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    tag VARCHAR(40) NOT NULL,                      -- Ej: PIT-101A
    service VARCHAR(250) NOT NULL,                 -- Descripción del servicio
    instrument_type VARCHAR(150) NOT NULL,         -- Ej: Transmisor Presión Manométrica
    pid_ref VARCHAR(60) NOT NULL,                  -- Ej: PID-100-01
    line_or_equipment VARCHAR(100),                -- Ej: Separador V-101 / Línea 6"-P-101
    system control_system_enum NOT NULL DEFAULT 'BPCS',
    sil_level VARCHAR(15) DEFAULT 'N/A',           -- Ej: N/A, SIL-1, SIL-2, SIL-3
    hazardous_area VARCHAR(100) NOT NULL,          -- Ej: Zona 1, Ex ia IIC T4
    calibrated_range VARCHAR(100) NOT NULL,        -- Ej: 0 - 25 bar g
    lrv NUMERIC(12,4) DEFAULT 0,                   -- Lower Range Value (para escalamiento PLC)
    urv NUMERIC(12,4) DEFAULT 100,                 -- Upper Range Value (para escalamiento PLC)
    eng_unit VARCHAR(30),                          -- Ej: bar g, °C, mm, BPD
    signal_protocol VARCHAR(80) DEFAULT '4-20 mA + HART 7',
    revision doc_rev_enum NOT NULL DEFAULT 'Rev. A',
    phase epc_phase_enum NOT NULL DEFAULT 'Detalle',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(project_id, tag)
);

CREATE TABLE instrument_datasheets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    instrument_id UUID UNIQUE NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
    doc_number VARCHAR(80) NOT NULL,               -- Ej: DS-100-PIT-101A
    fluid_name VARCHAR(120),
    fluid_state VARCHAR(50),                       -- Líquido, Gas, Bifásico
    op_pressure_min VARCHAR(50),
    op_pressure_norm VARCHAR(50),
    op_pressure_max VARCHAR(50),
    design_pressure VARCHAR(50),
    op_temp_norm VARCHAR(50),
    design_temp VARCHAR(50),
    density_viscosity VARCHAR(100),
    wetted_parts_material VARCHAR(100) DEFAULT 'AISI 316L SS',
    process_connection VARCHAR(120),               -- Ej: Brida 2" ANSI 300# RF
    enclosure_rating VARCHAR(100) DEFAULT 'IP66 / NEMA 4X',
    fail_action VARCHAR(100),                      -- Fail Close (FC), Fail Open (FO), Upscale
    accessories TEXT,
    manufacturer_model VARCHAR(150),
    notes TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. DOMINIO DE CABLEADO Y DIAGRAMAS DE LAZO (ISA-5.4 & CABLE SCHEDULE)
-- ============================================================================

CREATE TABLE junction_boxes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    jb_tag VARCHAR(50) NOT NULL,                   -- Ej: JB-101-A
    location VARCHAR(150),
    hazardous_area VARCHAR(100),
    system control_system_enum NOT NULL,
    UNIQUE(project_id, jb_tag)
);

CREATE TABLE cables (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    cable_tag VARCHAR(60) NOT NULL,                -- Ej: CBL-101-A01
    cable_spec VARCHAR(120) NOT NULL,              -- Ej: 1x2x1.5mm² Instrumentación Armado
    from_location VARCHAR(100) NOT NULL,
    to_location VARCHAR(100) NOT NULL,
    estimated_length_m NUMERIC(8,2) DEFAULT 0,
    UNIQUE(project_id, cable_tag)
);

CREATE TABLE loop_wirings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    instrument_id UUID UNIQUE NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
    field_cable_id UUID REFERENCES cables(id) ON DELETE SET NULL,
    junction_box_id UUID REFERENCES junction_boxes(id) ON DELETE SET NULL,
    jb_terminals VARCHAR(50),                      -- Ej: TB1: 1(+) / 2(-) / 3(SH)
    multicore_cable_id UUID REFERENCES cables(id) ON DELETE SET NULL,
    marshalling_cabinet VARCHAR(80),               -- Ej: MC-BPCS-01
    barrier_model VARCHAR(100),                    -- Ej: MTL5541 Aislador Galvánico
    controller_cabinet VARCHAR(80),                -- Ej: CP-DCS-01 / CP-SIS-01
    io_card_channel VARCHAR(80),                   -- Ej: DCS-AI-01 / Ch 01
    plc_tag_address VARCHAR(80)                    -- Ej: %IW100 (Para exportación TIA Portal)
);

-- ============================================================================
-- 5. DOMINIO DE SEGURIDAD FUNCIONAL: MATRIZ CAUSA-EFECTO (IEC 61511)
-- ============================================================================

CREATE TABLE ce_causes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    instrument_id UUID REFERENCES instruments(id) ON DELETE SET NULL,
    cause_tag VARCHAR(50) NOT NULL,                -- Ej: LAHH-104
    description VARCHAR(250) NOT NULL,
    trip_setpoint VARCHAR(80),                     -- Ej: 1650 mm (2oo3)
    sil_rating VARCHAR(15) DEFAULT 'SIL-2',
    row_order INT NOT NULL DEFAULT 1
);

CREATE TABLE ce_effects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    instrument_id UUID REFERENCES instruments(id) ON DELETE SET NULL,
    effect_tag VARCHAR(50) NOT NULL,               -- Ej: XV-101
    description VARCHAR(250) NOT NULL,
    safe_state VARCHAR(100),                       -- Ej: Cierre Total (Fail Close)
    col_order INT NOT NULL DEFAULT 1
);

CREATE TABLE ce_intersections (
    cause_id UUID NOT NULL REFERENCES ce_causes(id) ON DELETE CASCADE,
    effect_id UUID NOT NULL REFERENCES ce_effects(id) ON DELETE CASCADE,
    action ce_action_enum NOT NULL,
    PRIMARY KEY (cause_id, effect_id)
);

-- ============================================================================
-- 6. DOMINIO DE COMISIONAMIENTO (LOOP CHECK) Y AUDITORÍA EPC
-- ============================================================================

CREATE TABLE loop_checks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    instrument_id UUID UNIQUE NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
    chk_mechanical_mounting BOOLEAN NOT NULL DEFAULT FALSE,
    chk_atex_certification BOOLEAN NOT NULL DEFAULT FALSE,
    chk_continuity_megger BOOLEAN NOT NULL DEFAULT FALSE,
    chk_tubing_leak_test BOOLEAN NOT NULL DEFAULT FALSE,
    point_0_ma NUMERIC(6,3),                       -- Ideal: 4.000 mA
    point_25_ma NUMERIC(6,3),                      -- Ideal: 8.000 mA
    point_50_ma NUMERIC(6,3),                      -- Ideal: 12.000 mA
    point_75_ma NUMERIC(6,3),                      -- Ideal: 16.000 mA
    point_100_ma NUMERIC(6,3),                     -- Ideal: 20.000 mA
    max_error_pct NUMERIC(5,2),
    test_equipment VARCHAR(120),                   -- Ej: Fluke 754 (Cert. #CAL-2026)
    engineer_name VARCHAR(150),
    signature_url TEXT,
    is_certified BOOLEAN NOT NULL DEFAULT FALSE,
    certified_at TIMESTAMPTZ
);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID,
    table_name VARCHAR(60) NOT NULL,
    record_id UUID NOT NULL,
    action VARCHAR(20) NOT NULL,                   -- INSERT, UPDATE, DELETE
    changed_by UUID,
    old_data JSONB,
    new_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. ÍNDICES DE RENDIMIENTO Y TRIGGERS DE AUDITORÍA AUTOMÁTICA
-- ============================================================================

CREATE INDEX idx_instruments_project_system ON instruments(project_id, system);
CREATE INDEX idx_instruments_rev ON instruments(revision);
CREATE INDEX idx_audit_logs_record ON audit_logs(record_id, created_at DESC);

CREATE OR REPLACE FUNCTION log_engineering_changes()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO audit_logs (project_id, table_name, record_id, action, changed_by, old_data, new_data)
    VALUES (
        COALESCE(NEW.project_id, OLD.project_id),
        TG_TABLE_NAME,
        COALESCE(NEW.id, OLD.id),
        TG_OP,
        auth.uid(),
        CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
        CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END
    );
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER trg_audit_instruments
AFTER INSERT OR UPDATE OR DELETE ON instruments
FOR EACH ROW EXECUTE FUNCTION log_engineering_changes();

-- ============================================================================
-- 8. POLÍTICAS DE SEGURIDAD ROW-LEVEL SECURITY (RLS - ESTÁNDAR EPC)
-- ============================================================================

ALTER TABLE instruments ENABLE ROW LEVEL SECURITY;

-- Lectura permitida a todos los miembros del proyecto
CREATE POLICY "Miembros leen instrumentos de su proyecto"
ON instruments FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM project_members pm
        WHERE pm.project_id = instruments.project_id
        AND pm.user_id = auth.uid()
    )
);

-- Bloqueo EPC: Ingenieros solo editan Rev. A o Rev. B; Aprobadores editan cualquier estado
CREATE POLICY "Control de edicion segun revision EPC"
ON instruments FOR UPDATE
USING (
    EXISTS (
        SELECT 1 FROM project_members pm
        WHERE pm.project_id = instruments.project_id
        AND pm.user_id = auth.uid()
        AND (
            pm.role IN ('admin', 'approver')
            OR (pm.role = 'engineer' AND instruments.revision IN ('Rev. A', 'Rev. B IFA'))
            OR (pm.role = 'commissioning' AND instruments.revision IN ('Rev. 0 AFC', 'As-Built'))
        )
    )
);