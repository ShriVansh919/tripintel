import { LngLatBounds, Map as MapView, type LngLat, Marker, setWorkerUrl, type GeoJSONSource, type MapOptions } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { LOOKS, type LookName } from './looks'
import type { Point, Sight } from './types'

setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href)

/** A sight on the map. Sights of the open day have a number; the rest are small dots. */
export type Pin = Pick<Sight, 'id' | 'name' | 'lat' | 'lng'> & { number: number | null }
type Style = Exclude<MapOptions['style'], string | undefined>
type Layer = Style['layers'][number]
type Path = Parameters<GeoJSONSource['setData']>[0]

const NARROW = 800
const SPEED_MS = 1100

function mix(from: string, to: string, amount: number) {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  return `#${[0, 1, 2].map((i) => Math.round(channel(from, i) + (channel(to, i) - channel(from, i)) * amount).toString(16).padStart(2, '0')).join('')}`
}
/** A colour turned down towards black. */
const dim = (color: string, amount: number) => mix('#0b0d0b', color, amount)

/** A quiet street map in the colours of the globe. */
function styleFor(look: LookName, path: Path): Style {
  const { low, mid, seaDark, arc, border } = LOOKS[look].globe
  const land = mix('#0a0b0a', low, 0.16)
  const road = (amount: number) => mix(dim(low, 0.3), mid, amount)
  const width = (small: number, large: number) => ['interpolate', ['exponential', 1.5], ['zoom'], 9, small, 17, large] as unknown as number
  const classes = (...names: string[]) => ['match', ['get', 'class'], names, true, false] as unknown as Extract<Layer, { filter?: unknown }>['filter']
  const label = { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']] as unknown as string, 'text-font': ['Noto Sans Regular'] }
  const ink = (amount: number) => ({ 'text-color': dim(border, amount), 'text-halo-color': land, 'text-halo-width': 1.4 })
  const tiles = { source: 'streets' } as const
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { streets: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' }, path: { type: 'geojson', data: path as never } },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': land } },
      { id: 'woods', type: 'fill', ...tiles, 'source-layer': 'landcover', filter: classes('wood', 'grass'), paint: { 'fill-color': low, 'fill-opacity': 0.22 } },
      { id: 'parks', type: 'fill', ...tiles, 'source-layer': 'park', paint: { 'fill-color': low, 'fill-opacity': 0.3 } },
      { id: 'water', type: 'fill', ...tiles, 'source-layer': 'water', paint: { 'fill-color': mix(seaDark, low, 0.52) } },
      { id: 'rivers', type: 'line', ...tiles, 'source-layer': 'waterway', paint: { 'line-color': mix(seaDark, low, 0.52), 'line-width': width(0.6, 6) } },
      { id: 'buildings', type: 'fill', ...tiles, 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': mix('#0d0f0d', low, 0.36), 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, 0.9] } },
      { id: 'paths', type: 'line', ...tiles, 'source-layer': 'transportation', minzoom: 14, filter: classes('path', 'track'), paint: { 'line-color': road(0.1), 'line-width': width(0.4, 2.5) } },
      { id: 'streets', type: 'line', ...tiles, 'source-layer': 'transportation', minzoom: 12, filter: classes('minor', 'service'), layout: { 'line-cap': 'round' }, paint: { 'line-color': road(0.12), 'line-width': width(0.4, 9) } },
      { id: 'rails', type: 'line', ...tiles, 'source-layer': 'transportation', minzoom: 11, filter: classes('rail', 'transit'), paint: { 'line-color': road(0.2), 'line-width': 1, 'line-dasharray': [3, 2] } },
      { id: 'roads', type: 'line', ...tiles, 'source-layer': 'transportation', filter: classes('tertiary', 'secondary', 'primary'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': road(0.26), 'line-width': width(0.6, 13) } },
      { id: 'highways', type: 'line', ...tiles, 'source-layer': 'transportation', filter: classes('trunk', 'motorway'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': road(0.42), 'line-width': width(0.9, 15) } },
      { id: 'borders', type: 'line', ...tiles, 'source-layer': 'boundary', filter: ['<=', ['get', 'admin_level'], 4], paint: { 'line-color': dim(border, 0.35), 'line-width': 0.8, 'line-dasharray': [4, 3] } },
      { id: 'path', type: 'line', source: 'path', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': arc, 'line-width': 2, 'line-opacity': 0.75, 'line-dasharray': [0.2, 2.2] } },
      { id: 'road names', type: 'symbol', ...tiles, 'source-layer': 'transportation_name', minzoom: 14.5, filter: classes('primary', 'secondary', 'tertiary', 'trunk'), layout: { ...label, 'symbol-placement': 'line', 'text-size': 10.5 }, paint: ink(0.42) },
      { id: 'areas', type: 'symbol', ...tiles, 'source-layer': 'place', minzoom: 12, filter: classes('suburb', 'neighbourhood', 'quarter'), layout: { ...label, 'text-size': 11, 'text-max-width': 7 }, paint: ink(0.46) },
      { id: 'towns', type: 'symbol', ...tiles, 'source-layer': 'place', maxzoom: 12.5, filter: classes('city', 'town', 'village'), layout: { ...label, 'text-size': ['match', ['get', 'class'], 'city', 14, 'town', 12, 11], 'text-max-width': 8 }, paint: ink(0.62) },
    ],
  }
}

export class CityMap {
  private view: MapView
  private pins = new Map<string, { marker: Marker; element: HTMLButtonElement }>()
  private path: Path = { type: 'FeatureCollection', features: [] }
  private frame: { bounds: LngLatBounds; zoom: number } | null = null
  private observer: ResizeObserver
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(private host: HTMLElement, look: LookName, private onPick: (id: string) => void) {
    this.view = new MapView({
      container: host, style: styleFor(look, this.path), center: [0, 20], zoom: 11, maxZoom: 18, attributionControl: { compact: false },
      dragRotate: false, pitchWithRotate: false, touchPitch: false, fadeDuration: 250, trackResize: false,
    })
    this.view.touchZoomRotate.disableRotation()
    this.view.once('load', () => this.drawPath())
    this.observer = new ResizeObserver(() => {
      this.view.resize()
      this.fit(0)
    })
    this.observer.observe(host)
  }

  /** Shows a city with its sights, framing the ones that belong to the open day. */
  show(center: Point, pins: Pin[], animate: boolean) {
    const wanted = new Set(pins.map((pin) => pin.id))
    for (const [id, { marker }] of this.pins) {
      if (wanted.has(id)) continue
      marker.remove()
      this.pins.delete(id)
    }
    for (const pin of pins) this.place(pin)

    const today = pins.filter((pin) => pin.number !== null).sort((a, b) => a.number! - b.number!)
    const points = today.map(({ lng, lat }): [number, number] => [lng, lat])
    this.path = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points.length > 1 ? points : [] } }
    this.drawPath()

    const bounds = new LngLatBounds()
    for (const point of points) bounds.extend(point)
    if (!points.length) bounds.extend([center.lng, center.lat])
    this.frame = { bounds, zoom: points.length ? 15 : 12 }
    this.fit(animate ? SPEED_MS : 0)
  }

  /** Settles once the streets are drawn. On slow connections the map stops waiting and fills in as you watch. */
  settled() {
    return new Promise<void>((resolve) => {
      this.view.once('idle', () => resolve())
      this.view.triggerRepaint()
      setTimeout(resolve, 3500)
    })
  }

  select(id: string | null) {
    for (const [key, { element }] of this.pins) {
      element.classList.toggle('active', key === id)
      element.style.zIndex = key === id ? '2' : ''
    }
    const chosen = id && this.pins.get(id)?.marker.getLngLat()
    // While the map is already on its way to a new day, that day's sights come into view by themselves.
    if (chosen && !this.view.isMoving() && !this.inClear(chosen)) this.goTo(new LngLatBounds(chosen, chosen), this.view.getZoom(), 700)
  }

  setLook(look: LookName) {
    this.view.setStyle(styleFor(look, this.path))
  }

  dispose() {
    this.observer.disconnect()
    this.view.remove()
  }

  private place(pin: Pin) {
    let entry = this.pins.get(pin.id)
    if (!entry) {
      const element = document.createElement('button')
      element.type = 'button'
      element.tabIndex = -1
      element.append(document.createElement('i'), document.createElement('span'))
      element.addEventListener('click', () => this.onPick(pin.id))
      entry = { element, marker: new Marker({ element }).setLngLat([pin.lng, pin.lat]).addTo(this.view) }
      this.pins.set(pin.id, entry)
    }
    const { element } = entry
    element.classList.add('pin')
    element.classList.toggle('today', pin.number !== null)
    element.setAttribute('aria-label', pin.name)
    element.children[0].textContent = pin.number === null ? '' : String(pin.number)
    element.children[1].textContent = pin.name
  }

  private drawPath() {
    void (this.view.getSource('path') as GeoJSONSource | undefined)?.setData(this.path)
  }

  /** Keeps the sights clear of the text: to its right on wide screens, above it on phones. */
  private padding() {
    const { clientWidth: width, clientHeight: height } = this.host
    return width < NARROW
      ? { top: 84, right: 56, bottom: height * 0.62 + 24, left: 40 }
      : { top: 110, right: 150, bottom: 90, left: Math.max(470, width * 0.42) }
  }

  private inClear(point: LngLat) {
    const { x, y } = this.view.project(point)
    const { left, bottom } = this.padding()
    const edge = 24
    return x > left - edge && x < this.host.clientWidth - edge && y > edge && y < this.host.clientHeight - bottom + edge
  }

  private fit(duration: number) {
    if (this.frame) this.goTo(this.frame.bounds, this.frame.zoom, duration)
  }

  /** The only way the map moves by itself. Padding given to other camera calls would stay on the map and add up. */
  private goTo(bounds: LngLatBounds, maxZoom: number, duration: number) {
    this.view.fitBounds(bounds, { padding: this.padding(), maxZoom, duration: this.calm ? 0 : duration, essential: true })
  }
}
