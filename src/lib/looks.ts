import { stored } from './stored.ts'

/** Every colour in the app lives here: `ui` for the page, `globe` for the planet. */
export const LOOKS = {
  emerald: {
    label: 'Emerald',
    swatch: 'linear-gradient(135deg, #2fbf87, #0d5a3e)',
    ui: {
      '--text': '#f6f3e9', '--muted': '#a5baae', '--accent': '#f1dba6', '--accent-hover': '#f9e9c3', '--on-accent': '#10251b',
      '--glow': '#2aa875', '--line': '#d6e8cf', '--field': 'rgb(5 20 14 / 0.86)', '--city': '#eaf3e2',
    },
    globe: {
      low: '#0a4a31', mid: '#1f9163', high: '#f6e2ab', seaDark: '#020503', seaLit: '#08241a', glint: '#4fbf8c',
      coast: '#84dcae', city: '#ffd685', rim: '#2fae78', air: '#1c8d5f', arc: '#ffedbf', border: '#d6edcf',
      star: '#e8ecd9', spark: '#ffdd94', point: '#ffd076',
    },
  },
  rose: {
    label: 'Rose',
    swatch: 'linear-gradient(135deg, #f0668a, #6d1737)',
    ui: {
      '--text': '#fcf2ee', '--muted': '#c9abae', '--accent': '#ffc9c0', '--accent-hover': '#ffddd6', '--on-accent': '#3a0b1a',
      '--glow': '#ec5b82', '--line': '#ffd3d3', '--field': 'rgb(26 7 14 / 0.86)', '--city': '#ffe6df',
    },
    globe: {
      low: '#56122d', mid: '#b3365a', high: '#ffdcc0', seaDark: '#050203', seaLit: '#270b16', glint: '#ee6c8b',
      coast: '#f58ea3', city: '#ffd99a', rim: '#d84a71', air: '#b23358', arc: '#fff0dc', border: '#ffd0cf',
      star: '#ffe3e0', spark: '#ffd9c2', point: '#ffe0b0',
    },
  },
  pearl: {
    label: 'Pearl',
    swatch: 'linear-gradient(135deg, #fffaf0, #7d766a)',
    ui: {
      '--text': '#f8f5ee', '--muted': '#b0a99d', '--accent': '#f6efdf', '--accent-hover': '#ffffff', '--on-accent': '#1c1913',
      '--glow': '#d9b46a', '--line': '#efe6d3', '--field': 'rgb(19 17 13 / 0.86)', '--city': '#f3ede0',
    },
    globe: {
      low: '#4b463e', mid: '#a59d90', high: '#fffcf3', seaDark: '#040403', seaLit: '#1f1c17', glint: '#f3d6a4',
      coast: '#e8dcc6', city: '#ffd080', rim: '#e6dac4', air: '#b9ad98', arc: '#ffd993', border: '#fff3dc',
      star: '#f5eee0', spark: '#ffd27f', point: '#ffd184',
    },
  },
} as const

export type LookName = keyof typeof LOOKS
export type GlobeColors = Record<keyof (typeof LOOKS)['emerald']['globe'], string>
export const LOOK_NAMES = Object.keys(LOOKS) as LookName[]
export const DEFAULT_LOOK: LookName = 'emerald'

const store = stored('tripintel:look')

export function readLook(): LookName {
  const saved = store.read()
  return saved && Object.hasOwn(LOOKS, saved) ? (saved as LookName) : DEFAULT_LOOK
}

export const saveLook = (look: LookName) => store.write(look)
export const watchLook = store.watch
