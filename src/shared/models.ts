export type ModelId = 'cutout' | 'upscale'
export interface ModelSpec {
  id: ModelId; name: string; use: string; licence: string; url: string; size: number
  /** Pinned here, so a changed file is never used. */
  sha256: string
  /** For an archive, the only files taken out of it. */
  take?: readonly string[]
  /** What it asks of the PC while it works. */
  needs: string
  /** The file that must exist once it is ready. */
  main: string
}
export const MODELS: Record<ModelId, ModelSpec> = {
  cutout: {
    id: 'cutout', name: 'BiRefNet lite', use: 'Background remover', licence: 'MIT', size: 224_005_088, needs: 'About 6 GB of free memory', main: 'model.onnx',
    url: 'https://github.com/ZhengPeng7/BiRefNet/releases/download/v1/BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx',
    sha256: '5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333'
  },
  upscale: {
    id: 'upscale', name: 'Real-ESRGAN', use: 'Upscaler', licence: 'BSD 3-Clause and MIT', size: 45_474_481, needs: 'A graphics card with Vulkan', main: 'realesrgan-ncnn-vulkan.exe',
    url: 'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip',
    sha256: 'abc02804e17982a3be33675e4d471e91ea374e65b70167abc09e31acb412802d',
    take: ['realesrgan-ncnn-vulkan.exe', 'vcomp140.dll', 'models/realesrgan-x4plus.bin', 'models/realesrgan-x4plus.param', 'models/realesrgan-x4plus-anime.bin', 'models/realesrgan-x4plus-anime.param']
  }
}
export interface ModelState { id: ModelId; ready: boolean; /** Bytes on disk, counting an unfinished download. */ used: number }
