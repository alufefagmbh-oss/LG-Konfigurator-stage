import { Vector3 } from 'three'

export interface ViewRequest { side: 'front' | 'back' }
export interface CameraFit { width: number; height: number; zoom: number }

export function cameraView(position: Vector3, target: Vector3, zoom: number, previousFit: CameraFit | null, width: number, height: number, request: ViewRequest | null) {
  const direction = request
    ? new Vector3(0, 0, request.side === 'front' ? -1 : 1)
    : position.clone().sub(target).normalize()
  const zoomFactor = !request && previousFit ? zoom / previousFit.zoom : 1
  const pan = !request && previousFit
    ? target.clone().sub(new Vector3(previousFit.width / 2, previousFit.height / 2, 16.75)).multiply(new Vector3(width / previousFit.width, height / previousFit.height, Math.max(width, height) / Math.max(previousFit.width, previousFit.height)))
    : new Vector3()
  return { direction, zoomFactor, pan }
}
