# Cloudflare Worker source mirror

This directory is retained for the legacy Cloudflare project configuration that may still point at this path.

The active Worker implementation is maintained in `../cloudflare/`. The Cloudflare Workers Builds project should use the `/cloudflare` root directory, not this mirror. This directory remains synchronized only as a compatibility copy for an older project configuration. Keep the Worker entry point, shared lyrics core, Wrangler config, and package scripts aligned.

Build validation:

```sh
npm run build
```

Deployment command:

```sh
npm run deploy
```

Do not add a second set of secrets here. Cloudflare keeps the Worker environment bindings and secrets in the service configuration.
