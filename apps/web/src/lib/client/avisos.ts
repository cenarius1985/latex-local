'use client';

import { traducir } from '../../i18n/idiomas';
import Swal from 'sweetalert2';

/* Avisos de SweetAlert2 con el estilo habitual de guardado: lo que sale bien
   se cierra solo (icono, temporizador y sin botón) y el error muestra el
   detalle con un botón rojo. En modo oscuro (clase `dark` en <body>) el cuadro
   sigue el tema de la aplicación. */

// SweetAlert se crea fuera de React. Leer el idioma en el momento de abrirlo.
const tr = (mensaje: string, ...valores: unknown[]) =>
  traducir(typeof document !== 'undefined' && document.documentElement?.lang === 'en' ? 'en' : 'es', mensaje, ...valores);

const ROJO_ERROR = '#dc2626';
const AZUL_MARCA = '#422AFB';

const tema = () =>
  typeof document !== 'undefined' && document.body.classList.contains('dark')
    ? { background: '#1B254B', color: '#ffffff' }
    : {};

/* SweetAlert2 mueve el foco al aviso al abrirlo. En uno que se cierra solo,
   `reenfocar` lo devuelve al editor en cuanto está abierto, para que se pueda
   seguir escribiendo sin pulsar nada. */
function avisoQueSeCierraSolo(titulo: string, detalle: string, reenfocar?: () => void) {
  void Swal.fire({
    ...tema(),
    icon: 'success',
    title: titulo,
    text: detalle,
    timer: 2000,
    timerProgressBar: true,
    showConfirmButton: false,
    didOpen: () => reenfocar?.(),
  });
}

export function avisoGuardado(ruta: string, habiaCambios: boolean, reenfocar?: () => void) {
  avisoQueSeCierraSolo(
    tr('Guardado satisfactoriamente'),
    habiaCambios ? tr('{0} se guardó correctamente.', ruta) : tr('{0} no tenía cambios pendientes: ya estaba guardado.', ruta),
    reenfocar
  );
}

export function avisoErrorGuardado(detalle: string) {
  void Swal.fire({
    ...tema(),
    icon: 'error',
    title: tr('Error al guardar'),
    text: detalle,
    confirmButtonText: tr('Aceptar'),
    confirmButtonColor: ROJO_ERROR,
  });
}

export function avisoNadaQueGuardar() {
  void Swal.fire({
    ...tema(),
    icon: 'info',
    title: tr('Nada que guardar'),
    text: tr('Abre un archivo del árbol para editarlo.'),
    confirmButtonText: tr('Aceptar'),
    confirmButtonColor: AZUL_MARCA,
  });
}

/* Avisos de las demás pantallas (Ajustes, paneles), con el mismo estilo. */

/** Lo que salió bien: título corto, detalle aparte y se cierra solo. */
export function avisoExito(titulo: string, detalle = '') {
  avisoQueSeCierraSolo(titulo, detalle);
}

/** Un fallo fuera del guardado: se queda con el detalle hasta aceptarlo. */
export function avisoError(titulo: string, detalle: string) {
  void Swal.fire({
    ...tema(),
    icon: 'error',
    title: titulo,
    text: detalle,
    confirmButtonText: tr('Aceptar'),
    confirmButtonColor: ROJO_ERROR,
  });
}

/** Confirmación de una acción que borra; true solo si el usuario la acepta.
    El botón va en rojo salvo que la acción no destruya nada (`peligrosa` en false). */
export async function confirmarAccion(titulo: string, texto: string, boton: string, peligrosa = true): Promise<boolean> {
  const resultado = await Swal.fire({
    ...tema(),
    icon: 'warning',
    title: titulo,
    text: texto,
    showCancelButton: true,
    confirmButtonText: boton,
    confirmButtonColor: peligrosa ? ROJO_ERROR : AZUL_MARCA,
    cancelButtonText: tr('Cancelar'),
  });
  return resultado.isConfirmed;
}

/** Un nombre o una ruta que el usuario escribe (en vez de prompt()); null si cancela.
    Un valor vacío, o el que `validar` rechace, se indica en el mismo cuadro. */
export async function pedirTexto(
  titulo: string,
  texto: string,
  valorInicial = '',
  textoBoton = tr('Aceptar'),
  validar?: (valor: string) => string
): Promise<string | null> {
  const resultado = await Swal.fire({
    ...tema(),
    title: titulo,
    text: texto,
    input: 'text',
    inputValue: valorInicial,
    inputAttributes: { autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' },
    showCancelButton: true,
    confirmButtonText: textoBoton,
    confirmButtonColor: AZUL_MARCA,
    cancelButtonText: tr('Cancelar'),
    preConfirm: (valor: string) => {
      const limpio = String(valor ?? '').trim();
      const problema = !limpio ? tr('Escribe un nombre.') : validar?.(limpio);
      if (problema) {
        Swal.showValidationMessage(problema);
        return false;
      }
      return limpio;
    },
  });
  return resultado.isConfirmed ? String(resultado.value ?? '').trim() : null;
}

/** Algo que se hizo y conviene leer: se queda abierto hasta aceptar, sin ser un error. */
export function avisoAtencion(titulo: string, detalle: string) {
  void Swal.fire({
    ...tema(),
    icon: 'warning',
    title: titulo,
    text: detalle,
    confirmButtonText: tr('Aceptar'),
    confirmButtonColor: AZUL_MARCA,
  });
}
