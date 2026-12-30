import type { ReactNode } from 'react'
import type { StoreConfigType } from '@jaby/shared'
import { useStoreConfig } from '../hooks/useStoreConfig'
import LoadError from './LoadError'

/** Espera la configuración: los formularios arrancan con lo cargado, nunca vacíos. */
function ConfigGate({ children }: { children: (config: StoreConfigType) => ReactNode }) {
  const { data: config, isError, refetch } = useStoreConfig()
  if (config) return <>{children(config)}</>
  return isError ? (
    <LoadError message="No se pudo cargar la configuración." onRetry={() => void refetch()} />
  ) : (
    <p role="status">Cargando...</p>
  )
}

export default ConfigGate
