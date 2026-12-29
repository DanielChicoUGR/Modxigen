export interface Result { code: number; stdout: string; stderr: string }

/** Runs a program and keeps what it prints. Asynchronous so that Ctrl+C works in the meantime. */
export async function run(command: string[], options: { cwd?: string; env?: Record<string, string> } = {}): Promise<Result> {
  const child = Bun.spawn(command, {
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { code, stdout, stderr };
}
