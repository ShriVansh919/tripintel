import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { mesh as topoMesh } from 'topojson-client'
import { LOOKS, type GlobeColors, type LookName } from './looks'
import { legPace, ROUTE_DELAY_MS, type Route, type RouteLine, type RoutePoint } from './route'
import type { Point } from './types'

export type GlobeEvents = {
  onReady: () => void
  onCity: (name: string) => void
  onStop: (index: number) => void
  /** How far the planet reaches behind the text: 0 is not at all, 1 is all the way. */
  onReach: (amount: number) => void
}

const HOME = { lat: 22, lng: 62 }
const ARC_POINTS = 96
const HOME_LIFT = 0.17
const TRIP_LIFT = 0.29
/** How far right of the middle the planet sits when only the left side has text. */
const ASIDE = 0.17
/** Three columns fit from this width. */
export const WIDE = 1100

const earthVertex = /* glsl */ `
  varying vec2 vUv; varying vec3 vNormalW; varying vec3 vPositionW;
  void main() {
    vUv = uv; vNormalW = normalize(position); vPositionW = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`

const earthFragment = /* glsl */ `
  uniform sampler2D land; uniform sampler2D lights; uniform sampler2D relief; uniform vec3 sun;
  uniform vec3 cLow; uniform vec3 cMid; uniform vec3 cHigh; uniform vec3 cSeaDark; uniform vec3 cSeaLit;
  uniform vec3 cGlint; uniform vec3 cCoast; uniform vec3 cCity; uniform vec3 cRim;
  varying vec2 vUv; varying vec3 vNormalW; varying vec3 vPositionW;
  float height(vec2 uv) { return texture2D(relief, uv).r; }
  void main() {
    vec3 n = normalize(vNormalW);
    vec3 view = normalize(cameraPosition - vPositionW);
    vec3 east = normalize(vec3(n.z, 0.0, -n.x) + vec3(1e-5));
    vec3 north = cross(n, east);
    // Up close the height map is stretched, so the mountains get softer instead of lumpy.
    float near = 1.0 - smoothstep(1.7, 3.2, length(cameraPosition));
    vec2 px = vec2(1.0 / 2048.0, 1.0 / 1024.0) * mix(1.0, 1.7, near);
    float isLand = smoothstep(0.35, 0.65, texture2D(land, vUv).r);
    float dx = height(vUv + vec2(px.x, 0.0)) - height(vUv - vec2(px.x, 0.0));
    float dy = height(vUv + vec2(0.0, px.y)) - height(vUv - vec2(0.0, px.y));
    vec3 bumped = normalize(n - (east * dx + north * dy) * mix(5.0, 1.9, near) * isLand);

    float day = smoothstep(-0.22, 0.75, dot(n, sun));
    float shade = max(dot(bumped, sun), 0.0);
    float h = height(vUv);

    vec3 ground = mix(cLow, cMid, smoothstep(0.0, 0.3, h));
    float light = 0.035 + 1.25 * shade * day;
    // Peaks only turn pale where the sun reaches them; in shadow a pale colour looks like mud.
    ground = mix(ground, cHigh, smoothstep(0.36, 1.15, h) * smoothstep(0.25, 0.95, light) * mix(1.0, 0.5, near));
    vec3 landColor = ground * light;

    float facing = max(dot(reflect(-sun, n), view), 0.0);
    vec3 sea = mix(cSeaDark, cSeaLit, day) + cGlint * (pow(facing, 9.0) * 0.035 + pow(facing, 60.0) * 0.05);

    vec3 color = mix(sea, landColor, isLand);
    float coast = isLand * (1.0 - smoothstep(0.5, 0.95, texture2D(land, vUv).r));
    color += cCoast * coast * 0.25 * (0.25 + day);

    float city = smoothstep(0.36, 0.85, texture2D(lights, vUv).r);
    color += cCity * city * mix(1.9, 0.3, day);

    float rim = pow(1.0 - max(dot(n, view), 0.0), 3.2);
    color += cRim * rim * (0.06 + 0.95 * day);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }`

const airFragment = /* glsl */ `
  uniform vec3 sun; uniform vec3 cAir; varying vec3 vNormalW; varying vec3 vPositionW;
  void main() {
    vec3 ray = normalize(vPositionW - cameraPosition);
    float miss = length(cross(cameraPosition, ray));
    vec3 closest = normalize(cameraPosition - ray * dot(cameraPosition, ray));
    float glow = pow(1.0 - smoothstep(0.985, 1.22, miss), 6.0);
    float side = smoothstep(-0.55, 0.9, dot(closest, sun));
    gl_FragColor = vec4(cAir * glow * (0.04 + side * 0.95), 1.0);
    #include <colorspace_fragment>
  }`

function toVector({ lat, lng }: { lat: number; lng: number }, radius = 1) {
  const phi = THREE.MathUtils.degToRad(90 - lat)
  const theta = THREE.MathUtils.degToRad(lng + 180)
  return new THREE.Vector3(-Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)).multiplyScalar(radius)
}

function slerp(a: THREE.Vector3, b: THREE.Vector3, t: number) {
  const angle = a.angleTo(b)
  if (angle < 1e-4) return a.clone()
  // Opposite sides of the planet have no single shortest path, so pick one.
  if (angle > Math.PI - 1e-3) return a.clone().applyAxisAngle(new THREE.Vector3(-a.y, a.x, 0.01).cross(a).normalize(), t * angle)
  return a.clone().multiplyScalar(Math.sin((1 - t) * angle)).addScaledVector(b, Math.sin(t * angle)).divideScalar(Math.sin(angle))
}

type Tints = Record<keyof GlobeColors, THREE.Color>

function tintsFor(look: LookName) {
  return Object.fromEntries(Object.entries(LOOKS[look].globe).map(([key, hex]) => [key, new THREE.Color(hex)])) as Tints
}

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

type Marker = { position: THREE.Vector3; element: HTMLElement; label: HTMLElement; showAt: number; width: number; side: number }
type City = { name: string; position: THREE.Vector3; element: HTMLElement; width: number }
type Arc = { line: Line2; points: THREE.Vector3[]; startAt: number }
type Target = { box: [number, number, number, number]; run: () => void }
type Flight = { from: THREE.Vector3; to: THREE.Vector3; startAt: number; duration: number }

export class Globe {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60)
  private controls: OrbitControls
  private sun = new THREE.Vector3(1, 0, 0)
  private routes = new THREE.Group()
  private spark: THREE.Points
  private markers: Marker[] = []
  private arcs: Arc[] = []
  private cities: City[] = []
  private flight: Flight | null = null
  private busy = false
  private idleAt = 0
  private frame = 0
  private disposed = false
  private size = { width: 1, height: 1 }
  private observer: ResizeObserver
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  private hasTrip = false
  private legMs = legPace(1)
  private framed: { center: THREE.Vector3; distance: number } | null = null
  private dived = false
  private guided = false
  private reach = 0
  /** How far up the planet sits on phones, as part of the screen height. */
  private lift = HOME_LIFT
  private aside = ASIDE
  private targets: Target[] = []
  private pressed: { x: number; y: number; at: number } | null = null
  /** Shared by every material, so changing a tint recolours the whole scene. */
  private tints: Tints
  private nextTints: Tints | null = null

  constructor(private host: HTMLElement, private overlay: HTMLElement, look: LookName, private events: GlobeEvents) {
    this.tints = tintsFor(look)
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    host.append(this.renderer.domElement)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    Object.assign(this.controls, {
      enablePan: false, enableDamping: true, dampingFactor: 0.045, zoomSpeed: 0.6,
      minDistance: 1.35, maxDistance: 9, minPolarAngle: 0.25, maxPolarAngle: Math.PI - 0.25,
    })
    this.controls.addEventListener('start', () => {
      this.flight = null
      this.idleAt = Infinity
    })
    this.controls.addEventListener('end', () => { this.idleAt = performance.now() + 3500 })

    const manager = new THREE.LoadingManager()
    manager.onLoad = () => { if (!this.disposed) events.onReady() }
    const loader = new THREE.TextureLoader(manager)
    const texture = (name: string) => {
      const t = loader.load(`/earth/${name}.webp`)
      t.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
      t.wrapS = THREE.RepeatWrapping
      return t
    }

    this.scene.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(1, 160, 100),
        new THREE.ShaderMaterial({
          vertexShader: earthVertex, fragmentShader: earthFragment,
          uniforms: { land: { value: texture('land') }, lights: { value: texture('lights') }, relief: { value: texture('relief') }, sun: { value: this.sun },
            cLow: { value: this.tints.low }, cMid: { value: this.tints.mid }, cHigh: { value: this.tints.high },
            cSeaDark: { value: this.tints.seaDark }, cSeaLit: { value: this.tints.seaLit }, cGlint: { value: this.tints.glint },
            cCoast: { value: this.tints.coast }, cCity: { value: this.tints.city }, cRim: { value: this.tints.rim },
          },
        }),
      ),
      new THREE.Mesh(
        new THREE.SphereGeometry(1.26, 96, 64),
        new THREE.ShaderMaterial({
          vertexShader: earthVertex, fragmentShader: airFragment, uniforms: { sun: { value: this.sun }, cAir: { value: this.tints.air } },
          side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        }),
      ),
      this.stars(),
      this.routes,
    )

    const dot = document.createElement('canvas')
    dot.width = dot.height = 64
    const ctx = dot.getContext('2d')!
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, '#fff')
    gradient.addColorStop(0.25, 'rgba(255,255,255,.8)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 64, 64)
    this.spark = new THREE.Points(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]),
      new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dot), size: 20, sizeAttenuation: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    )
    ;(this.spark.material as THREE.PointsMaterial).color = this.tints.spark
    this.spark.frustumCulled = false
    this.spark.visible = false
    this.scene.add(this.spark)
    void this.borders()
    void this.mapCities()

    const canvas = this.renderer.domElement
    canvas.addEventListener('pointerdown', (e) => { this.pressed = { x: e.offsetX, y: e.offsetY, at: e.timeStamp } })
    canvas.addEventListener('pointerup', (e) => {
      const start = this.pressed
      this.pressed = null
      const tapped = start && Math.hypot(e.offsetX - start.x, e.offsetY - start.y) < 6 && e.timeStamp - start.at < 500
      if (tapped) this.targetAt(e.offsetX, e.offsetY)?.run()
    })
    canvas.addEventListener('pointermove', (e) => {
      if (!e.buttons) canvas.style.cursor = this.targetAt(e.offsetX, e.offsetY) ? 'pointer' : ''
    })

    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(host)
    this.resize()
    this.camera.position.copy(toVector({ lat: HOME.lat, lng: HOME.lng - 50 }, this.homeDistance() * 1.35))
    this.controls.update()
    this.home(2600)
    this.frame = requestAnimationFrame(this.tick)
  }

  /** Shows a route. A fresh one is drawn journey by journey; an edited one just updates. */
  showRoute({ points, lines }: Route, fresh: boolean, guided: boolean) {
    this.clear()
    this.hasTrip = true
    this.guided = guided
    const animate = fresh && !this.calm
    this.legMs = legPace(lines.length)
    const begin = performance.now() + ROUTE_DELAY_MS
    const reached = new Map<number, number>()

    lines.forEach((line, i) => {
      const startAt = begin + i * this.legMs
      if (!reached.has(line.from)) reached.set(line.from, startAt)
      if (!reached.has(line.to)) reached.set(line.to, startAt + this.legMs * 0.85)
      this.addArc(points[line.from], points[line.to], animate ? startAt : -Infinity, line)
    })
    points.forEach((point, i) => this.addMarker(point, animate ? (reached.get(i) ?? begin) : 0))

    const spots = points.map((p) => toVector(p))
    const center = spots.reduce((sum, p) => sum.add(p), new THREE.Vector3())
    if (center.length() < 0.2) center.copy(spots[spots.length - 1])
    center.normalize()
    const spread = Math.max(...spots.map((p) => p.angleTo(center)))
    this.framed = { center, distance: THREE.MathUtils.clamp(this.distanceFor(spread), 1.65, 8.5) }
    if (!this.dived) this.fly(center, this.framed.distance, fresh ? 2400 : 1200)
  }

  /** Comes down over a city. */
  dive(point: Point) {
    this.dived = true
    this.fly(toVector(point), this.isNarrow() ? 1.9 : 1.62, 1500)
  }

  /** Climbs back out to the whole route. */
  surface() {
    if (!this.dived) return
    this.dived = false
    if (this.framed) this.fly(this.framed.center, this.framed.distance, 1300)
  }

  highlight(index: number | null) {
    this.markers.forEach(({ element }, i) => element.classList.toggle('active', i === index))
  }

  reset() {
    this.surface()
    this.clear()
    this.hasTrip = false
    this.framed = null
    this.home(1800)
  }

  /** Blends the planet into another look. */
  setLook(look: LookName) {
    this.nextTints = tintsFor(look)
  }

  setBusy(busy: boolean) {
    this.busy = busy
    if (busy) this.flight = null
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.frame)
    this.observer.disconnect()
    this.controls.dispose()
    this.clear()
    for (const { element } of this.cities) element.remove()
    this.scene.traverse((object) => {
      const { geometry, material } = object as THREE.Mesh
      geometry?.dispose()
      if (material instanceof THREE.ShaderMaterial) for (const u of Object.values(material.uniforms)) if (u.value instanceof THREE.Texture) u.value.dispose()
      if (material instanceof THREE.PointsMaterial) material.map?.dispose()
      if (material instanceof THREE.Material) material.dispose()
    })
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  /** How far back the camera must be for points this far from the centre to fit beside the text. */
  private distanceFor(spread: number) {
    const [across, down] = this.isNarrow() ? [0.58, 0.23] : this.isFramed() ? [0.2, 0.62] : [0.52, 0.72]
    const room = Math.min(across * this.camera.aspect, down) * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
    return Math.cos(spread) + Math.sin(Math.min(spread, Math.PI / 2)) / room
  }

  private textEdge() {
    return this.isNarrow() ? 8 : this.isFramed() ? this.size.width * 0.355 : this.size.width * 0.42
  }

  /** Whether there is text on both sides. */
  private isFramed() {
    return this.hasTrip && this.guided && this.size.width >= WIDE
  }

  private isNarrow() {
    return this.size.width < 800
  }

  private homeDistance() {
    return this.isNarrow() ? Math.min(6.2, 3.1 / Math.min(1, this.size.width / this.size.height) ** 0.75) : 3.95
  }

  private home(duration: number) {
    this.fly(toVector(HOME).normalize(), this.homeDistance(), duration)
  }

  private fly(direction: THREE.Vector3, distance: number, duration: number) {
    const to = direction.clone().multiplyScalar(distance)
    this.idleAt = performance.now() + duration
    if (this.calm) this.camera.position.copy(to)
    else this.flight = { from: this.camera.position.clone(), to, startAt: performance.now(), duration }
  }

  private clear() {
    for (const { element } of this.markers) element.remove()
    for (const { line } of this.arcs) {
      line.geometry.dispose()
      line.material.dispose()
    }
    this.routes.clear()
    this.markers = []
    this.arcs = []
    this.spark.visible = false
  }

  private targetAt(x: number, y: number) {
    return this.targets.find(({ box: [left, top, right, bottom] }) => x >= left && x <= right && y >= top && y <= bottom)
  }

  private addMarker(place: RoutePoint, showAt: number) {
    const element = document.createElement('div')
    element.className = place.home ? 'marker origin' : 'marker'
    const label = document.createElement('span')
    label.textContent = place.name
    element.append(document.createElement('i'), label)
    this.overlay.append(element)
    this.markers.push({ position: toVector(place, 1.002), element, label, showAt, width: label.offsetWidth, side: 0 })
  }

  /** Flights arc through the air. Trains, cars and boats stay close to the ground as a dashed line. */
  private addArc(from: Point, to: Point, startAt: number, { air, home }: RouteLine) {
    const a = toVector(from)
    const b = toVector(to)
    const angle = a.angleTo(b)
    const lift = air ? 0.012 + angle * 0.28 : 0.002
    // Bends flights a little sideways, so there and back don't overlap.
    const side = new THREE.Vector3().crossVectors(a, b).normalize().multiplyScalar(air ? angle * 0.07 : 0)
    const points = Array.from({ length: ARC_POINTS + 1 }, (_, i) => {
      const t = i / ARC_POINTS
      const rise = Math.sin(Math.PI * t)
      return slerp(a, b, t).addScaledVector(side, rise).normalize().multiplyScalar(1.003 + rise * lift)
    })
    const geometry = new LineGeometry()
    geometry.setPositions(points.flatMap((p) => p.toArray()))
    geometry.instanceCount = 0
    const dash = Math.min(0.012, Math.max(angle / 12, 0.0008))
    const material = new LineMaterial({ linewidth: air ? 2.4 : 3, transparent: home, opacity: home ? 0.42 : 1, dashed: !air, dashSize: dash, gapSize: dash * 0.7 })
    material.color = this.tints.arc
    const line = new Line2(geometry, material)
    if (!air) line.computeLineDistances()
    line.frustumCulled = false
    this.routes.add(line)
    this.arcs.push({ line, points, startAt })
  }

  private stars() {
    const points: THREE.Vector3[] = []
    for (let i = 0; i < 900; i++) points.push(new THREE.Vector3().randomDirection().multiplyScalar(30))
    const material = new THREE.PointsMaterial({ size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0.38 })
    material.color = this.tints.star
    return new THREE.Points(new THREE.BufferGeometry().setFromPoints(points), material)
  }

  private async borders() {
    try {
      const topology = await (await fetch('/earth/borders.json')).json()
      if (this.disposed) return
      const lines = topoMesh(topology, topology.objects.countries, (a, b) => a !== b).coordinates
      const points: THREE.Vector3[] = []
      for (const line of lines) for (let i = 1; i < line.length; i++) {
        points.push(toVector({ lng: line[i - 1][0], lat: line[i - 1][1] }, 1.0012), toVector({ lng: line[i][0], lat: line[i][1] }, 1.0012))
      }
      const material = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.2, depthWrite: false })
      material.color = this.tints.border
      this.scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), material))
    } catch {
      // Borders are decoration; the globe works without them.
    }
  }

  /** Plots the world's biggest cities, and names the largest ones. */
  private async mapCities() {
    try {
      const rows: [string, string, number, number, number][] = await (await fetch('/earth/cities.json')).json()
      if (this.disposed) return
      const geometry = new THREE.BufferGeometry().setFromPoints(rows.map(([, , lat, lng]) => toVector({ lat, lng }, 1.0015)))
      geometry.setAttribute('size', new THREE.Float32BufferAttribute(rows.map((r) => THREE.MathUtils.clamp(Math.sqrt(r[4] / 1e6) * 1.7, 1.6, 6.5)), 1))
      this.scene.add(new THREE.Points(geometry, new THREE.ShaderMaterial({
        uniforms: { pixelRatio: { value: this.renderer.getPixelRatio() }, tint: { value: this.tints.point } },
        vertexShader: /* glsl */ `
          attribute float size; uniform float pixelRatio; varying float facing;
          void main() {
            facing = dot(normalize(position), normalize(cameraPosition - position));
            gl_PointSize = size * pixelRatio * clamp(4.6 / length(cameraPosition), 1.0, 2.4);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 tint; varying float facing;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            gl_FragColor = vec4(tint, (1.0 - smoothstep(0.35, 1.0, d)) * smoothstep(0.0, 0.35, facing) * 0.9);
            #include <colorspace_fragment>
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      })))
      this.cities = rows.slice(0, 260).map(([name, , lat, lng]) => {
        const element = document.createElement('div')
        element.className = 'city'
        element.textContent = name
        this.overlay.append(element)
        return { name, position: toVector({ lat, lng }, 1.002), element, width: 0 }
      })
      for (const city of this.cities) city.width = city.element.offsetWidth
    } catch {
      // The planner still works without the city layer.
    }
  }

  private resize() {
    const width = this.host.clientWidth || 1
    const height = this.host.clientHeight || 1
    this.size = { width, height }
    this.camera.aspect = width / height
    this.makeRoom()
    this.renderer.setSize(width, height)
  }

  /** Moves the planet away from the text: right on wide screens, up on phones. */
  private makeRoom() {
    const { width, height } = this.size
    if (this.isNarrow()) this.camera.setViewOffset(width, height, 0, height * this.lift, width, height)
    else this.camera.setViewOffset(width, height, -width * this.aside, 0, width, height)
  }

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick)

    if (this.flight) {
      const { from, to, startAt, duration } = this.flight
      const t = Math.min((now - startAt) / duration, 1)
      const k = ease(Math.max(t, 0))
      const distance = THREE.MathUtils.lerp(from.length(), to.length(), k)
      this.camera.position.copy(slerp(from.clone().normalize(), to.clone().normalize(), k)).setLength(distance)
      if (t >= 1) this.flight = null
    }
    // On phones a trip has a tall panel, so its route needs to sit higher.
    const lift = this.hasTrip ? TRIP_LIFT : HOME_LIFT
    if (Math.abs(lift - this.lift) > 0.0004) {
      this.lift = this.calm ? lift : THREE.MathUtils.lerp(this.lift, lift, 0.06)
      this.makeRoom()
    }
    const aside = this.isFramed() ? 0 : ASIDE
    if (Math.abs(aside - this.aside) > 0.0004) {
      this.aside = this.calm ? aside : THREE.MathUtils.lerp(this.aside, aside, 0.05)
      this.makeRoom()
    }
    this.controls.autoRotate = !this.calm && !this.flight && (this.busy || (!this.hasTrip && now > this.idleAt))
    this.controls.autoRotateSpeed = this.busy ? -5 : -0.35
    this.controls.minDistance = 1.35
    this.controls.update()

    if (this.nextTints) {
      let left = 0
      for (const key of Object.keys(this.tints) as (keyof Tints)[]) {
        const from = this.tints[key]
        const to = this.nextTints[key]
        from.lerp(to, this.calm ? 1 : 0.075)
        left = Math.max(left, Math.abs(from.r - to.r), Math.abs(from.g - to.g), Math.abs(from.b - to.b))
      }
      if (left < 0.001) this.nextTints = null
    }

    // The sun trails the camera, so the visible side always has a bright edge.
    this.camera.updateMatrixWorld()
    const sun = new THREE.Vector3(0.78, 0.5, 0.42).transformDirection(this.camera.matrixWorld)
    this.sun.lerp(sun, this.sun.x === 1 ? 1 : 0.06).normalize()

    this.updateReach()
    this.updateArcs(now)
    this.updateMarkers(now)
    this.renderer.render(this.scene, this.camera)
  }

  private updateReach() {
    if (this.isNarrow()) return
    const { width, height } = this.size
    const radius = height / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / Math.sqrt(Math.max(0.01, this.camera.position.lengthSq() - 1))
    const leftEdge = width * (0.5 + this.aside) - radius
    // Between two panels there is less room, so its rim is dimmed sooner.
    const [edge, fade] = this.isFramed() ? [0.4, 0.1] : [0.33, 0.24]
    const reach = THREE.MathUtils.smoothstep(width * edge - leftEdge, 0, width * fade)
    if (Math.abs(reach - this.reach) < 0.01) return
    this.reach = reach
    this.events.onReach(reach)
  }

  private updateArcs(now: number) {
    let head: THREE.Vector3 | null = null
    for (const { line, points, startAt } of this.arcs) {
      const t = THREE.MathUtils.clamp((now - startAt) / this.legMs, 0, 1)
      const drawn = Math.floor(ease(t) * ARC_POINTS)
      line.geometry.instanceCount = drawn
      line.visible = drawn > 0
      if (t > 0 && t < 1) head = points[drawn]
    }
    const last = this.arcs.at(-1)
    if (last && !head && !this.calm && now > last.startAt + this.legMs) {
      const travel = (now / 1900) % this.arcs.length
      const arc = this.arcs[Math.floor(travel)]
      head = arc.points[Math.round((travel % 1) * ARC_POINTS)]
    }
    this.spark.visible = !!head
    if (head) this.spark.position.copy(head)
  }

  private updateMarkers(now: number) {
    const horizon = 1 / this.camera.position.length()
    const direction = this.camera.position.clone().normalize()
    const place = (position: THREE.Vector3) => {
      const p = position.clone().project(this.camera)
      return { x: ((p.x + 1) / 2) * this.size.width, y: ((1 - p.y) / 2) * this.size.height }
    }
    const taken: [number, number, number, number][] = []
    this.targets = []
    const blocked = (l: number, t: number, w: number, h: number) => taken.some(([a, b, c, d]) => l < c && l + w > a && t < d && t + h > b)

    // Reserve every dot first so no label can cover one.
    const shown = this.markers.filter((marker, index) => {
      const visible = now >= marker.showAt && marker.position.dot(direction) > horizon + 0.01
      marker.element.classList.toggle('shown', visible)
      if (!visible) return false
      const { x, y } = place(marker.position)
      marker.element.style.transform = `translate(${x}px, ${y}px)`
      taken.push([x - 7, y - 7, x + 7, y + 7])
      this.targets.push({ box: [x - 16, y - 16, x + 16, y + 16], run: () => this.events.onStop(index) })
      return true
    })

    const [left, right] = this.isFramed() ? [this.textEdge(), this.size.width - this.textEdge()] : [4, this.size.width - 4]
    for (const marker of shown) {
      const { x, y } = place(marker.position)

      // Try right, left, above, below; keep the current side if it still fits.
      const w = marker.width
      const spots = [[12, -11], [-12 - w, -11], [-w / 2, -34], [-w / 2, 12]]
      const free = [marker.side, 0, 1, 2, 3].find((side) => {
        const [dx, dy] = spots[side]
        return x + dx > left && x + dx + w < right && !blocked(x + dx, y + dy, w, 22)
      })
      marker.label.style.opacity = free === undefined ? '0' : '1'
      if (free === undefined) continue
      marker.side = free
      const [dx, dy] = spots[free]
      marker.label.style.transform = `translate(${dx}px, ${dy}px)`
      const box: Target['box'] = [x + dx - 4, y + dy, x + dx + w + 4, y + dy + 22]
      taken.push(box)
      this.targets.push({ box, run: () => this.events.onStop(this.markers.indexOf(marker)) })
    }

    // Background city names fill the space that is left: more of them as you zoom in.
    const near = this.camera.position.length()
    const limit = near > 5 ? 0 : near > 3 ? 14 : 26
    let count = 0
    for (const city of this.cities) {
      let show = count < limit && city.position.dot(direction) > horizon + (near > 3 ? 0.22 : 0.06)
      if (show) {
        const { x, y } = place(city.position)
        const inView = x > this.textEdge() && x < (this.isFramed() ? right : this.size.width - 4) - city.width - 8 && y > 12 && y < this.size.height * (this.isNarrow() ? 0.6 : 0.97)
        show = inView && !blocked(x - 6, y - 14, city.width + 24, 28)
        if (show) {
          city.element.style.transform = `translate(${x + 8}px, ${y - 9}px)`
          const box: Target['box'] = [x - 6, y - 14, x + city.width + 18, y + 14]
          taken.push(box)
          if (!this.hasTrip) this.targets.push({ box, run: () => this.events.onCity(city.name) })
          count++
        }
      }
      city.element.classList.toggle('shown', show)
    }
  }
}
