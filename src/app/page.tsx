import { Planner } from '@/components/planner'

export default function Page() {
  return <Planner live={!!process.env.TAVILY_API_KEY} />
}
