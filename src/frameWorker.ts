import type { OpenCascadeInstance, Quantity_Color, TDF_Label, TopAbs_ShapeEnum, TopoDS_Shape, TopoDS_Wire, XCAFDoc_ColorTool, XCAFDoc_ColorType } from 'opencascade.js'
import { arcMidpoint, FRAME_PROFILE, GRID_LINE, HOLE_DIAMETER, HOLE_LINE, frameError, framePoint, holePositions, stepExportTransform } from './frame'
import type { FrameSide as Side, Point3, ProfilePoint } from './frame'
import { HOLDER_WIDTH, holderAxes, holderPlacements, holderPoint, holderPointAtAxis } from './holder'
import type { HolderPlacement } from './holder'
import { HOLDER_PROFILE } from './holderProfile'
import { slatLength, slatPlacements, slatPoint } from './slat'
import { INITIAL_SLAT_PROFILE, LONG_END_SLAT_PROFILE, SHORT_END_SLAT_PROFILE, SLAT_PROFILE } from './slatProfiles'
import type { SlatPlacement } from './slat'
import { CORD_COLOR, CORD_DEPTH, CORD_PROFILE_Y, CORD_RADIUS, WIRE_COLOR, WIRE_DEPTH, WIRE_INSET, WIRE_SIZE, wireLayout, wirePositions } from './wireGrid'
import type { WireGrid } from './wireGrid'
import { stepBodyColor } from './stepColors'
import { CONNECTOR_CIRCLES, CONNECTOR_DEPTH, CONNECTOR_PROFILE, CONNECTOR_SLOTS, CONNECTOR_THICKNESS, INTERMEDIATE_DEPTH, INTERMEDIATE_END_INSET, INTERMEDIATE_PROFILE, connectorPoint, intermediateHoles, intermediateLength } from './intermediateProfile'
import { validateStepFile } from './stepFileValidation'
import { exportDxf } from './dxfExport'

type Kernel = OpenCascadeInstance

let oc: Kernel
let bodies: TopoDS_Shape[] = []
let solidCounts: number[] = []
let splitHolders = false
let wireBodyIndex: number | null = null

function makeProfileWire(profile: ProfilePoint[], mapPoint: (point: ProfilePoint) => Point3): TopoDS_Wire {
  const wireMaker = new oc.BRepBuilderAPI_MakeWire_1()
  try {
    for (let i = 0; i < profile.length; i++) {
      const start = profile[i]
      const end = profile[(i + 1) % profile.length]
      const a = new oc.gp_Pnt_3(...mapPoint(start))
      const b = new oc.gp_Pnt_3(...mapPoint(end))
      try {
        let edgeMaker: InstanceType<Kernel['BRepBuilderAPI_MakeEdge']>
        if (start.bulge) {
          const middle = new oc.gp_Pnt_3(...mapPoint(arcMidpoint(start, end)))
          try {
            const arc = new oc.GC_MakeArcOfCircle_4(a, middle, b)
            try {
              const trimmed = arc.Value()
              try {
                const curve = new oc.Handle_Geom_Curve_2(trimmed.get())
                try { edgeMaker = new oc.BRepBuilderAPI_MakeEdge_24(curve) } finally { curve.delete() }
              } finally { trimmed.delete() }
            } finally { arc.delete() }
          } finally { middle.delete() }
        } else {
          edgeMaker = new oc.BRepBuilderAPI_MakeEdge_3(a, b)
        }
        try {
          if (!edgeMaker.IsDone()) throw new Error('DXF-Profilkante konnte nicht erzeugt werden.')
          const edge = edgeMaker.Edge()
          try { wireMaker.Add_1(edge) } finally { edge.delete() }
        } finally { edgeMaker.delete() }
      } finally { a.delete(); b.delete() }
    }
    if (!wireMaker.IsDone()) throw new Error('DXF-Profilkontur konnte nicht geschlossen werden.')
    return wireMaker.Wire()
  } finally { wireMaker.delete() }
}

function makeProfile(side: Side, width: number, height: number): TopoDS_Shape {
  const vertical = side === 'left' || side === 'right'
  const length = vertical ? height : width
  const margin = 30
  const wire = makeProfileWire(FRAME_PROFILE, (point) => framePoint(side, point, -margin, width, height))
  try {
    const faceMaker = new oc.BRepBuilderAPI_MakeFace_15(wire, true)
    try {
      if (!faceMaker.IsDone()) throw new Error('DXF-Profilfläche konnte nicht erzeugt werden.')
      const face = faceMaker.Face()
      try {
        const vector = vertical ? new oc.gp_Vec_4(0, length + 2 * margin, 0) : new oc.gp_Vec_4(length + 2 * margin, 0, 0)
        try {
          const prism = new oc.BRepPrimAPI_MakePrism_1(face, vector, true, true)
          try {
            const progress = new oc.Message_ProgressRange_1()
            try { prism.Build(progress) } finally { progress.delete() }
            if (!prism.IsDone()) throw new Error('Das Rahmenprofil konnte nicht extrudiert werden.')
            const shape = prism.Shape()
            try { return trimProfile(shape, side, width, height) } finally { shape.delete() }
          } finally { prism.delete() }
        } finally { vector.delete() }
      } finally { face.delete() }
    } finally { faceMaker.delete() }
  } finally { wire.delete() }
}

function makeExtrudedProfile(profile: ProfilePoint[], mapPoint: (point: ProfilePoint) => Point3, length: number, name: string, axis: 'x' | 'y' | 'z' = 'x'): TopoDS_Shape {
  const wire = makeProfileWire(profile, mapPoint)
  try {
    const faceMaker = new oc.BRepBuilderAPI_MakeFace_15(wire, true)
    try {
      if (!faceMaker.IsDone()) throw new Error(`Die ${name}profilfläche konnte nicht erzeugt werden.`)
      const face = faceMaker.Face()
      try {
        const vector = new oc.gp_Vec_4(axis === 'x' ? length : 0, axis === 'y' ? length : 0, axis === 'z' ? length : 0)
        try {
          const prism = new oc.BRepPrimAPI_MakePrism_1(face, vector, true, true)
          try {
            const progress = new oc.Message_ProgressRange_1()
            try { prism.Build(progress) } finally { progress.delete() }
            if (!prism.IsDone()) throw new Error(`Das ${name}profil konnte nicht extrudiert werden.`)
            return prism.Shape()
          } finally { prism.delete() }
        } finally { vector.delete() }
      } finally { face.delete() }
    } finally { faceMaker.delete() }
  } finally { wire.delete() }
}

function translateProfile(shape: TopoDS_Shape, x: number, y: number): TopoDS_Shape {
  const vector = new oc.gp_Vec_4(x, y, 0)
  const transform = new oc.gp_Trsf_1()
  try {
    transform.SetTranslation_1(vector)
    const moved = new oc.BRepBuilderAPI_Transform_2(shape, transform, false)
    try {
      if (!moved.IsDone()) throw new Error('Das Profil konnte nicht positioniert werden.')
      return moved.Shape()
    } finally { moved.delete() }
  } finally { transform.delete(); vector.delete() }
}

function mirrorVerticalProfile(shape: TopoDS_Shape, width: number): TopoDS_Shape {
  const transform = new oc.gp_Trsf_1()
  try {
    transform.SetValues(-1, 0, 0, width, 0, 1, 0, 0, 0, 0, 1, 0)
    const mirrored = new oc.BRepBuilderAPI_Transform_2(shape, transform, false)
    try {
      if (!mirrored.IsDone()) throw new Error('Das rechte Rahmenprofil konnte nicht gespiegelt werden.')
      return mirrored.Shape()
    } finally { mirrored.delete() }
  } finally { transform.delete() }
}

function placeHolder(prototype: TopoDS_Shape, axis: number, placement: HolderPlacement, height: number): TopoDS_Shape {
  const x = axis - (GRID_LINE - HOLE_LINE)
  const shape = translateProfile(prototype, x, placement.offset)
  if (placement.cut <= 0) return shape
  try {
    const [startX] = holderPointAtAxis(axis, HOLDER_PROFILE[0], placement.offset)
    const corner = new oc.gp_Pnt_3(startX - 1, placement.offset + placement.cut, -1)
    try {
      const box = new oc.BRepPrimAPI_MakeBox_3(corner, HOLDER_WIDTH + 2, height, 40)
      try {
        const tool = box.Shape()
        try {
          const progress = new oc.Message_ProgressRange_1()
          try {
            const common = new oc.BRepAlgoAPI_Common_3(shape, tool, progress)
            try {
              if (!common.IsDone()) throw new Error('Der unterste Halter konnte nicht gekürzt werden.')
              const result = common.Shape()
              if (result.IsNull()) throw new Error('Der gekürzte Halter ist leer.')
              return result
            } finally { common.delete() }
          } finally { progress.delete() }
        } finally { tool.delete() }
      } finally { box.delete() }
    } finally { corner.delete() }
  } finally { shape.delete() }
}

function trimProfile(shape: TopoDS_Shape, side: Side, width: number, height: number): TopoDS_Shape {
  const length = side === 'left' || side === 'right' ? height : width
  const low = -Math.min(1, (length - 2 * GRID_LINE) / 4)
  const high = 41
  const points: Point3[] = [
    framePoint(side, { x: -1, y: low }, GRID_LINE - low, width, height),
    framePoint(side, { x: -1, y: low }, length + low - GRID_LINE, width, height),
    framePoint(side, { x: -1, y: high }, length + high - GRID_LINE, width, height),
    framePoint(side, { x: -1, y: high }, GRID_LINE - high, width, height),
  ]
  const polygon = new oc.BRepBuilderAPI_MakePolygon_1()
  try {
    for (const coords of points) {
      const p = new oc.gp_Pnt_3(...coords)
      try { polygon.Add_1(p) } finally { p.delete() }
    }
    polygon.Close()
    const wire = polygon.Wire()
    try {
      const faceMaker = new oc.BRepBuilderAPI_MakeFace_15(wire, true)
      try {
        const face = faceMaker.Face()
        try {
          const vector = new oc.gp_Vec_4(0, 0, 36)
          try {
            const prism = new oc.BRepPrimAPI_MakePrism_1(face, vector, true, true)
            try {
              const tool = prism.Shape()
              try {
                const progress = new oc.Message_ProgressRange_1()
                try {
                  const common = new oc.BRepAlgoAPI_Common_3(shape, tool, progress)
                  try {
                    if (!common.IsDone()) throw new Error('Die Gehrung konnte nicht erzeugt werden.')
                    const result = common.Shape()
                    if (result.IsNull()) throw new Error('Die Gehrung ist leer.')
                    return result
                  } finally { common.delete() }
                } finally { progress.delete() }
              } finally { tool.delete() }
            } finally { prism.delete() }
          } finally { vector.delete() }
        } finally { face.delete() }
      } finally { faceMaker.delete() }
    } finally { wire.delete() }
  } finally { polygon.delete() }
}

function drillProfile(shape: TopoDS_Shape, side: 'left' | 'right', width: number, height: number, center?: number): TopoDS_Shape {
  const builder = new oc.BRep_Builder()
  const tools = new oc.TopoDS_Compound()
  const direction = new oc.gp_Dir_4(0, 0, 1)
  try {
    builder.MakeCompound(tools)
    for (const position of center === undefined ? holePositions(height) : intermediateHoles(height)) {
      const coords: Point3 = center === undefined ? framePoint(side, { x: 26, y: HOLE_LINE }, position, width, height) : [center, position, 26]
      const point = new oc.gp_Pnt_3(...coords)
      try {
        const axis = new oc.gp_Ax2_3(point, direction)
        try {
          const cylinder = new oc.BRepPrimAPI_MakeCylinder_3(axis, HOLE_DIAMETER / 2, 4)
          try {
            const cutter = cylinder.Shape()
            try { builder.Add(tools, cutter) } finally { cutter.delete() }
          } finally { cylinder.delete() }
        } finally { axis.delete() }
      } finally { point.delete() }
    }
    const progress = new oc.Message_ProgressRange_1()
    try {
      const cut = new oc.BRepAlgoAPI_Cut_3(shape, tools, progress)
      try {
        if (!cut.IsDone()) throw new Error('Das Lochraster konnte nicht gestanzt werden.')
        const result = cut.Shape()
        if (result.IsNull()) throw new Error('Das gestanzte Profil ist leer.')
        return result
      } finally { cut.delete() }
    } finally { progress.delete() }
  } finally { direction.delete(); tools.delete(); builder.delete() }
}

function addIntermediateProfiles(width: number, height: number, grid: WireGrid) {
  const { supports } = wireLayout(width, grid)
  for (const [index, center] of supports.entries()) {
    self.postMessage({ type: 'status', message: `Zwischenleiste ${index + 1} von ${supports.length} wird erzeugt …` })
    const raw = makeExtrudedProfile(INTERMEDIATE_PROFILE, (point) =>
      [center + point.x - 15, INTERMEDIATE_END_INSET, INTERMEDIATE_DEPTH + point.y], intermediateLength(height), 'Zwischenleisten', 'y')
    try {
      const drilled = drillProfile(raw, 'left', width, height, center)
      try { solidCounts.push(validateProfile(drilled)) } catch (error) { drilled.delete(); throw error }
      bodies.push(drilled)
    } finally { raw.delete() }
    for (const top of [true, false]) {
      const plate = makeExtrudedProfile(CONNECTOR_PROFILE, (point) => connectorPoint(point, center, height, top), CONNECTOR_THICKNESS, 'T-Verbinder', 'z')
      const builder = new oc.BRep_Builder()
      const tools = new oc.TopoDS_Compound()
      try {
        builder.MakeCompound(tools)
        for (const slot of CONNECTOR_SLOTS) {
          const tool = makeExtrudedProfile(slot, (point) => {
            const [x, y] = connectorPoint(point, center, height, top)
            return [x, y, CONNECTOR_DEPTH - 1]
          }, CONNECTOR_THICKNESS + 2, 'Langloch', 'z')
          try { builder.Add(tools, tool) } finally { tool.delete() }
        }
        const direction = new oc.gp_Dir_4(0, 0, 1)
        try {
          for (const y of CONNECTOR_CIRCLES) {
            const [x, along] = connectorPoint({ x: 4.300048828125, y }, center, height, top)
            const origin = new oc.gp_Pnt_3(x, along, CONNECTOR_DEPTH - 1)
            try {
              const axis = new oc.gp_Ax2_3(origin, direction)
              try {
                const cylinder = new oc.BRepPrimAPI_MakeCylinder_3(axis, 2.25, CONNECTOR_THICKNESS + 2)
                try {
                  const tool = cylinder.Shape()
                  try { builder.Add(tools, tool) } finally { tool.delete() }
                } finally { cylinder.delete() }
              } finally { axis.delete() }
            } finally { origin.delete() }
          }
        } finally { direction.delete() }
        const progress = new oc.Message_ProgressRange_1()
        try {
          const cut = new oc.BRepAlgoAPI_Cut_3(plate, tools, progress)
          try {
            if (!cut.IsDone()) throw new Error('Der T-Verbinder konnte nicht gelocht werden.')
            const result = cut.Shape()
            try { solidCounts.push(validateProfile(result)) } catch (error) { result.delete(); throw error }
            bodies.push(result)
          } finally { cut.delete() }
        } finally { progress.delete() }
      } finally { tools.delete(); builder.delete(); plate.delete() }
    }
  }
}

function countSolids(shape: TopoDS_Shape): number {
  const explorer = new oc.TopExp_Explorer_2(shape, oc.TopAbs_ShapeEnum.TopAbs_SOLID as TopAbs_ShapeEnum, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as TopAbs_ShapeEnum)
  let count = 0
  try {
    for (; explorer.More(); explorer.Next()) count++
  } finally { explorer.delete() }
  return count
}

function validateProfile(shape: TopoDS_Shape, allowMultiple = false): number {
  const count = countSolids(shape)
  if (count === 0 || (!allowMultiple && count !== 1)) throw new Error('Das Profil enthält nicht die erwartete Anzahl an Volumenkörpern.')
  const analyzer = new oc.BRepCheck_Analyzer(shape, true, false)
  try {
    if (!analyzer.IsValid_2()) throw new Error('Das Profil ist geometrisch ungültig.')
  } finally { analyzer.delete() }
  return count
}

function addWireGrid(width: number, height: number, grid: Exclude<WireGrid, 'none'>) {
  wireBodyIndex = bodies.length
  const builder = new oc.BRep_Builder()
  const wires = new oc.TopoDS_Compound()
  try {
    builder.MakeCompound(wires)
    let count = 0
    for (const field of wireLayout(width, grid).fields) {
      for (const vertical of [true, false]) {
        const positions = wirePositions(vertical ? field.end - field.start + 2 * WIRE_INSET : height, grid)
        const point = new oc.gp_Pnt_3(vertical ? field.start - WIRE_INSET - WIRE_SIZE / 2 : field.start, vertical ? WIRE_INSET : -WIRE_SIZE / 2, WIRE_DEPTH - WIRE_SIZE / 2)
        try {
          const box = new oc.BRepPrimAPI_MakeBox_3(point, vertical ? WIRE_SIZE : field.end - field.start, vertical ? height - 2 * WIRE_INSET : WIRE_SIZE, WIRE_SIZE)
          try {
            const prototype = box.Shape()
            try {
              validateProfile(prototype)
              for (const position of positions) {
                const wire = translateProfile(prototype, vertical ? position : 0, vertical ? 0 : position)
                try { builder.Add(wires, wire) } finally { wire.delete() }
                count++
              }
            } finally { prototype.delete() }
          } finally { box.delete() }
        } finally { point.delete() }
      }
    }
    if (countSolids(wires) !== count) throw new Error('Das Drahtgitter enthält nicht alle Drähte.')
    bodies.push(wires)
    solidCounts.push(count)
  } catch (error) {
    wires.delete()
    throw error
  } finally { builder.delete() }

  for (const side of ['left', 'right', 'top', 'bottom'] as const) {
    const vertical = side === 'left' || side === 'right'
    const length = vertical ? height : width
    const start = new oc.gp_Pnt_3(...framePoint(side, { x: CORD_DEPTH, y: CORD_PROFILE_Y }, -30, width, height))
    const direction = vertical ? new oc.gp_Dir_4(0, 1, 0) : new oc.gp_Dir_4(1, 0, 0)
    try {
      const axis = new oc.gp_Ax2_3(start, direction)
      try {
        const cylinder = new oc.BRepPrimAPI_MakeCylinder_3(axis, CORD_RADIUS, length + 60)
        try {
          const uncut = cylinder.Shape()
          try {
            const cord = trimProfile(uncut, side, width, height)
            try { solidCounts.push(validateProfile(cord)) } catch (error) { cord.delete(); throw error }
            bodies.push(cord)
          } finally { uncut.delete() }
        } finally { cylinder.delete() }
      } finally { axis.delete() }
    } finally { direction.delete(); start.delete() }
  }
  for (const center of wireLayout(width, grid).supports) {
    for (const x of [center - 11.5, center + 11.5]) {
      const start = new oc.gp_Pnt_3(x, INTERMEDIATE_END_INSET, CORD_DEPTH)
      const direction = new oc.gp_Dir_4(0, 1, 0)
      try {
        const axis = new oc.gp_Ax2_3(start, direction)
        try {
          const cylinder = new oc.BRepPrimAPI_MakeCylinder_3(axis, CORD_RADIUS, intermediateLength(height))
          try {
            const cord = cylinder.Shape()
            try { solidCounts.push(validateProfile(cord)) } catch (error) { cord.delete(); throw error }
            bodies.push(cord)
          } finally { cylinder.delete() }
        } finally { axis.delete() }
      } finally { direction.delete(); start.delete() }
    }
  }
}

async function build(width: number, height: number, wireGrid: WireGrid) {
  const error = frameError(width, height)
  if (error) throw new Error(error)
  self.postMessage({ type: 'status', message: 'CAD-Kernel wird geladen …' })
  const { default: initOpenCascade } = await import('opencascade.js')
  oc = await initOpenCascade()
  for (const [index, side] of (['left', 'right', 'top', 'bottom'] as const).entries()) {
    self.postMessage({ type: 'status', message: `Rahmenprofil ${index + 1} von 4 wird erzeugt …` })
    if (side === 'right') {
      bodies.push(mirrorVerticalProfile(bodies[0], width))
    } else {
      const profile = makeProfile(side, width, height)
      if (side === 'left') {
        self.postMessage({ type: 'status', message: 'Rahmenprofil 1 wird gelocht …' })
        try { bodies.push(drillProfile(profile, side, width, height)) } finally { profile.delete() }
      } else bodies.push(profile)
    }
    if (side === 'left') self.postMessage({ type: 'status', message: 'Rahmenprofil 1 wird überprüft …' })
    if (side === 'right') {
      if (countSolids(bodies[index]) !== solidCounts[0]) throw new Error('Das gespiegelte Rahmenprofil enthält nicht alle Volumenkörper.')
      solidCounts.push(solidCounts[0])
    } else solidCounts.push(validateProfile(bodies[index]))
  }
  const placements = holderPlacements(height)
  const prototype = makeExtrudedProfile(HOLDER_PROFILE, (point) => holderPoint('left', point, 0, width), HOLDER_WIDTH, 'Halter')
  const holderPrototypes = new Map<number, { shape: TopoDS_Shape; count: number }>()
  try {
    const count = validateProfile(prototype)
    holderPrototypes.set(0, { shape: prototype, count })
    for (const [axisIndex, axis] of holderAxes(width, wireGrid).entries()) {
      for (const [index, placement] of placements.entries()) {
        const position = axisIndex === 0 ? 'links' : axisIndex === 1 ? 'rechts' : `Zwischenleiste ${axisIndex - 1}`
        self.postMessage({ type: 'status', message: `Halter ${position} ${index + 1} von ${placements.length} wird erzeugt …` })
        let source = holderPrototypes.get(placement.cut)
        if (!source) {
          const shape = placeHolder(prototype, GRID_LINE - HOLE_LINE, { offset: 0, cut: placement.cut }, height)
          let count: number
          try { count = validateProfile(shape, true) } catch (error) { shape.delete(); throw error }
          source = { shape, count }
          holderPrototypes.set(placement.cut, source)
        }
        const holder = translateProfile(source.shape, axis - (GRID_LINE - HOLE_LINE), placement.offset)
        if (source.count > 1) splitHolders = true
        bodies.push(holder)
        solidCounts.push(source.count)
      }
    }
  } finally {
    for (const source of holderPrototypes.values()) {
      if (source.shape !== prototype) source.shape.delete()
    }
    prototype.delete()
  }
  const slats = slatPlacements(height)
  const profiles = { initial: INITIAL_SLAT_PROFILE, normal: SLAT_PROFILE, shortEnd: SHORT_END_SLAT_PROFILE, longEnd: LONG_END_SLAT_PROFILE }
  const prototypes = new Map<SlatPlacement['kind'], TopoDS_Shape>()
  try {
    for (const kind of new Set(slats.map((slat) => slat.kind))) {
      const prototype = makeExtrudedProfile(profiles[kind], (point) => slatPoint(point, 0), slatLength(width), 'Lamellen')
      prototypes.set(kind, prototype)
      validateProfile(prototype)
    }
    for (const [index, slat] of slats.entries()) {
      self.postMessage({ type: 'status', message: `Lamelle ${index + 1} von ${slats.length} wird erzeugt …` })
      const source = prototypes.get(slat.kind)
      if (!source) throw new Error('Das Lamellenprofil ist nicht verfügbar.')
      const shape = translateProfile(source, 0, slat.offset)
      solidCounts.push(1)
      bodies.push(shape)
    }
  } finally { for (const prototype of prototypes.values()) prototype.delete() }
  if (wireGrid !== 'none') {
    addIntermediateProfiles(width, height, wireGrid)
    self.postMessage({ type: 'status', message: 'Drahtgitter und Gummischnur werden erzeugt …' })
    addWireGrid(width, height, wireGrid)
  }
}

function colorComponent(label: TDF_Label, colors: XCAFDoc_ColorTool, color: Quantity_Color) {
  const referred = new oc.TDF_Label()
  try {
    const target = oc.XCAFDoc_ShapeTool.IsReference(label) ? referred : label
    if (target === referred && !oc.XCAFDoc_ShapeTool.GetReferredShape(label, referred)) throw new Error('Das STEP-Bauteil konnte nicht eingefärbt werden.')
    if (oc.XCAFDoc_ShapeTool.IsAssembly(target)) {
      const components = new oc.TDF_LabelSequence_1()
      try {
        if (!oc.XCAFDoc_ShapeTool.GetComponents(target, components, false) || components.Length() === 0) throw new Error('Die STEP-Baugruppe enthält keine Bauteile.')
        for (let i = 1; i <= components.Length(); i++) {
          const child = components.Value(i)
          try { colorComponent(child, colors, color) } finally { child.delete() }
        }
      } finally { components.delete() }
    } else {
      const type = oc.XCAFDoc_ColorType.XCAFDoc_ColorSurf as XCAFDoc_ColorType
      colors.SetColor_2(target, color, type)
      if (!colors.IsSet_1(target, type)) throw new Error('Die STEP-Farbe konnte nicht zugewiesen werden.')
    }
  } finally { referred.delete() }
}

function exportStep(width: number, surfaceColor: string) {
  if (!oc || bodies.length < 6) throw new Error('Das Rahmenmodell ist noch nicht bereit.')
  self.postMessage({ type: 'status', message: 'STEP-Datei wird geschrieben …' })
  const writer = new oc.STEPCAFControl_Writer_1()
  const transform = new oc.gp_Trsf_1()
  const app = oc.XCAFApp_Application.GetApplication()
  const document = new oc.Handle_TDocStd_Document_1()
  const format = new oc.TCollection_ExtendedString_2('MDTV-XCAF', true)
  const aluminum = new oc.Quantity_Color_1()
  const wireColor = new oc.Quantity_Color_1()
  const cordColor = new oc.Quantity_Color_1()
  const path = '/tmp/lueftungsgitter.step'
  try {
    if (!oc.Quantity_Color.ColorFromHex(surfaceColor, aluminum) ||
        !oc.Quantity_Color.ColorFromHex(WIRE_COLOR, wireColor) ||
        !oc.Quantity_Color.ColorFromHex(CORD_COLOR, cordColor)) throw new Error('Eine STEP-Farbe ist ungültig.')
    app.get().NewDocument_2(format, document)
    if (document.IsNull()) throw new Error('Das STEP-Dokument konnte nicht erstellt werden.')
    const main = document.get().Main()
    const shapesHandle = oc.XCAFDoc_DocumentTool.ShapeTool(main)
    const colorsHandle = oc.XCAFDoc_DocumentTool.ColorTool(main)
    try {
      const shapes = shapesHandle.get()
      const colors = colorsHandle.get()
      const assembly = shapes.NewShape()
      try {
        // Drehung um 180° um die Y-Achse: Vorderseite nach oben, Lochraster oben belassen.
        transform.SetValues(...stepExportTransform(width))
        for (const [index, body] of bodies.entries()) {
          const rotated = new oc.BRepBuilderAPI_Transform_2(body, transform, false)
          try {
            if (!rotated.IsDone()) throw new Error('Das Rahmenprofil konnte für den STEP-Export nicht ausgerichtet werden.')
            const shape = rotated.Shape()
            try {
              if (countSolids(shape) !== solidCounts[index]) throw new Error('Beim Ausrichten hat sich die Anzahl der Volumenkörper geändert.')
              const component = shapes.AddComponent_2(assembly, shape, true)
              try {
                if (component.IsNull()) throw new Error('Das STEP-Bauteil konnte nicht hinzugefügt werden.')
                const colorCode = stepBodyColor(index, wireBodyIndex, surfaceColor)
                const color = colorCode === surfaceColor ? aluminum : colorCode === WIRE_COLOR ? wireColor : cordColor
                colorComponent(component, colors, color)
              } finally { component.delete() }
            } finally { shape.delete() }
          } finally { rotated.delete() }
        }
        shapes.UpdateAssemblies()
        writer.SetColorMode(true)
        const progress = new oc.Message_ProgressRange_1()
        try {
          if (!writer.Perform_2(document, path, progress)) throw new Error('Die eingefärbte STEP-Datei konnte nicht geschrieben werden.')
        } finally { progress.delete() }
      } finally { assembly.delete() }
    } finally { colorsHandle.delete(); shapesHandle.delete(); main.delete() }
    self.postMessage({ type: 'status', message: 'STEP-Datei wird überprüft …' })
    const bytes = oc.FS.readFile(path)
    validateStepFile(bytes, bodies.length)
    self.postMessage({ type: 'step', bytes, splitHolders }, { transfer: [bytes.buffer] })
  } finally {
    if (oc.FS.analyzePath(path).exists) oc.FS.unlink(path)
    if (!document.IsNull()) app.get().Close(document)
    cordColor.delete()
    wireColor.delete()
    aluminum.delete()
    format.delete()
    document.delete()
    app.delete()
    transform.delete()
    writer.delete()
  }
}

self.onmessage = (event: MessageEvent<{ width: number; height: number; wireGrid: WireGrid; color: string; format: 'step' | 'dxf' }>) => {
  void build(event.data.width, event.data.height, event.data.wireGrid)
    .then(() => {
      if (event.data.format === 'step') exportStep(event.data.width, event.data.color)
      else {
        const bytes = exportDxf(oc, bodies, event.data.width, event.data.height, event.data.wireGrid)
        self.postMessage({ type: 'dxf', bytes }, { transfer: [bytes.buffer] })
      }
    })
    .catch((error: unknown) => self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) }))
}
