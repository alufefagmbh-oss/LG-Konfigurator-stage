import { OrbitControls } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react'
import type { ComponentRef, RefObject } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide, OrthographicCamera, Vector3 } from 'three'
import type { Color } from 'three'
import { GRID_LINE, PROFILE_MAX_Y } from './frame'
import { createFramePreview } from './framePreview'
import type { PreviewPart } from './framePreview'
import { WireGridViewer } from './WireGridViewer'
import { wireLayout } from './wireGrid'
import type { WireGrid } from './wireGrid'
import { IntermediateViewer } from './IntermediateViewer'
import { cameraView } from './cameraView'
import type { CameraFit, ViewRequest } from './cameraView'
import { captureFrontView } from './frontViewCapture'
import { previewMaterialColor } from './surface'

export interface FrameViewerHandle {
  captureFrontView: () => string
}

function FramePart({ part, color }: { part: PreviewPart; color: Color }) {
  const [faces, edges] = useMemo(() => {
    const surface = new BufferGeometry()
    surface.setAttribute('position', new BufferAttribute(part.faces, 3))
    surface.computeVertexNormals()
    const lines = new BufferGeometry()
    lines.setAttribute('position', new BufferAttribute(part.edges, 3))
    return [surface, lines]
  }, [part])
  useEffect(() => () => { faces.dispose(); edges.dispose() }, [faces, edges])
  return (
    <group>
      <mesh geometry={faces}><meshStandardMaterial color={color} metalness={0.1} roughness={0.42} side={DoubleSide} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} /></mesh>
      <lineSegments geometry={edges}><lineBasicMaterial color="#111111" /></lineSegments>
    </group>
  )
}

export function FrameViewer({ width, height, viewRequest, wireGrid, color, captureRef }: { width: number; height: number; viewRequest: ViewRequest | null; wireGrid: WireGrid; color: string; captureRef: RefObject<FrameViewerHandle | null> }) {
  const parts = useMemo(() => createFramePreview(width, height, wireGrid), [width, height, wireGrid])
  const previewColor = useMemo(() => previewMaterialColor(color), [color])
  const distance = Math.max(width, height)
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const initialTarget = useRef<[number, number, number]>([width / 2, height / 2, 16.75])
  const initialCamera = useRef({ position: [width / 2 + distance, height / 2 + distance, 16.75 - distance] as [number, number, number], zoom: 1 })
  // WebGL-Linien sind mindestens ein Gerätepixel breit.
  return (
    <Canvas dpr={2} flat orthographic camera={initialCamera.current} gl={{ antialias: true }}>
      <color attach="background" args={['#f6f6f6']} />
      <ambientLight intensity={2.2} />
      <directionalLight position={[500, 1000, -800]} intensity={2} />
      {parts.map((part, index) => <FramePart key={index} part={part} color={previewColor} />)}
      <WireGridViewer width={width} height={height} grid={wireGrid} />
      <IntermediateViewer supports={wireLayout(width, wireGrid).supports} height={height} color={previewColor} />
      <OrbitControls ref={controls} target={initialTarget.current} makeDefault />
      <FrameFit width={width} height={height} viewRequest={viewRequest} controls={controls} />
      <FrameCapture width={width} height={height} captureRef={captureRef} />
    </Canvas>
  )
}

function FrameCapture({ width, height, captureRef }: { width: number; height: number; captureRef: RefObject<FrameViewerHandle | null> }) {
  const { gl, scene } = useThree()
  useImperativeHandle(captureRef, () => ({ captureFrontView: () => captureFrontView(gl, scene, width, height) }), [gl, scene, width, height])
  return null
}

function FrameFit({ width, height, viewRequest, controls }: { width: number; height: number; viewRequest: ViewRequest | null; controls: RefObject<ComponentRef<typeof OrbitControls> | null> }) {
  const { camera, size } = useThree()
  const previousRequest = useRef<ViewRequest | null>(null)
  const previousFit = useRef<CameraFit | null>(null)
  useLayoutEffect(() => {
    if (!(camera instanceof OrthographicCamera) || !controls.current) return
    const requestedView = viewRequest !== previousRequest.current ? viewRequest : null
    previousRequest.current = viewRequest
    const { direction, zoomFactor, pan } = cameraView(camera.position, controls.current.target, camera.zoom, previousFit.current, width, height, requestedView)
    const damping = controls.current.enableDamping
    // Restbewegungen löschen, bevor die Kamera neu ausgerichtet wird.
    controls.current.enableDamping = false
    controls.current.update()
    const center = new Vector3(width / 2, height / 2, 16.75)
    const distance = Math.max(width, height) * 4
    camera.position.copy(center).addScaledVector(direction, distance)
    controls.current.target.copy(center)
    camera.near = 0.1
    camera.far = distance * 10
    controls.current.update()
    controls.current.enableDamping = damping
    camera.updateMatrixWorld()
    const overhang = PROFILE_MAX_Y - GRID_LINE
    let maxX = 0
    let maxY = 0
    for (const x of [-overhang, width + overhang]) {
      for (const y of [-overhang, height + overhang]) {
        for (const z of [0, 33.5]) {
          const point = new Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse)
          maxX = Math.max(maxX, Math.abs(point.x))
          maxY = Math.max(maxY, Math.abs(point.y))
        }
      }
    }
    const fitZoom = Math.min((camera.right - camera.left) / (2 * maxX), (camera.top - camera.bottom) / (2 * maxY)) / 1.3
    previousFit.current = { width, height, zoom: fitZoom }
    camera.zoom = fitZoom * zoomFactor
    camera.position.add(pan)
    controls.current.target.add(pan)
    controls.current.update()
    camera.updateProjectionMatrix()
  }, [camera, controls, width, height, viewRequest, size.width, size.height])
  return null
}
