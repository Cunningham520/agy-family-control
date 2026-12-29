import {
  cmdDeploy,
  cmdDoctor,
  cmdEnroll,
  cmdHost,
  cmdInstall,
  cmdJoin,
  cmdOpen,
  cmdStatus,
  createDefaultContext,
} from './commands.mjs';
import { CLI_VERSION } from './state.mjs';

export const HELP_TEXT = `agy-family-control v${CLI_VERSION} — Cross-OS Zero-Knowledge Family Quota CLI

Usage:
  agy-family-control <command> [options]

Commands:
  status                      Show live quota mode, buckets, hard-lock & sidecar status
  doctor                      Run zero-PII local diagnostics & manifest integrity check
  enroll [agy-join://v1/...]  1-step headless/interactive enrollment (hidden prompt or --stdin / --stdin-json)
  join <agy-join://v1/...>    Validate & stage a Family Hub join URI (pass --enroll for 1-step enrollment)
  deploy [--target cf|docker|node] [--exec]
                              Guide or run Cloudflare Workers / Docker SQLite / Node 22 hub deployment
  open [host-id|label]        Open the active Family Hub Web Console in your browser
  host overview <labels...>   Read authorized summaries from separate HTTPS dashboards
  host [ls|add|use|rm]        Manage multiple saved Family Hub endpoints
  install [--exec] [--force] [--from-release] [--uninstall]
                              Preview or run the OS-native plugin installer (Windows / macOS / Linux)

Global Options:
  -v, --version               Print CLI version (${CLI_VERSION})
  -h, --help                  Show this help message
  --json                      Output machine-readable JSON (supported on all commands)
  --data-dir <dir>            Override unified state directory
`;

export async function runCli(argv = process.argv.slice(2), ctxOverrides = {}) {
  const ctx = createDefaultContext(ctxOverrides);
  const args = Array.isArray(argv) ? argv : [];
  const first = args[0] || '';

  if (!first || first === '-h' || first === '--help' || first === 'help') {
    ctx.writeOut(HELP_TEXT);
    return 0;
  }

  if (first === '-v' || first === '--version' || first === 'version') {
    ctx.writeOut(`agy-family-control v${CLI_VERSION}\n`);
    return 0;
  }

  const rest = args.slice(1);
  switch (first.toLowerCase()) {
    case 'status':
      return cmdStatus(ctx, rest);
    case 'doctor':
      return cmdDoctor(ctx, rest);
    case 'enroll':
      return cmdEnroll(ctx, rest);
    case 'join':
      return cmdJoin(ctx, rest);
    case 'deploy':
      return cmdDeploy(ctx, rest);
    case 'open':
      return cmdOpen(ctx, rest);
    case 'host':
      return cmdHost(ctx, rest);
    case 'install':
      return cmdInstall(ctx, rest);
    default:
      ctx.writeErr(`Unknown command '${first}'. Run 'agy-family-control --help' for usage.\n`);
      return 1;
  }
}
