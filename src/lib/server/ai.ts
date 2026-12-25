import 'server-only'

/** Asks the AI gateway for JSON. The answer still has to be checked by the caller. */
export async function askAi(system: string, user: string, temperature = 0.3): Promise<unknown> {
  const response = await fetch(`${process.env.AI_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.AI_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.AI_MODEL ?? 'auto', temperature, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
    signal: AbortSignal.timeout(45_000),
  })
  if (!response.ok) throw new Error(`gateway ${response.status}`)
  const content: string = (await response.json()).choices[0].message.content
  return JSON.parse(content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1))
}
