import { defineCloudflareConfig } from '@opennextjs/cloudflare'
import kv from '@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache'

export default defineCloudflareConfig({ incrementalCache: kv, enableCacheInterception: true })
