/**
 * Document formatting with Prettier, adapted from CodeMotion's
 * codemirror/src/plugins/formatter.ts. Prettier loads on first use.
 */

const MODE_TO_PARSER: Record<string, string> = {
  js: "babel",
  ts: "typescript",
  tsx: "typescript",
  json: "json",
  css: "css",
  scss: "scss",
  less: "less",
  html: "html",
  vue: "vue",
  markdown: "markdown",
  yaml: "yaml",
};

export function parserForMode(langId: string): string | null {
  return MODE_TO_PARSER[langId] ?? null;
}

export type FormatResult = { formatted: string; cursor: number | null };

export async function formatText(
  text: string,
  langId: string,
  tabWidth: number,
  cursorOffset: number,
): Promise<FormatResult | null> {
  const parser = parserForMode(langId);
  if (!parser) return null;

  const prettier = await import("prettier/standalone");
  const [babel, estree, typescript, postcss, html, markdown, yaml] =
    await Promise.all([
      import("prettier/plugins/babel"),
      import("prettier/plugins/estree"),
      import("prettier/plugins/typescript"),
      import("prettier/plugins/postcss"),
      import("prettier/plugins/html"),
      import("prettier/plugins/markdown"),
      import("prettier/plugins/yaml"),
    ]);

  const result = await prettier.formatWithCursor(text, {
    parser,
    tabWidth,
    useTabs: false,
    cursorOffset,
    plugins: [babel, estree, typescript, postcss, html, markdown, yaml],
  });

  return { formatted: result.formatted, cursor: result.cursorOffset ?? null };
}
