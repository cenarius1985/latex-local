"""Coordinador sobre una carpeta temporal (PRD 25, etapa C; CP-E0-11 a CP-E0-14).

Solo biblioteca estándar: `python -m unittest discover -s tests`. Nada aquí toca
el .env, Docker o la base de datos de una instalación: cada prueba trabaja sobre
su propia carpeta y Compose se sustituye por un doble que solo responde lo que
el caso necesita."""

import importlib.util
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

RAIZ_REAL = Path(__file__).resolve().parents[1]
_especificacion = importlib.util.spec_from_file_location("coordinador", RAIZ_REAL / "coordinador.py")
coordinador = importlib.util.module_from_spec(_especificacion)
_especificacion.loader.exec_module(coordinador)

ALFANUMERICO = re.compile(r"[A-Za-z0-9]+")


def _resultado(returncode=0, stdout="", stderr=""):
    return subprocess.CompletedProcess([], returncode, stdout, stderr)


def _compose_doble(duenos_activos="0", rol="dueno", sin_tabla=False):
    """Un doble de `compose` que responde a `ps`, a las consultas de cuentas y a
    las escrituras. Devuelve (compose, escrituras): las sentencias SQL enviadas."""
    escrituras = []
    consultas = {"hechas": 0}

    def compose(args, **kwargs):
        if "psql" in args:
            if kwargs.get("stdin_texto"):
                escrituras.append(kwargs["stdin_texto"])
                return _resultado(stdout=f"{rol}\n")
            consultas["hechas"] += 1
            if sin_tabla:
                return _resultado(1, "", 'relation "usuarios" does not exist')
            return _resultado(stdout=f"{duenos_activos}\n")
        if args[:2] == ["ps", "-q"]:
            return _resultado(stdout="abc123\n")
        return _resultado()

    compose.consultas = consultas
    return compose, escrituras


class RedLocal(unittest.TestCase):
    def test_ip_alternativa_solo_en_http_privado(self):
        env = {"LATEX_LAN_URL":"http://editor.local:9876", "LATEX_LAN_BIND":"192.168.2.8", "LATEX_LAN_PORT":"9876"}
        with mock.patch.object(coordinador, "leer_env", return_value=env):
            self.assertEqual(coordinador.url_ipv4_equipo(), "http://192.168.2.8:9876/proyectos")
            env["LATEX_LAN_BIND"] = "203.0.113.5"
            self.assertFalse(coordinador.url_ipv4_equipo())
            env.update(LATEX_LAN_BIND="10.0.0.7", LATEX_LAN_URL="https://editor.local:9876")
            self.assertFalse(coordinador.url_ipv4_equipo())


    def test_nombre_portatil_y_tls(self):
        for esquema in ("http", "https"):
            self.assertEqual(coordinador.direccion_equipo(esquema + "://Editor.Local:8766"),
                             (esquema + "://editor.local:8766", 8766))

    def test_rechaza_destinos_no_compartibles(self):
        for url in ("http://localhost:8766", "http://127.0.0.1:8766", "https://*:8766",
                    "http://u:p@editor:8766", "https://editor:8766/ruta",
                    "https://editor:65536", "http://editor:80", "http://editor:8766\nfoo"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                coordinador.direccion_equipo(url)


class ConCarpetaTemporal(unittest.TestCase):
    """El módulo queda apuntando a una carpeta temporal: ahí están el .env y la raíz."""

    def setUp(self):
        self.temporal = tempfile.TemporaryDirectory(prefix="latex-coordinador-")
        self.raiz = Path(self.temporal.name)
        self.entorno = mock.patch.multiple(
            coordinador,
            RAIZ=self.raiz,
            RUTA_ENV=self.raiz / ".env",
            EJEMPLO_ENV=self.raiz / ".sin-archivo-de-ejemplo",
        )
        self.salida = mock.patch.multiple(
            coordinador,
            ok=lambda texto: self.mensajes.append(("ok", texto)),
            aviso=lambda texto: self.mensajes.append(("aviso", texto)),
            fallo=lambda texto: self.mensajes.append(("fallo", texto)),
            paso=lambda texto: None,
            titulo=lambda texto: None,
        )
        self.mensajes = []
        self.entorno.start()
        self.salida.start()

    def tearDown(self):
        self.salida.stop()
        self.entorno.stop()
        self.temporal.cleanup()

    def con_ejemplo_real(self):
        """Usa el .env.example del repositorio, como una instalación de verdad."""
        shutil.copy(RAIZ_REAL / ".env.example", coordinador.EJEMPLO_ENV)

    def escribir_env(self, texto):
        coordinador.RUTA_ENV.write_text(texto, encoding="utf-8", newline="\n")


class CP_E0_11_env_nuevo(ConCarpetaTemporal):

    def test_cp_e0_11_env_nuevo_con_la_plantilla_del_repositorio(self):
        self.con_ejemplo_real()
        coordinador.preparar_env(asume_si=True)
        valores = coordinador.leer_env()
        # Toda clave de la plantilla queda con valor: el .env viaja completo.
        del_ejemplo = coordinador._leer_valores(coordinador.EJEMPLO_ENV.read_text(encoding="utf-8"))
        self.assertGreater(len(del_ejemplo), 10)
        for clave in del_ejemplo:
            self.assertTrue(valores.get(clave), f"{clave} quedó sin valor")
        self.assertRegex(valores["POSTGRES_PASSWORD"], r"^[A-Za-z0-9]{16}$")
        self.assertRegex(valores["LATEX_ENGINE_TOKEN"], r"^[A-Za-z0-9]{16}$")
        self.assertRegex(valores["APP_ENCRYPTION_KEY"], r"^[A-Za-z0-9]{32}$")
        self.assertEqual(valores["SUPER_ADMIN_LATEX_USER"], "admin@latex.cl")
        self.assertEqual(valores["SUPER_ADMIN_LATEX_PASS"], "latexlocal")
        # Lo que no es secreto no cambia, y los comentarios siguen ahí.
        texto = coordinador.RUTA_ENV.read_text(encoding="utf-8")
        self.assertIn("# --- Interfaz ---", texto)
        self.assertEqual(valores["LATEX_PORT"], "8765")
        self.assertNotIn("\r", texto)

    def test_cp_e0_11_dos_ejecuciones_dan_secretos_distintos(self):
        self.con_ejemplo_real()
        primera = coordinador._leer_valores(coordinador.plantilla_env())
        segunda = coordinador._leer_valores(coordinador.plantilla_env())
        for clave in coordinador.SECRETOS_REQUERIDOS:
            self.assertNotEqual(primera[clave], segunda[clave], clave)

    def test_cp_e0_11_los_secretos_son_aleatorios_y_sin_simbolos(self):
        for clave in coordinador.SECRETOS_REQUERIDOS:
            muestras = [coordinador.generar_secreto(clave) for _ in range(200)]
            self.assertEqual(len(set(muestras)), 200, f"{clave}: se repite un secreto")
            longitud = 32 if clave == "APP_ENCRYPTION_KEY" else 16
            for muestra in muestras:
                self.assertEqual(len(muestra), longitud, f"{clave}: longitud inesperada")
                self.assertTrue(ALFANUMERICO.fullmatch(muestra), f"{clave}: tiene símbolos")

    def test_cp_e0_11_sin_archivo_de_ejemplo_usa_la_plantilla_minima(self):
        coordinador.preparar_env(asume_si=True)
        valores = coordinador.leer_env()
        for clave in (*coordinador.SECRETOS_REQUERIDOS, *coordinador.CLAVES_DUENO_INICIAL,
                      "LATEX_PORT", "POSTGRES_USER", "POSTGRES_DB", "LATEX_PROJECTS_DIR", "LATEX_DATA_DIR"):
            self.assertTrue(valores.get(clave), clave)
        self.assertRegex(valores["APP_ENCRYPTION_KEY"], r"^[A-Za-z0-9]{32}$")
        self.assertEqual((valores["SUPER_ADMIN_LATEX_USER"], valores["SUPER_ADMIN_LATEX_PASS"]),
                         ("admin@latex.cl", "latexlocal"))

    def test_cp_e0_11_una_plantilla_con_otra_cuenta_la_conserva(self):
        coordinador.EJEMPLO_ENV.write_text(
            "LATEX_PORT=9000\nSUPER_ADMIN_LATEX_USER=ana@ejemplo.cl\nSUPER_ADMIN_LATEX_PASS=UnaClaveDeAna1\n",
            encoding="utf-8")
        valores = coordinador._leer_valores(coordinador.plantilla_env())
        self.assertEqual(valores["SUPER_ADMIN_LATEX_USER"], "ana@ejemplo.cl")
        self.assertEqual(valores["SUPER_ADMIN_LATEX_PASS"], "UnaClaveDeAna1")
        self.assertEqual(valores["LATEX_PORT"], "9000")
        self.assertRegex(valores["APP_ENCRYPTION_KEY"], r"^[A-Za-z0-9]{32}$", "los secretos que faltan se agregan")


class CP_E0_12_env_existente(ConCarpetaTemporal):

    EXISTENTE = (
        "# instalación de hace meses\n"
        "LATEX_PORT=8765\n"
        "POSTGRES_PASSWORD=ClavePropia123\n"
        "APP_ENCRYPTION_KEY=\n"
        "SUPER_ADMIN_LATEX_USER=ana@ejemplo.cl\n"
        "SUPER_ADMIN_LATEX_PASS=UnaClaveDeAna1\n"
    )

    def test_cp_e0_12_lo_puesto_se_conserva_y_lo_vacio_se_completa(self):
        self.escribir_env(self.EXISTENTE)
        coordinador.preparar_env(asume_si=True)
        texto = coordinador.RUTA_ENV.read_text(encoding="utf-8")
        valores = coordinador.leer_env()
        self.assertEqual(valores["POSTGRES_PASSWORD"], "ClavePropia123")
        self.assertRegex(valores["APP_ENCRYPTION_KEY"], r"^[A-Za-z0-9]{32}$")
        # El token faltaba del todo: se agrega al final, sin reordenar nada.
        self.assertRegex(valores["LATEX_ENGINE_TOKEN"], r"^[A-Za-z0-9]{16}$")
        self.assertEqual(texto.rstrip("\n").splitlines()[-1], f"LATEX_ENGINE_TOKEN={valores['LATEX_ENGINE_TOKEN']}")
        self.assertEqual(valores["SUPER_ADMIN_LATEX_USER"], "ana@ejemplo.cl")
        self.assertEqual(valores["SUPER_ADMIN_LATEX_PASS"], "UnaClaveDeAna1")
        self.assertNotIn("admin@latex.cl", texto, "la cuenta inicial no se cuela en un .env ajeno")
        self.assertNotIn("latexlocal", texto)
        # El resto del archivo sigue igual, comentarios incluidos.
        self.assertTrue(texto.startswith("# instalación de hace meses\nLATEX_PORT=8765\nPOSTGRES_PASSWORD=ClavePropia123\n"))
        self.assertFalse(any("Cuenta inicial" in mensaje for _, mensaje in self.mensajes))

    def test_cp_e0_12_env_completo_no_se_toca_ni_recibe_la_cuenta_inicial(self):
        completo = ("POSTGRES_PASSWORD=ClavePropia123\n"
                    "APP_ENCRYPTION_KEY=ABCDEFGHIJKLMNOPQRSTUVWXYZ123456\n"
                    "LATEX_ENGINE_TOKEN=TokenDelMotor1234\n")
        self.escribir_env(completo)
        coordinador.preparar_env(asume_si=True)
        self.assertEqual(coordinador.RUTA_ENV.read_text(encoding="utf-8"), completo)

    def test_cp_e0_12_sin_confirmar_no_se_escribe_nada(self):
        self.escribir_env(self.EXISTENTE)
        with mock.patch("builtins.input", return_value="n\n"):
            coordinador.preparar_env(asume_si=False)
        self.assertEqual(coordinador.RUTA_ENV.read_text(encoding="utf-8"), self.EXISTENTE)


class CP_E0_13_sustituir_valor(unittest.TestCase):

    def test_cp_e0_13_cambia_solo_la_linea_de_la_clave_y_conserva_comentarios(self):
        texto = ("# Clave de cifrado\n"
                 "# APP_ENCRYPTION_KEY=no-es-un-valor\n"
                 "APP_ENCRYPTION_KEY=\n"
                 "LATEX_PORT=8765  \n"
                 "SUPER_ADMIN_LATEX_USER=alguien@ejemplo.cl  # comentario propio\n")
        esperado = texto.replace("APP_ENCRYPTION_KEY=\n", "APP_ENCRYPTION_KEY=AbC123\n")
        self.assertEqual(coordinador._sustituir_valor(texto, "APP_ENCRYPTION_KEY", "AbC123"), esperado)

    def test_cp_e0_13_agrega_la_clave_al_final_si_falta(self):
        self.assertEqual(coordinador._sustituir_valor("LATEX_PORT=8765\n", "LATEX_ENGINE_TOKEN", "Tk1"),
                         "LATEX_PORT=8765\nLATEX_ENGINE_TOKEN=Tk1\n")
        self.assertEqual(coordinador._sustituir_valor("LATEX_PORT=8765", "LATEX_ENGINE_TOKEN", "Tk1"),
                         "LATEX_PORT=8765\nLATEX_ENGINE_TOKEN=Tk1\n")


class CP_E3_20_carpetas_del_host(ConCarpetaTemporal):

    def test_cp_e3_20_crea_las_carpetas_que_faltan_sin_tocar_su_contenido(self):
        (self.raiz / "projects" / "Tesis").mkdir(parents=True)
        (self.raiz / "projects" / "Tesis" / "main.tex").write_text("documento", encoding="utf-8")
        (self.raiz / "data").mkdir()
        (self.raiz / "data" / "respaldo.bin").write_bytes(b"historial")
        coordinador.preparar_carpetas()
        self.assertTrue((self.raiz / "data" / "plantillas").is_dir())
        self.assertEqual((self.raiz / "projects" / "Tesis" / "main.tex").read_text(encoding="utf-8"), "documento")
        self.assertEqual((self.raiz / "data" / "respaldo.bin").read_bytes(), b"historial")
        self.assertEqual(self.mensajes, [
            ("ok", f"Carpetas del host creadas: {self.raiz / 'data' / 'plantillas'}")])
        # Repetir la instalación no crea nada ni falla.
        self.mensajes.clear()
        coordinador.preparar_carpetas()
        self.assertEqual(self.mensajes, [])

    def test_cp_e3_20_respeta_las_carpetas_del_env_incluso_fuera_de_la_raiz(self):
        otra = self.raiz / "en-otro-lado"
        self.escribir_env(f"LATEX_PROJECTS_DIR={otra / 'docs'}\nLATEX_DATA_DIR={otra / 'datos'}\n")
        coordinador.preparar_carpetas()
        for carpeta in ("docs", "datos", "datos/plantillas"):
            self.assertTrue((otra / carpeta).is_dir(), carpeta)
        self.assertFalse((self.raiz / "projects").exists(), "no se crea la predeterminada si el .env dice otra")


class CP_E0_14_cuenta_inicial(ConCarpetaTemporal):

    def ejecutar(self, doble):
        compose, escrituras = doble
        # Sin .env: cuenta inicial estándar.
        with mock.patch.object(coordinador, "compose", compose), \
                mock.patch.object(coordinador, "_hash_clave_en_contenedor", return_value="$argon2id$prueba") as hash_:
            resultado = coordinador.crear_dueno_inicial()
        return resultado, hash_, escrituras

    def test_cp_e0_14_sin_dueno_activo_crea_la_cuenta_inicial_marcada(self):
        resultado, hash_, escrituras = self.ejecutar(_compose_doble())
        self.assertTrue(resultado)
        self.assertEqual(hash_.call_args.args[0], "latexlocal")
        self.assertEqual(len(escrituras), 1)
        sql = escrituras[0]
        self.assertIn("'admin@latex.cl'", sql)
        self.assertIn("'dueno', true", sql)
        self.assertIn("debe_cambiar_clave = true", sql)
        self.assertIn("rol_instalacion = 'dueno'", sql, "la cuenta inicial es dueño aunque el correo ya existiera")
        self.assertIn("DELETE FROM sesiones", sql)

    def test_cp_e0_14_con_dueno_activo_no_toca_ninguna_cuenta(self):
        resultado, hash_, escrituras = self.ejecutar(_compose_doble(duenos_activos="1"))
        self.assertTrue(resultado)
        hash_.assert_not_called()
        self.assertEqual(escrituras, [])

    def test_cp_e0_14_si_no_puede_revisar_las_cuentas_no_crea_nada(self):
        resultado, hash_, escrituras = self.ejecutar(_compose_doble(sin_tabla=True))
        self.assertFalse(resultado)
        hash_.assert_not_called()
        self.assertEqual(escrituras, [])
        self.assertEqual(self.mensajes[-1][0], "aviso")

    def test_cp_e0_14_una_clave_propia_del_env_nace_sin_marca_y_no_se_imprime(self):
        self.escribir_env("SUPER_ADMIN_LATEX_USER=ana@ejemplo.cl\nSUPER_ADMIN_LATEX_PASS=UnaClaveDeAna1\n")
        resultado, hash_, escrituras = self.ejecutar(_compose_doble())
        self.assertTrue(resultado)
        self.assertEqual(hash_.call_args.args[0], "UnaClaveDeAna1")
        self.assertIn("'ana@ejemplo.cl'", escrituras[0])
        self.assertIn("'dueno', false", escrituras[0])
        self.assertIn("debe_cambiar_clave = false", escrituras[0])
        self.assertFalse(any("UnaClaveDeAna1" in mensaje for _, mensaje in self.mensajes))

    def test_cp_e0_14_una_cuenta_invalida_del_env_cae_en_la_estandar(self):
        self.escribir_env("SUPER_ADMIN_LATEX_USER=sin-arroba\nSUPER_ADMIN_LATEX_PASS=corta\n")
        resultado, hash_, escrituras = self.ejecutar(_compose_doble())
        self.assertTrue(resultado)
        self.assertEqual(hash_.call_args.args[0], "latexlocal")
        self.assertIn("'admin@latex.cl'", escrituras[0])
        self.assertIn("'dueno', true", escrituras[0])


class CP_E0_14_restablecer_credenciales(ConCarpetaTemporal):

    def restablecer(self, env, rol="dueno"):
        self.escribir_env(env)
        compose, escrituras = _compose_doble(rol=rol)
        with mock.patch.object(coordinador, "docker_corriendo", return_value=True), \
                mock.patch.object(coordinador, "compose", compose), \
                mock.patch.object(coordinador, "_hash_clave_en_contenedor", return_value="$argon2id$prueba") as hash_, \
                mock.patch.object(coordinador, "web_responde", return_value=True):
            resultado = coordinador.restablecer_credenciales(True)
        return resultado, hash_, escrituras

    def test_cp_e0_14_restablecer_la_clave_inicial_marca_la_cuenta(self):
        resultado, hash_, escrituras = self.restablecer(
            "SUPER_ADMIN_LATEX_USER=admin@latex.cl\nSUPER_ADMIN_LATEX_PASS=latexlocal\n")
        self.assertTrue(resultado)
        self.assertEqual(hash_.call_args.args[0], "latexlocal")
        self.assertIn("'dueno', true", escrituras[0])
        self.assertIn("debe_cambiar_clave = true", escrituras[0])
        self.assertFalse(any("latexlocal" in mensaje for _, mensaje in self.mensajes), "la clave no se imprime")

    def test_cp_e0_14_restablecer_una_clave_propia_no_la_marca(self):
        resultado, hash_, escrituras = self.restablecer(
            "SUPER_ADMIN_LATEX_USER=ana@ejemplo.cl\nSUPER_ADMIN_LATEX_PASS=UnaClaveDeAna1\n")
        self.assertTrue(resultado)
        self.assertEqual(hash_.call_args.args[0], "UnaClaveDeAna1")
        self.assertIn("'dueno', false", escrituras[0])
        self.assertIn("debe_cambiar_clave = false", escrituras[0])
        # Restablecer no cambia roles: solo la cuenta inicial los fija.
        self.assertNotIn("rol_instalacion = 'dueno'", escrituras[0])

    def test_cp_e0_14_el_mensaje_dice_el_rol_real_de_la_cuenta(self):
        for rol in ("dueno", "miembro"):
            self.mensajes.clear()
            self.restablecer("SUPER_ADMIN_LATEX_USER=admin@latex.cl\nSUPER_ADMIN_LATEX_PASS=latexlocal\n", rol=rol)
            self.assertTrue(any(f"(rol {rol})" in mensaje for _, mensaje in self.mensajes), rol)


class Presentacion(unittest.TestCase):

    def test_el_menu_queda_alineado(self):
        lineas = coordinador.MENU.strip("\n").splitlines()
        self.assertEqual(len({len(linea) for linea in lineas}), 1, "todas las líneas del recuadro miden lo mismo")


if __name__ == "__main__":
    unittest.main()
