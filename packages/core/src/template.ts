/** Merge-field rendering: {first_name}, {jina}, {custom_field}. Unknown fields render as empty. */
const FIELD_RE = /\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g;

export const FIELD_ALIASES: Record<string, string> = { jina: 'first_name', name: 'first_name', jina_la_mwisho: 'last_name' };

export function listMergeFields(body: string): string[] {
  return [...new Set([...body.matchAll(FIELD_RE)].map((m) => m[1]!))];
}

export function renderTemplate(body: string, data: Record<string, string | null | undefined>): string {
  return body.replace(FIELD_RE, (_m, key: string) => {
    const k = key.toLowerCase();
    const v = data[k] ?? data[FIELD_ALIASES[k] ?? ''] ?? '';
    return String(v);
  });
}
