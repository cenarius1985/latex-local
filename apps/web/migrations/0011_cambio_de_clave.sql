-- 0011_cambio_de_clave — clave inicial pendiente de cambiar (PRD 00-25, RF-E1-47).
-- Una instalación nueva crea al dueño con una clave estándar, pública porque va
-- en el manual. Mientras esta marca sea true, iniciar sesión con esa cuenta
-- solo sirve para cambiar la clave. Es aditiva e idempotente: las cuentas
-- existentes nacen en false y no cambian de comportamiento.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS debe_cambiar_clave boolean NOT NULL DEFAULT false;
