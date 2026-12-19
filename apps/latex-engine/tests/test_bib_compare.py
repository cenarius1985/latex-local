"""Pruebas doradas del comparador bib_compare (port de tests/golden_test.py
del Validador DOI2BIB, mismo autor, MIT). Casos REALES de producción: si
este archivo no pasa, cualquier cambio en bib_compare que altere una
decisión es un bug. Solo librería estándar + bib_compare: sin red."""
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))

from bib_compare import (apellidos, norm, comparar, parsear_bib, valor_campo,
                         doi_limpio, coincide_busqueda, solapamiento_palabras,
                         _titulos_compatibles)


class Normalizacion(unittest.TestCase):
    def test_kohler_acento_latex_con_llaves(self):
        # Weiger_2012: la autoridad trae K\"{o}hler y quedaba 'k o hler'
        self.assertEqual(apellidos('K\\"{o}hler, Matthias'), {"kohler"})

    def test_sufijos_jr_iii(self):
        # Melton III: el sufijo no es parte del apellido
        self.assertEqual(apellidos("Melton, L. J., III"), {"melton"})

    def test_guion_unicode_crossref(self):
        # Cui2023: Crossref usa U+2010 'Three‐Dimensional'
        self.assertEqual(norm("Three\u2010Dimensional"), "three dimensional")

    def test_html_y_latex(self):
        self.assertEqual(norm("Garc{\\'i}a"), "garcia")
        self.assertEqual(norm("A <i>bold</i> title"), "a bold title")

    def test_particulas(self):
        self.assertEqual(apellidos("van der Berg, Jan"), {"berg"})
        self.assertEqual(apellidos("de la Cruz, María"), {"cruz"})


class Parseo(unittest.TestCase):
    def test_clave_malformada_con_corchete(self):
        texto = "@article{[MinonzioBDATMeasurements2022,\n title={X}}\n"
        entradas = parsear_bib(texto)
        self.assertEqual(entradas[0]["clave"], "MinonzioBDATMeasurements2022")

    def test_campos_con_llaves_balanceadas(self):
        cuerpo = "title = {Un {\\'i}tem con {LLAVES} dentro}, year = {2020}"
        self.assertEqual(valor_campo(cuerpo, "title"), "Un {\\'i}tem con {LLAVES} dentro")
        self.assertEqual(valor_campo(cuerpo, "year"), "2020")

    def test_doi_limpio(self):
        self.assertEqual(doi_limpio("10.1234/abc,"), "10.1234/abc")
        self.assertEqual(doi_limpio("https://doi.org/10.1234/x.y"), "10.1234/x.y")
        self.assertIsNone(doi_limpio("sin doi"))


class Comparador(unittest.TestCase):
    def test_ok_identico(self):
        local = "title={Deep learning}, author={LeCun, Y.}, year={2015}, journal={Nature}"
        remoto = "title={Deep learning}, author={LeCun, Yann}, year={2015}, journal={Nature}"
        self.assertEqual(comparar(local, remoto)["estado"], "OK")

    def test_anio_online_vs_print_es_warn(self):
        # Caso real: doi2bib da el año online (2014) y el .bib tiene el print (2015)
        local = "title={Sparse uterine}, author={Chang, K.}, year={2015}"
        remoto = "title={Sparse uterine}, author={Chang, K.}, year={2014}, issued={2014}"
        res = comparar(local, remoto)
        self.assertEqual(res["estado"], "WARN")
        self.assertTrue(any("±1" in d for d in res["detalles"]))

    def test_anio_local_erroneo_con_titulo_y_autores_iguales_es_warn(self):
        # kanis2009meta: citado 2009, real 2004 — manda la autoridad
        local = "title={Meta-analysis}, author={Kanis}, year={2009}"
        remoto = "title={Meta-analysis}, author={Kanis}, year={2004}"
        res = comparar(local, remoto)
        self.assertEqual(res["estado"], "WARN")
        self.assertTrue(any("erróneo" in d for d in res["detalles"]))

    def test_titulo_distinto_es_mismatch(self):
        local = "title={Osteoporosis imaging}, author={Li, X.}, year={2014}"
        remoto = "title={Quantum computing}, author={Li, X.}, year={2014}"
        self.assertEqual(comparar(local, remoto)["estado"], "MISMATCH")

    def test_ningun_autor_coincide_es_mismatch(self):
        local = "title={Same title}, author={Perez, J.}, year={2020}"
        remoto = "title={Same title}, author={Gomez, A.}, year={2020}"
        self.assertEqual(comparar(local, remoto)["estado"], "MISMATCH")

    def test_palabras_intercaladas_marca_borde_para_el_arbitro(self):
        # Cui2023 real: SequenceMatcher castiga una palabra en el medio
        # (sim 0.89 < 0.90), pero el solapamiento fuerte (1.0/1.0) marca
        # borde=True: el árbitro decide, no se descarta.
        local = "title={MRI fracture detection (Fast Field Echo)}, author={Cui}, year={2023}"
        remoto = "title={Fracture MRI detection (Fast Field Echo)}, author={Cui}, year={2023}"
        res = comparar(local, remoto)
        self.assertEqual(res["borde"], True)

    def test_titulo_remoto_ultra_corto_es_mismatch(self):
        # Lote 321: "Osteoporosis" (capítulo) dentro del título largo local
        local = "title={Osteoporosis imaging: state of the art and review}, author={Weiger}, year={2012}"
        remoto = "title={Osteoporosis}, author={Weiger}, year={2012}"
        self.assertEqual(comparar(local, remoto)["estado"], "MISMATCH")

    def test_guardia_rechaza_book_review_como_candidato(self):
        # El título local es idéntico al principal del remoto (tolerancia de
        # subtítulos → OK), pero como CANDIDATO de búsqueda el guardia lo
        # rechaza: una reseña de libro no es el trabajo citado.
        local = "title={On methods}, author={Diaz}, year={2021}"
        remoto = "title={On methods: a book review}, author={Diaz}, year={2021}"
        self.assertEqual(comparar(local, remoto)["estado"], "OK")
        self.assertFalse(_titulos_compatibles(local, remoto))

    def test_mismo_trabajo_con_anio_diferente_se_repara_sin_arbitro(self):
        # Título idéntico (sim 1.0) + autores que intersectan: WARN directo,
        # sin consulta al árbitro.
        local = "title={Uterine elastography}, author={Chang}, year={2015}"
        remoto = "title={Uterine Elastography}, author={Chang, K.}, year={2014}"
        res = comparar(local, remoto)
        self.assertEqual(res["estado"], "WARN")
        self.assertEqual(res["borde"], False)

    def test_tipo_incompatible_es_warn(self):
        local = "@book{a,\ntitle={T}, author={A}, year={2000}"
        remoto = "@article{a,\ntitle={T}, author={A}, year={2000}"
        res = comparar(local, remoto, "book")
        self.assertEqual(res["estado"], "WARN")


class CoincidenciaBusqueda(unittest.TestCase):
    def test_aceptado_determinista(self):
        local = "title={Deep learning}, author={LeCun, Y.}, year={2015}"
        remoto = "title={Deep learning}, author={LeCun, Yann}, year={2015}, journal={Nature}"
        aceptado, _ = coincide_busqueda(local, remoto)
        self.assertTrue(aceptado)

    def test_cercano_va_al_arbitro(self):
        local = "title={Uterine elastography}, author={Chang}, year={2015}"
        remoto = "title={Uterine Elastography}, author={Chang, K.}, year={2014}"
        aceptado, res = coincide_busqueda(local, remoto)
        self.assertFalse(aceptado)
        self.assertTrue(res.get("cercano"))

    def test_rechazo_abajo_del_piso(self):
        local = "title={Osteoporosis imaging review}, author={Li}, year={2014}"
        remoto = "title={Continuum robots for medicine}, author={Wang}, year={2019}"
        aceptado, res = coincide_busqueda(local, remoto)
        self.assertFalse(aceptado)
        self.assertNotIn("cercano", res)


    def test_bidireccional(self):
        # El remoto ultra-corto aporta 1 palabra presente en el local (1.0),
        # pero el local solo comparte 1 de sus 5 palabras (0.2): la guardia
        # bidireccional lo rechaza aunque el "containment" simple diera 1.0.
        s_loc, s_rem = solapamiento_palabras(
            "Osteoporosis imaging: state of the art and review",
            "Osteoporosis")
        self.assertAlmostEqual(s_rem, 1.0)
        self.assertLess(s_loc, 0.5)


if __name__ == '__main__':
    unittest.main()
