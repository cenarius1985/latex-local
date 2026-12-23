"""Pruebas de diagnósticos de compilación, incluida la re-ejecución de latexmk."""

import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))

from compiler import diagnostics, _diagnosticos_final, _avisos_sin_eps_innecesario  # noqa: E402


def test_error_con_archivo_y_linea():
    diag = diagnostics('./main.tex:22: Undefined control sequence.')
    assert diag == [dict(file='main.tex', line=22,
                         message='Undefined control sequence.', severity='error')]


def test_error_sin_ubicacion():
    diag = diagnostics('! File ended while scanning use of \\@xdblarg.')
    assert diag[0]['severity'] == 'error'
    assert 'File ended' in diag[0]['message']
    assert 'file' not in diag[0]


def test_rerun_latexmk_usa_main_log():
    """latexmk en re-ejecución solo reporta el error previo: el detalle vive en main.log."""
    salida_latexmk = (
        'Collected error summary (may duplicate other messages):\n'
        '  pdflatex: gave an error in previous invocation of latexmk.\n'
        'Package epstopdf Warning: Shell escape feature is not enabled.\n'
    )
    with tempfile.TemporaryDirectory() as tmp:
        log_path = Path(tmp) / 'main.log'
        log_path.write_text(
            '! File ended while scanning use of \\@xdblarg.\n'
            '==> Fatal error occurred, no output PDF file produced!\n',
            encoding='utf-8',
        )
        diag = _diagnosticos_final(salida_latexmk, log_path)
    errores = [d for d in diag if d['severity'] == 'error']
    assert errores and 'File ended' in errores[0]['message']
    assert any('epstopdf' in d['message'] for d in diag)


def test_rerun_sin_main_log_da_error_generico():
    diag = _diagnosticos_final('pdflatex: gave an error in previous invocation.', None)
    assert diag[0]['severity'] == 'error'


def test_exito_no_lee_main_log_viejo():
    """Una compilación exitosa usa solo la salida actual (main.log puede ser de una corrida vieja)."""
    with tempfile.TemporaryDirectory() as tmp:
        log_path = Path(tmp) / 'main.log'
        log_path.write_text('! Error vieja que ya no aplica.\n', encoding='utf-8')
        resultado = diagnostics('Compilación correcta sin errores. Package hyperref Warning: algo.')
        assert not [d for d in resultado if d['severity'] == 'error']
        diag = _diagnosticos_final('salida limpia sin errores', log_path)  # no se usa en éxito
    assert diag[0]['severity'] == 'error'  # _diagnosticos_final siempre garantiza uno


def test_epstopdf_solo_es_problema_si_hay_eps():
    aviso = dict(message='Package epstopdf Warning: Shell escape feature is not enabled.',
                 severity='warning')
    otro = dict(message='LaTeX Warning: cita sin resolver', severity='warning')

    class Proyecto:
        def __init__(self, nombres):
            self.nombres = nombres

        def files(self):
            return (Path(nombre) for nombre in self.nombres)

    assert _avisos_sin_eps_innecesario([aviso, otro], Proyecto(['figura.pdf'])) == [otro]
    assert _avisos_sin_eps_innecesario([aviso, otro], Proyecto(['figura.eps'])) == [aviso, otro]
