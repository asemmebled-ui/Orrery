import { Downloader } from '../../renderer/components/Downloader'
import tool from './manifest'

export default function Sound() {
  return <Downloader tool={tool} sound example="a song, a talk or a podcast page" />
}
