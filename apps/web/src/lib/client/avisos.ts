'use client';

import Swal from 'sweetalert2';

/* Avisos de SweetAlert2 con el estilo habitual de guardado: lo que sale bien
   se cierra solo (icono, temporizador y sin botón) y el error muestra el
   detalle con un botón rojo. En modo oscuro (clase `dark` en <body>) el cuadro
   sigue el tema de la aplicación. */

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
    'Guardado satisfactoriamente',
    habiaCambios ? `${ruta} se guardó correctamente.` : `${ruta} no tenía cambios pendientes: ya estaba guardado.`,
    reenfocar
  );
}

export function avisoErrorGuardado(detalle: string) {
  void Swal.fire({
    ...tema(),
    icon: 'error',
    title: 'Error al guardar',
    text: detalle,
    confirmButtonText: 'Aceptar',
    confirmButtonColor: ROJO_ERROR,
  });
}

export function avisoNadaQueGuardar() {
  void Swal.fire({
    ...tema(),
    icon: 'info',
    title: 'Nada que guardar',
    text: 'Abre un archivo del árbol para editarlo.',
    confirmButtonText: 'Aceptar',
    confirmButtonColor: AZUL_MARCA,
  });
}
