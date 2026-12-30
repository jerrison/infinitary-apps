import { execFile, execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scratchDir } from "../../tests/helpers/scratchDirs";
import { SSH_SERVER_AVAILABLE, startSshServer } from "../../tests/helpers/sshServer";
import { hostEnv, personEnv } from "./hostEnv";
import { windowsBash } from "./pi/windowsBash";

/**
 * Outside issue #3221: git or ssh the app starts opens no password window
 * and fails at once, on each system's own git, ssh and shell, while a
 * terminal the person uses keeps the helper they chose (docs/forge.md,
 * "Crew git through the app"). `gitPasswordWindow.bounded.test.ts` covers
 * the addresses. The same file runs on Windows
 * (.github/windows-tests/git-password-window.yml), whose login shell names a
 * helper of its own.
 */

const BASH = process.platform === "win32" ? windowsBash() : "bash";

let work: string;
let askpass: string;
let asked: string;
let host: Server | undefined;

beforeEach(() => {
  work = scratchDir("infinitary-no-window-");
  askpass = join(work, "askpass").replaceAll("\\", "/");
  asked = join(work, "asked").replaceAll("\\", "/");
  writeFileSync(askpass, `#!/bin/sh\necho "$1" >> '${asked}'\necho yes\n`, { mode: 0o755 });
  // What a desktop session hands every program it starts.
  vi.stubEnv("DISPLAY", ":0");
  vi.stubEnv("SSH_ASKPASS", askpass);
  vi.stubEnv("GIT_ASKPASS", askpass);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve) => (host ? host.close(() => resolve()) : resolve()));
  host = undefined;
});

/** One program in a session of its own, so no terminal answers for the window. */
function run(program: string, args: readonly string[], env: NodeJS.ProcessEnv) {
  return new Promise<{ failed: boolean; stderr: string; window: boolean }>((resolve) => {
    const child = execFile(
      program,
      [...args],
      { cwd: work, env, timeout: 30_000, detached: true } as Parameters<typeof execFile>[2],
      (error, _stdout, stderr) =>
        resolve({
          failed: error !== null,
          stderr: String(stderr),
          window: existsSync(asked),
        }),
    );
    child.stdin?.end();
  });
}

const own = () => ({
  HOME: work,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: join(work, "gitconfig"),
});

/** A code host the app has no sign-in for, which asks for a password. */
async function askingHost(): Promise<string> {
  const server = createServer((_request, response) => {
    response.writeHead(401, { "WWW-Authenticate": 'Basic realm="Git"' }).end();
  });
  host = server;
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  return `http://octo@127.0.0.1:${(server.address() as AddressInfo).port}/acme/app.git`;
}

describe("a program the app starts", () => {
  it.each([
    ["on its own", []],
    ["from a login shell", ["-l"]],
  ])("runs git %s with no password window", async (_how, login) => {
    if (!BASH) throw new Error("This computer has no bash to use.");
    const address = await askingHost();
    const git = await run(
      BASH,
      [...login, "-c", `git ls-remote '${address}'`],
      hostEnv({ ...own(), GIT_TERMINAL_PROMPT: "0" }),
    );
    expect(git).toMatchObject({ failed: true, window: false });
    expect(git.stderr).toMatch(
      /could not read Password for 'http:\/\/octo@127\.0\.0\.1:\d+': terminal prompts disabled/,
    );
  });

  it("reads a locked SSH key with no password window", async () => {
    if (!BASH) throw new Error("This computer has no bash to use.");
    const key = join(work, "locked").replaceAll("\\", "/");
    const make = `ssh-keygen -q -t ed25519 -N 'a made-up passphrase' -f '${key}'`;
    execFileSync(BASH, ["-c", make], { env: hostEnv(own()), stdio: "ignore" });
    const read = await run(BASH, ["-l", "-c", `ssh-keygen -y -f '${key}'`], hostEnv(own()));
    expect(read).toMatchObject({ failed: true, window: false });
    expect(read.stderr).toContain("incorrect passphrase supplied");
  });

  it.runIf(SSH_SERVER_AVAILABLE)(
    "signs in over SSH with no password window, for a locked key or an unknown server",
    async () => {
      const server = await startSshServer();
      try {
        const ssh = (key: "good" | "locked") => {
          const { program, args } = server.ssh({ key });
          return run(program, [...args, "--", server.address, "true"], hostEnv(own()));
        };
        const locked = await ssh("locked");
        expect(locked).toMatchObject({ failed: true, window: false });
        expect(locked.stderr).toContain("Permission denied (publickey)");
        server.knownHosts("unknown");
        const unknown = await ssh("good");
        expect(unknown).toMatchObject({ failed: true, window: false });
        expect(unknown.stderr).toContain("Host key verification failed");
      } finally {
        await server.stop();
      }
    },
  );
});

describe("a terminal the person uses", () => {
  it("keeps the password helpers they chose, and Git Credential Manager's window", async () => {
    expect(hostEnv()).toMatchObject({ GCM_INTERACTIVE: "0" });
    expect(personEnv()).toMatchObject({ GIT_ASKPASS: askpass, SSH_ASKPASS: askpass });
    expect(personEnv()).not.toHaveProperty("SSH_ASKPASS_REQUIRE");
    expect(personEnv()).not.toHaveProperty("GCM_INTERACTIVE");
    const git = await run("git", ["ls-remote", await askingHost()], personEnv(own()));
    expect(git.window).toBe(true);
  });

  it("names none of an older app's own helper", () => {
    vi.stubEnv("GIT_ASKPASS", "/Applications/Older.app/Contents/Resources/git-askpass");
    expect(personEnv()).not.toHaveProperty("GIT_ASKPASS");
  });
});
