import { Downloader } from '../../renderer/components/Downloader'
import tool from './manifest'

export default function XVideos() {
  return <Downloader tool={tool} site="X" example="x.com/name/status/…" />
}
