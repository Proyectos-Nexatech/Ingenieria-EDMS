-- ============================================================================
-- SPI-CORE EDMS: MIGRACIÓN 001 - ESQUEMA BASE (POSTGRESQL / SUPABASE)
-- Ingeniería de Instrumentación, Automatización y Control (Oil & Gas)
-- Normas: ISA-5.1, ISA-20, ISA-5.4, IEC 61511, IEC 60079
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TYPE epc_phase_enum AS ENUM ('Conceptual', 'Básica', 'Detalle', 'Comisionamiento');
CREATE TYPE doc_rev_enum AS ENUM ('Rev. A', 'Rev. B IFA', 'Rev. 0 AFC', 'As-Built');
CREATE TYPE control_system_enum AS ENUM ('BPCS', 'SIS', 'F&G', 'MEC');
CREATE TYPE project_role_enum AS ENUM ('admin', 'engineer', 'approver', 'commissioning', 'viewer');
CREATE TYPE ce_action_enum AS ENUM ('X', 'A', 'O', 'S');

CREATE TABLE projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(200) NOT NULL,
    client VARCHAR(150),
    active_phase epc_phase_enum NOT NULL DEFAULT 'Detalle',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE project_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    role project_role_enum NOT NULL DEFAULT 'engineer',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(project_id, user_id)
);

CREATE TABLE mdr_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    doc_code VARCHAR(80) NOT NULL,
    title VARCHAR(250) NOT NULL,
    phase epc_phase_enum NOT NULL,
    revision doc_rev_enum NOT NULL DEFAULT 'Rev. A',
    file_url TEXT,
    approved_by UUID,
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(project_id, doc_code)
);

CREATE TABLE instruments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    tag VARCHAR(40) NOT NULL,
    service VARCHAR(250) NOT NULL,
    instrument_type VARCHAR(150) NOT NULL,
    pid_ref VARCHAR(60) NOT NULL,
    line_or_equipment VARCHAR(100),
    system control_system_enum NOT NULL DEFAULT 'BPCS',
    sil_level VARCHAR(15) DEFAULT 'N/A',
    hazardous_area VARCHAR(100) NOT NULL,
    calibrated_range VARCHAR(100) NOT NULL,
    lrv NUMERIC(12,4) DEFAULT 0,
    urv NUMERIC(12,4) DEFAULT 100,
    eng_unit VARCHAR(30),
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
    doc_number VARCHAR(80) NOT NULL,
    fluid_name VARCHAR(120),
    fluid_state VARCHAR(50),
    op_pressure_min VARCHAR(50),
    op_pressure_norm VARCHAR(50),
    op_pressure_max VARCHAR(50),
    design_pressure VARCHAR(50),
    op_temp_norm VARCHAR(50),
    design_temp VARCHAR(50),
    density_viscosity VARCHAR(100),
    wetted_parts_material VARCHAR(100) DEFAULT 'AISI 316L SS',
    process_connection VARCHAR(120),
    enclosure_rating VARCHAR(100) DEFAULT 'IP66 / NEMA 4X',
    fail_action VARCHAR(100),
    accessories TEXT,
    manufacturer_model VARCHAR(150),
    notes TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE junction_boxes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    jb_tag VARCHAR(50) NOT NULL,
    location VARCHAR(150),
    hazardous_area VARCHAR(100),
    system control_system_enum NOT NULL,
    UNIQUE(project_id, jb_tag)
);

CREATE TABLE cables (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    cable_tag VARCHAR(60) NOT NULL,
    cable_spec VARCHAR(120) NOT NULL,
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
    jb_terminals VARCHAR(50),
    multicore_cable_id UUID REFERENCES cables(id) ON DELETE SET NULL,
    marshalling_cabinet VARCHAR(80),
    barrier_model VARCHAR(100),
    controller_cabinet VARCHAR(80),
    io_card_channel VARCHAR(80),
    plc_tag_address VARCHAR(80)
);

CREATE TABLE ce_causes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    instrument_id UUID REFERENCES instruments(id) ON DELETE SET NULL,
    cause_tag VARCHAR(50) NOT NULL,
    description VARCHAR(250) NOT NULL,
    trip_setpoint VARCHAR(80),
    sil_rating VARCHAR(15) DEFAULT 'SIL-2',
    row_order INT NOT NULL DEFAULT 1
);

CREATE TABLE ce_effects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    instrument_id UUID REFERENCES instruments(id) ON DELETE SET NULL,
    effect_tag VARCHAR(50) NOT NULL,
    description VARCHAR(250) NOT NULL,
    safe_state VARCHAR(100),
    col_order INT NOT NULL DEFAULT 1
);

CREATE TABLE ce_intersections (
    cause_id UUID NOT NULL REFERENCES ce_causes(id) ON DELETE CASCADE,
    effect_id UUID NOT NULL REFERENCES ce_effects(id) ON DELETE CASCADE,
    action ce_action_enum NOT NULL,
    PRIMARY KEY (cause_id, effect_id)
);

CREATE TABLE loop_checks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    instrument_id UUID UNIQUE NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
    chk_mechanical_mounting BOOLEAN NOT NULL DEFAULT FALSE,
    chk_atex_certification BOOLEAN NOT NULL DEFAULT FALSE,
    chk_continuity_megger BOOLEAN NOT NULL DEFAULT FALSE,
    chk_tubing_leak_test BOOLEAN NOT NULL DEFAULT FALSE,
    point_0_ma NUMERIC(6,3),
    point_25_ma NUMERIC(6,3),
    point_50_ma NUMERIC(6,3),
    point_75_ma NUMERIC(6,3),
    point_100_ma NUMERIC(6,3),
    max_error_pct NUMERIC(5,2),
    test_equipment VARCHAR(120),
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
    action VARCHAR(20) NOT NULL,
    changed_by UUID,
    old_data JSONB,
    new_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_instruments_project_system ON instruments(project_id, system);
CREATE INDEX idx_instruments_rev ON instruments(revision);
CREATE INDEX idx_audit_logs_record ON audit_logs(record_id, created_at DESC);
