import BannerBlock from '../components/BannerBlock'
import { useEditing } from '../hooks/useEditing'
import MediaContentPage from './MediaContentPage'

/** Lo que se destaca en la tienda. Los productos destacados se suman en el paso 5. */
function ShowcasePage() {
  const { editing, dialog } = useEditing()

  return (
    <>
      <BannerBlock editing={editing} />
      <MediaContentPage />
      {dialog}
    </>
  )
}

export default ShowcasePage
