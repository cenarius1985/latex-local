"""Restringe latexmk y sus descendientes al proyecto seleccionado en Linux."""
import ctypes
import os
import sys
import tempfile
from pathlib import Path


def restringir(proyecto, salida, temporal):
    libc = ctypes.CDLL(None, use_errno=True)

    def llamada(funcion, *args):
        resultado = funcion(*args)
        if resultado < 0:
            error = ctypes.get_errno()
            raise OSError(error, os.strerror(error))
        return resultado

    # Landlock ABI 1 (Linux 5.13) y permisos adicionales de ABI 2 y 3.
    abi = llamada(libc.syscall, 444, 0, 0, 1)
    permisos = (1 << (15 if abi >= 3 else 14 if abi == 2 else 13)) - 1
    reglas = ctypes.c_uint64(permisos)
    fd = llamada(libc.syscall, 444, ctypes.byref(reglas), ctypes.sizeof(reglas), 0)

    class Ruta(ctypes.Structure):
        _layout_ = 'ms'
        _pack_ = 1
        _fields_ = [('acceso', ctypes.c_uint64), ('padre', ctypes.c_int32)]

    def admitir(ruta, acceso):
        with_fd = os.open(ruta, os.O_PATH | os.O_CLOEXEC)
        try:
            regla = Ruta(acceso, with_fd)
            llamada(libc.syscall, 445, fd, 1, ctypes.byref(regla), 0)
        finally:
            os.close(with_fd)

    leer = (1 << 2) | (1 << 3)
    for ruta in ['/usr', '/bin', '/lib', '/lib64', '/etc', '/var/lib', '/var/cache', '/opt']:
        if Path(ruta).is_dir():
            admitir(ruta, leer | 1)
    admitir('/dev/null', 6 | (permisos & (1 << 14)))
    admitir('/dev/urandom', 4)
    admitir(proyecto, leer)
    admitir(salida, permisos & ~1)
    admitir(temporal, permisos & ~1)
    llamada(libc.prctl, 38, 1, 0, 0, 0)  # PR_SET_NO_NEW_PRIVS
    llamada(libc.syscall, 446, fd, 0)
    os.close(fd)


if __name__ == '__main__':
    import subprocess

    with tempfile.TemporaryDirectory() as temporal:
        os.environ.update(HOME=temporal, TMPDIR=temporal, TEXMFVAR=temporal)
        # Este lanzador tiene un solo hilo. El padre conserva permiso para limpiar el temporal.
        sys.exit(subprocess.call(sys.argv[3:], preexec_fn=lambda: restringir(sys.argv[1], sys.argv[2], temporal)))
