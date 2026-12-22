import { Downloader } from '../../renderer/components/Downloader'
import tool from './manifest'

export default function YouTube() {
  return <Downloader tool={tool} site="YouTube" example="youtube.com/watch?v=…" />
}
