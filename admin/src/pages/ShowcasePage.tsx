import BannerBlock from '../components/BannerBlock'
import FeaturedBlock from '../components/FeaturedBlock'
import VideosBlock from '../components/VideosBlock'
import { useEditing } from '../hooks/useEditing'

/** Lo que se destaca en la tienda. */
function ShowcasePage() {
  const { editing, dialog } = useEditing()

  return (
    <>
      <FeaturedBlock />
      <BannerBlock editing={editing} />
      <VideosBlock editing={editing} />
      {dialog}
    </>
  )
}

export default ShowcasePage
