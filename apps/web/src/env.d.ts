/// <reference types="astro/client" />

type Runtime = import('@astrojs/cloudflare').Runtime<import('@wpclone/cf').Env>;

declare namespace App {
  interface Locals extends Runtime {}
}
