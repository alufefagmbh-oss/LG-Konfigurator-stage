import type { GeomAbs_Shape, OpenCascadeInstance, TopAbs_ShapeEnum, TopoDS_Shape } from 'opencascade.js'
import { drawingPoint, makeDxf, projectedPoint, verticalCutPosition } from './dxfDrawing'
import type { DrawingLayer, DrawingLine, DrawingPoint, SectionLayer } from './dxfDrawing'
import type { WireGrid } from './wireGrid'

const DEFLECTION = 0.02

function extractLines(oc: OpenCascadeInstance, shape: TopoDS_Shape, map: (point: [number, number, number]) => DrawingPoint): DrawingLine[] {
  const lines: DrawingLine[] = []
  if (shape.IsNull()) return lines
  const explorer = new oc.TopExp_Explorer_2(shape, oc.TopAbs_ShapeEnum.TopAbs_EDGE as TopAbs_ShapeEnum, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as TopAbs_ShapeEnum)
  try {
    while (explorer.More()) {
      const current = explorer.Current()
      const edge = oc.TopoDS.Edge_1(current)
      try {
        const curve = new oc.BRepAdaptor_Curve_2(edge)
        try {
          const sample = new oc.GCPnts_QuasiUniformDeflection_2(curve, DEFLECTION, oc.GeomAbs_Shape.GeomAbs_C0 as GeomAbs_Shape)
          try {
            if (!sample.IsDone() || sample.NbPoints() < 2) throw new Error('Eine CAD-Kante konnte nicht ausgewertet werden.')
            let previous: [number, number] | null = null
            for (let i = 1; i <= sample.NbPoints(); i++) {
              const p = sample.Value(i)
              try {
                const next = map([p.X(), p.Y(), p.Z()])
                if (previous && Math.hypot(next[0] - previous[0], next[1] - previous[1]) > 1e-8) lines.push([previous, next])
                previous = next
              } finally { p.delete() }
            }
          } finally { sample.delete() }
        } finally { curve.delete() }
      } finally { edge.delete(); current.delete() }
      explorer.Next()
    }
  } finally { explorer.delete() }
  return lines
}

function section(oc: OpenCascadeInstance, bodies: TopoDS_Shape[], layer: SectionLayer, width: number, coordinate: number): DrawingLine[] {
  const plane = layer === 'SCHNITT_VERTIKAL'
    ? new oc.gp_Pln_4(1, 0, 0, -coordinate)
    : new oc.gp_Pln_4(0, 1, 0, -coordinate)
  const lines: DrawingLine[] = []
  try {
    for (const body of bodies) {
      const operation = new oc.BRepAlgoAPI_Section_5(body, plane, false)
      try {
        const progress = new oc.Message_ProgressRange_1()
        try { operation.Build(progress) } finally { progress.delete() }
        if (!operation.IsDone()) throw new Error(`Der ${layer} konnte nicht berechnet werden.`)
        const result = operation.Shape()
        try { lines.push(...extractLines(oc, result, (point) => drawingPoint(point, layer, width))) } finally { result.delete() }
      } finally { operation.delete() }
    }
  } finally { plane.delete() }
  return lines
}

function visibleProjection(oc: OpenCascadeInstance, bodies: TopoDS_Shape[], width: number, layer: DrawingLayer): DrawingLine[] {
  const origin = new oc.gp_Pnt_3(0, 0, 0)
  const normal = layer === 'ANSICHT' ? new oc.gp_Dir_4(0, 0, -1)
    : layer === 'SCHNITT_VERTIKAL' ? new oc.gp_Dir_4(1, 0, 0) : new oc.gp_Dir_4(0, 1, 0)
  const right = layer === 'SCHNITT_VERTIKAL' ? new oc.gp_Dir_4(0, 0, -1) : new oc.gp_Dir_4(-1, 0, 0)
  try {
    const axis = new oc.gp_Ax2_2(origin, normal, right)
    try {
      const projector = new oc.HLRAlgo_Projector_2(axis)
      const algorithm = new oc.HLRBRep_Algo_1()
      const handle = new oc.Handle_HLRBRep_Algo_2(algorithm)
      try {
        for (const body of bodies) algorithm.Add_2(body, 0)
        algorithm.Projector_1(projector)
        algorithm.Update()
        algorithm.Hide_1()
        const result = new oc.HLRBRep_HLRToShape(handle)
        try {
          const visible = result.VCompound_1()
          const outlines = result.OutLineVCompound_1()
          try {
            const map = (point: [number, number, number]) => projectedPoint(point, layer, width)
            return [...extractLines(oc, visible, map), ...extractLines(oc, outlines, map)]
          } finally { outlines.delete(); visible.delete() }
        } finally { result.delete() }
      } finally { handle.delete(); projector.delete() }
    } finally { axis.delete() }
  } finally { right.delete(); normal.delete(); origin.delete() }
}

function sectionProjection(oc: OpenCascadeInstance, bodies: TopoDS_Shape[], width: number, layer: SectionLayer, coordinate: number): DrawingLine[] {
  const clipped: TopoDS_Shape[] = []
  const retained: TopoDS_Shape[] = []
  try {
    for (const body of bodies) {
      const bounds = new oc.Bnd_Box_1()
      try {
        oc.BRepBndLib.Add(body, bounds, false)
        if (bounds.IsVoid()) throw new Error(`Ein Körper für ${layer} besitzt keine gültigen Grenzen.`)
        const min = bounds.CornerMin()
        const max = bounds.CornerMax()
        try {
          const low = layer === 'SCHNITT_VERTIKAL' ? min.X() : min.Y()
          const high = layer === 'SCHNITT_VERTIKAL' ? max.X() : max.Y()
          if (low >= coordinate) continue
          if (high <= coordinate) {
            retained.push(body)
            continue
          }
          const margin = 1
          const corner = new oc.gp_Pnt_3(min.X() - margin, min.Y() - margin, min.Z() - margin)
          try {
            const dx = (layer === 'SCHNITT_VERTIKAL' ? coordinate : max.X() + margin) - min.X() + margin
            const dy = (layer === 'SCHNITT_HORIZONTAL' ? coordinate : max.Y() + margin) - min.Y() + margin
            const box = new oc.BRepPrimAPI_MakeBox_3(corner, dx, dy, max.Z() - min.Z() + 2 * margin)
            try {
              const tool = box.Shape()
              try {
                const progress = new oc.Message_ProgressRange_1()
                try {
                  const common = new oc.BRepAlgoAPI_Common_3(body, tool, progress)
                  try {
                    if (!common.IsDone()) throw new Error(`Die Körper für ${layer} konnten nicht geschnitten werden.`)
                    const shape = common.Shape()
                    if (shape.IsNull()) { shape.delete(); throw new Error(`Der Körper für ${layer} ist ungültig.`) }
                    clipped.push(shape)
                    retained.push(shape)
                  } finally { common.delete() }
                } finally { progress.delete() }
              } finally { tool.delete() }
            } finally { box.delete() }
          } finally { corner.delete() }
        } finally { max.delete(); min.delete() }
      } finally { bounds.delete() }
    }
    return retained.length ? visibleProjection(oc, retained, width, layer) : []
  } finally { for (const body of clipped) body.delete() }
}

export function exportDxf(oc: OpenCascadeInstance, bodies: TopoDS_Shape[], width: number, height: number, grid: WireGrid): Uint8Array<ArrayBuffer> {
  const cutX = verticalCutPosition(width, grid)
  self.postMessage({ type: 'status', message: 'Vertikalschnitt wird berechnet …' })
  const vertical = section(oc, bodies, 'SCHNITT_VERTIKAL', width, cutX)
  self.postMessage({ type: 'status', message: 'Horizontalschnitt wird berechnet …' })
  const horizontal = section(oc, bodies, 'SCHNITT_HORIZONTAL', width, height / 2)
  self.postMessage({ type: 'status', message: 'Sichtbare Konturen im Vertikalschnitt werden berechnet …' })
  const verticalView = sectionProjection(oc, bodies, width, 'SCHNITT_VERTIKAL', cutX)
  self.postMessage({ type: 'status', message: 'Sichtbare Konturen im Horizontalschnitt werden berechnet …' })
  const horizontalView = sectionProjection(oc, bodies, width, 'SCHNITT_HORIZONTAL', height / 2)
  self.postMessage({ type: 'status', message: 'Sichtbare Vorderansicht wird berechnet …' })
  const front = visibleProjection(oc, bodies, width, 'ANSICHT')
  return makeDxf({ ANSICHT: front, SCHNITT_VERTIKAL: vertical, SCHNITT_HORIZONTAL: horizontal, ANSICHT_VERTIKAL: verticalView, ANSICHT_HORIZONTAL: horizontalView })
}
