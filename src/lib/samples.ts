/** Ready-made trips. They skip the AI, so they work even when it is busy. */
export const SAMPLES = [
  { id: 'japan', title: 'Japan in spring' },
  { id: 'rajasthan', title: 'Royal Rajasthan' },
  { id: 'europe', title: 'Istanbul to Lisbon' },
] as const
export type SampleId = (typeof SAMPLES)[number]['id']
