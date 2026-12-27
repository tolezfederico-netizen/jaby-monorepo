/**
 * Qué portada tiene la tienda. Se elige por comercio al publicarla, con la variable VITE_PORTADA:
 * sin definir, la animada en / y el catálogo en /productos; con "clasica", el catálogo en /.
 */
export const IS_CLASSIC = import.meta.env.VITE_PORTADA === 'clasica'

export const CATALOG_PATH = IS_CLASSIC ? '/' : '/productos'
