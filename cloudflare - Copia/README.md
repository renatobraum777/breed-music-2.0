# Cloudflare Worker source mirror

This directory is retained for the legacy Cloudflare project configuration that may still point at this path.

The active Worker implementation is maintained in `../cloudflare/`. Keep the Worker entry point, shared lyrics core, Wrangler config, and package scripts in sync. Both configurations intentionally use the same Worker name and deployment settings so the legacy project cannot deploy an older API implementation.

Build validation:

```sh
npm run build
```

Deployment command:

```sh
npm run deploy
```

Do not add a second set of secrets here. Cloudflare keeps the Worker environment bindings and secrets in the service configuration.
