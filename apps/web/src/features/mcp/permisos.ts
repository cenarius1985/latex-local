export const permisos = ['assets','delete','git_read','git_write','pr','merge'] as const;
export type Permiso = typeof permisos[number];
export function permitidos(lista: unknown, admin:boolean, lectura:boolean, escritura:boolean): lista is Permiso[] {
  return Array.isArray(lista) && lista.length<=permisos.length && new Set(lista).size===lista.length &&
    lista.every(p=>lectura && permisos.includes(p) && (admin || ['assets','delete','pr'].includes(p))
      && (p!=='git_write' || (escritura && lista.includes('git_read')))
      && (p!=='merge' || ['assets','delete','git_write','pr'].every(r=>lista.includes(r))));
}
