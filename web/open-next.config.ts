// OpenNext settings for Cloudflare. The site has no ISR or revalidate, so the pages that Next builds ahead
// (/, /walk, /cliff, /street) are read from the Worker's static files: no R2, KV or D1 needed.
import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import staticAssetsIncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache';

export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true
});
