import { useEffect, useState } from 'react'
import { detectProvider, extractExternalId } from '@jaby/shared'
import type { MediaContentType, MediaProvider } from '@jaby/shared'
import { useDraft } from '../hooks/useDraft'
import type { Editing } from '../hooks/useEditing'
import {
  useCreateMediaContent,
  useDeleteMediaContent,
  useMediaContent,
  useUpdateMediaContent,
  useUploadMediaThumbnail,
} from '../hooks/useMediaContent'
import { useToast } from '../hooks/useToast'
import {
  cleanVideoUrl,
  getProviderName,
  MAX_VIDEOS,
  moveUp,
  reviewVideo,
  shortVideoUrl,
  type VideoDraft,
} from '../lib/videos'
import buttons from '../styles/buttons.module.css'
import fields from '../styles/fields.module.css'
import rows from '../styles/rows.module.css'
import tags from '../styles/tags.module.css'
import { Block, BlockForm, EditButton, Field } from './Block'
import Dialog from './Dialog'
import LoadError from './LoadError'
import Switch from './Switch'
import styles from './Showcase.module.css'

const PROVIDERS: MediaProvider[] = ['tiktok', 'instagram']

/** Los TikTok y Reels que muestra la tienda. */
function VideosBlock({ editing }: { editing: Editing }) {
  const { data: items, isError, refetch } = useMediaContent()
  const updateItem = useUpdateMediaContent()
  const showToast = useToast()
  const [isMoving, setIsMoving] = useState(false)
  const list = [...(items ?? [])].sort((a, b) => a.order - b.order)
  const counts = PROVIDERS.map((provider) => ({
    provider,
    count: list.filter((item) => item.provider === provider).length,
  }))

  const setActive = async (item: MediaContentType, isActive: boolean, isUndo = false) => {
    try {
      await updateItem.mutateAsync({ id: item.id, payload: { is_active: isActive } })
    } catch {
      showToast('No se pudo cambiar. Revisá la conexión e intentá de nuevo.')
      return
    }
    showToast(
      isActive ? 'El video se ve en la tienda.' : 'Video apagado.',
      isUndo
        ? undefined
        : { action: { label: 'Deshacer', onClick: () => void setActive(item, !isActive, true) } }
    )
  }

  const handleUp = async (index: number) => {
    setIsMoving(true)
    try {
      for (const { id, order } of moveUp(list, index)) {
        await updateItem.mutateAsync({ id, payload: { order } })
      }
    } catch {
      showToast('No se pudo cambiar el orden. Revisalo e intentá de nuevo.', { isLong: true })
    }
    setIsMoving(false)
  }

  return (
    <Block
      title="Videos"
      help={`TikTok y Reels de Instagram, hasta ${MAX_VIDEOS} de cada uno, en este orden.`}
    >
      {!items ? (
        isError ? (
          <LoadError message="No se pudieron cargar los videos." onRetry={() => void refetch()} />
        ) : (
          <p role="status">Cargando...</p>
        )
      ) : (
        <>
          {list.length === 0 ? (
            <p className={rows.soft}>Todavía no hay videos.</p>
          ) : (
            <>
              <p className={rows.soft}>
                {counts
                  .map(({ provider, count }) => `${getProviderName(provider)} ${count}`)
                  .join(', ')}
              </p>
              <ul className={rows.list}>
                {list.map((item, index) => {
                  const id = `video:${item.id}`
                  const name = `el video ${index + 1}`
                  return (
                    <li key={item.id}>
                      {editing.openId === id ? (
                        <VideoForm item={item} list={list} editing={editing} />
                      ) : (
                        <div className={`${styles.row} ${styles.video}`}>
                          {item.thumbnail_url ? (
                            <img src={item.thumbnail_url} alt="" className={styles.thumb} />
                          ) : (
                            <span className={`${styles.thumb} ${styles.noPhoto}`}>Sin imagen</span>
                          )}
                          <span className={`${rows.main} ${styles.grow}`}>
                            <strong>{getProviderName(item.provider)}</strong>
                            <a
                              className={styles.url}
                              href={item.url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {shortVideoUrl(item.url)}
                            </a>
                            {!item.thumbnail_url && (
                              <span className={`${tags.tag} ${tags.attention}`}>
                                Falta la imagen
                              </span>
                            )}
                          </span>
                          <div className={styles.actions}>
                            <Switch
                              isOn={item.is_active}
                              text={item.is_active ? 'Se ve' : 'Apagado'}
                              label={`Mostrar ${name} en la tienda`}
                              disabled={updateItem.isPending}
                              onChange={() => void setActive(item, !item.is_active)}
                            />
                            <button
                              type="button"
                              className={buttons.button}
                              aria-label={`Mover antes ${name}`}
                              disabled={index === 0 || isMoving}
                              onClick={() => void handleUp(index)}
                            >
                              ↑
                            </button>
                            <EditButton editing={editing} id={id} of={name} />
                          </div>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          {editing.openId === 'video:new' ? (
            <VideoForm list={list} editing={editing} />
          ) : (
            <div className={styles.foot}>
              <button
                type="button"
                className={buttons.button}
                onClick={() => editing.open('video:new')}
              >
                Sumar un video
              </button>
            </div>
          )}
        </>
      )}
    </Block>
  )
}

interface VideoFormProps {
  /** Sin video, es uno nuevo. */
  item?: MediaContentType
  list: MediaContentType[]
  editing: Editing
}

function VideoForm({ item, list, editing }: VideoFormProps) {
  const createItem = useCreateMediaContent()
  const updateItem = useUpdateMediaContent()
  const deleteItem = useDeleteMediaContent()
  const uploadThumbnail = useUploadMediaThumbnail()
  const showToast = useToast()
  const { draft, change, isDirty } = useDraft({
    url: item?.url ?? '',
    is_active: item?.is_active ?? true,
    // El nombre alcanza para saber si hay cambios: un archivo no se puede comparar
    fileName: '',
  })
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const image = preview ?? item?.thumbnail_url

  const save = async ({ url, provider, is_active }: VideoDraft) => {
    const thumbnail = file
      ? await uploadThumbnail.mutateAsync({
          file,
          provider,
          externalId: extractExternalId(url, provider),
        })
      : null
    const manual = thumbnail && { thumbnail_url: thumbnail, thumbnail_source: 'manual' as const }
    if (item) {
      await updateItem.mutateAsync({
        id: item.id,
        // La dirección solo si cambió: con ella se vuelve a pedir la miniatura a TikTok
        payload: {
          is_active,
          ...(url !== cleanVideoUrl(item.url) && { url, provider }),
          ...manual,
        },
      })
    } else {
      await createItem.mutateAsync({
        url,
        provider,
        is_active,
        order: Math.max(-1, ...list.map((other) => other.order)) + 1,
        thumbnail_url: thumbnail,
        thumbnail_source: thumbnail || provider === 'instagram' ? 'manual' : 'auto',
      })
    }
  }

  const handleDelete = async () => {
    if (!item) return
    setIsDeleting(false)
    try {
      await deleteItem.mutateAsync(item.id)
    } catch {
      showToast('No se pudo eliminar. Revisá la conexión e intentá de nuevo.')
      return
    }
    showToast('Video eliminado.')
    editing.close()
  }

  return (
    <div className={styles.form}>
      <BlockForm<VideoDraft>
        editing={editing}
        isDirty={isDirty}
        review={() => reviewVideo(draft.url, draft.is_active, list, item?.id)}
        onSave={save}
      >
        <Field
          label="Enlace del video"
          name="url"
          type="url"
          autoComplete="off"
          placeholder="https://www.tiktok.com/... o https://www.instagram.com/reel/..."
          help={
            detectProvider(draft.url)
              ? `Es de ${getProviderName(detectProvider(draft.url)!)}.`
              : 'De TikTok o de Instagram.'
          }
          value={draft.url}
          onChange={(url) => change({ url })}
        />
        <div className={fields.field}>
          <span className={fields.label}>Imagen de portada</span>
          {image && <img src={image} alt="" className={styles.preview} />}
          <label className={`${buttons.button} ${styles.file}`}>
            {image ? 'Cambiar imagen' : 'Subir imagen'}
            <input
              type="file"
              accept="image/*"
              onChange={(event) => {
                const next = event.target.files?.[0]
                if (!next?.type.startsWith('image/')) return
                setFile(next)
                change({ fileName: `${next.name} ${next.lastModified}` })
              }}
            />
          </label>
          <span className={fields.help}>
            Sacale una captura al video: la miniatura no llega sola.
          </span>
        </div>
        <Switch
          isOn={draft.is_active}
          text="Mostrarlo en la tienda"
          onChange={() => change({ is_active: !draft.is_active })}
        />
        {item && (
          <button
            type="button"
            className={`${buttons.button} ${buttons.danger} ${styles.delete}`}
            disabled={deleteItem.isPending}
            onClick={() => setIsDeleting(true)}
          >
            Eliminar video
          </button>
        )}
      </BlockForm>

      {isDeleting && item && (
        <Dialog
          title="Eliminar video"
          onClose={() => setIsDeleting(false)}
          actions={
            <>
              <button type="button" className={buttons.button} onClick={() => setIsDeleting(false)}>
                Volver
              </button>
              <button
                type="button"
                className={`${buttons.button} ${buttons.danger}`}
                onClick={() => void handleDelete()}
              >
                Eliminar
              </button>
            </>
          }
        >
          <p>Se quita de la tienda el video de {getProviderName(item.provider)}. No se recupera.</p>
        </Dialog>
      )}
    </div>
  )
}

export default VideosBlock
