import { Color, OrthographicCamera, Vector3, WebGLRenderTarget } from 'three'
import type { Scene, WebGLRenderer } from 'three'
import { MITER_ALLOWANCE } from './frame'

export const FRONT_VIEW_MARGIN = 0.01
const MAX_IMAGE_SIZE = 1600

export function captureFrontView(renderer: WebGLRenderer, scene: Scene, width: number, height: number): string {
  if (renderer.getContext().isContextLost()) throw new Error('Die 3D-Vorschau ist nicht verfügbar.')
  const outsideWidth = width + MITER_ALLOWANCE
  const outsideHeight = height + MITER_ALLOWANCE
  const longest = Math.max(outsideWidth, outsideHeight)
  const imageWidth = Math.max(1, Math.round(MAX_IMAGE_SIZE * outsideWidth / longest))
  const imageHeight = Math.max(1, Math.round(MAX_IMAGE_SIZE * outsideHeight / longest))
  const padding = 1 + 2 * FRONT_VIEW_MARGIN
  const distance = Math.max(width, height) * 4
  const center = new Vector3(width / 2, height / 2, 16.75)
  const camera = new OrthographicCamera(
    -outsideWidth * padding / 2, outsideWidth * padding / 2,
    outsideHeight * padding / 2, -outsideHeight * padding / 2, 0.1, distance * 2,
  )
  camera.position.copy(center).add(new Vector3(0, 0, -distance))
  camera.lookAt(center)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()

  const target = new WebGLRenderTarget(imageWidth, imageHeight)
  target.samples = 4
  target.texture.colorSpace = renderer.outputColorSpace
  const previousTarget = renderer.getRenderTarget()
  const previousBackground = scene.background
  try {
    scene.background = new Color('#ffffff')
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
    const pixels = new Uint8Array(imageWidth * imageHeight * 4)
    renderer.readRenderTargetPixels(target, 0, 0, imageWidth, imageHeight, pixels)
    if (renderer.getContext().isContextLost()) throw new Error('Die 3D-Vorschau ist während der Aufnahme ausgefallen.')
    const canvas = document.createElement('canvas')
    canvas.width = imageWidth
    canvas.height = imageHeight
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Die Vorderansicht konnte nicht als Bild erstellt werden.')
    const image = context.createImageData(imageWidth, imageHeight)
    const rowSize = imageWidth * 4
    for (let y = 0; y < imageHeight; y++) {
      image.data.set(pixels.subarray((imageHeight - 1 - y) * rowSize, (imageHeight - y) * rowSize), y * rowSize)
    }
    context.putImageData(image, 0, 0)
    return canvas.toDataURL('image/png')
  } finally {
    scene.background = previousBackground
    renderer.setRenderTarget(previousTarget)
    target.dispose()
  }
}
