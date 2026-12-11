/**
 * Turns the dev Supabase config into the one for the throwaway test database: its own project id
 * (so its containers and data are separate), every port moved up by 100 (so it can run while
 * the dev stack is up), and the services the database tests don't need switched off.
 */
export const PORT_SHIFT = 100;

const NOT_NEEDED = ["realtime", "studio", "local_smtp", "storage", "edge_runtime", "analytics"];

export function testConfig(jsonc: string): string {
  let out = jsonc.replace(/("project_id":\s*")([^"]+)(")/, "$1$2-test$3");
  if (out === jsonc) throw new Error("No project_id in supabase/config.jsonc");

  out = out.replace(
    /^(\s*"[a-z_]*port":\s*)(\d+)/gm,
    (_, key: string, port: string) => `${key}${Number(port) + PORT_SHIFT}`,
  );

  for (const section of NOT_NEEDED) {
    out = out.replace(
      new RegExp(`("${section}":\\s*\\{\\s*"enabled":\\s*)true`),
      (_, head: string) => `${head}false`,
    );
  }
  return out;
}
