import { useMutation } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { prepareLogo } from '../lib/logoImage'
import { useUpdateStoreConfig } from './useStoreConfig'

const BUCKET = 'Productos'
const FOLDER = 'marca'

/** Borra el archivo del logo anterior. Si falla queda suelto en Storage y nada más. */
async function removeLogoFile(url: string) {
  const path = url.split(`/${BUCKET}/`)[1]
  if (path?.startsWith(`${FOLDER}/`)) await supabase.storage.from(BUCKET).remove([path])
}

/** Cambia el logo de la tienda (con `file`) o lo quita (con `null`). Se guarda en el momento. */
export function useSetLogo() {
  const updateConfig = useUpdateStoreConfig()

  return useMutation({
    mutationFn: async ({
      file,
      previousUrl,
    }: {
      file: File | null
      previousUrl: string | null
    }) => {
      let url: string | null = null

      if (file) {
        const logo = await prepareLogo(file)
        const path = `${FOLDER}/logo-${Date.now()}.${logo.type === 'image/webp' ? 'webp' : 'png'}`
        const { error } = await supabase.storage
          .from(BUCKET)
          .upload(path, logo, { contentType: logo.type })
        if (error) throw new Error(error.message)
        url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
      }

      await updateConfig.mutateAsync({ logo_url: url })
      if (previousUrl) await removeLogoFile(previousUrl)
    },
  })
}
