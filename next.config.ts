import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // The city and sight data is read from disk, so it has to travel with the API routes.
  outputFileTracingIncludes: { '/api/*': ['./src/data/*.json'] },
}

export default nextConfig
