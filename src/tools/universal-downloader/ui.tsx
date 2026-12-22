import { Downloader } from '../../renderer/components/Downloader'
import tool from './manifest'

export default function Anywhere() {
  return <Downloader tool={tool} example="a TikTok, Instagram or Twitch page" />
}
