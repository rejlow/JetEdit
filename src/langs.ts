import type { LanguageSupport } from "@codemirror/language";

export type Lang = {
  id: string;
  label: string;
  ext: string;
  /** Extra extensions to match when opening a file. */
  aliases?: string[];
  support: () => Promise<LanguageSupport | null>;
};

export const LANGS: Lang[] = [
  { id: "plain", label: "Обычный текст", ext: "txt", support: async () => null },
  {
    id: "ts",
    label: "TypeScript",
    ext: "ts",
    support: async () =>
      (await import("@codemirror/lang-javascript")).javascript({ typescript: true }),
  },
  {
    id: "js",
    label: "JavaScript",
    ext: "js",
    aliases: ["mjs", "cjs"],
    support: async () => (await import("@codemirror/lang-javascript")).javascript(),
  },
  {
    id: "tsx",
    label: "TSX / JSX",
    ext: "tsx",
    aliases: ["jsx"],
    support: async () =>
      (await import("@codemirror/lang-javascript")).javascript({
        typescript: true,
        jsx: true,
      }),
  },
  {
    id: "python",
    label: "Python",
    ext: "py",
    aliases: ["pyw"],
    support: async () => (await import("@codemirror/lang-python")).python(),
  },
  {
    id: "html",
    label: "HTML",
    ext: "html",
    aliases: ["htm"],
    support: async () =>
      (await import("@codemirror/lang-html")).html({
        matchClosingTags: true,
        selfClosingTags: true,
        autoCloseTags: true,
      }),
  },
  {
    id: "css",
    label: "CSS",
    ext: "css",
    aliases: ["less"],
    support: async () => (await import("@codemirror/lang-css")).css(),
  },
  {
    id: "sass",
    label: "Sass / SCSS",
    ext: "scss",
    aliases: ["sass"],
    support: async () => (await import("@codemirror/lang-sass")).sass(),
  },
  {
    id: "vue",
    label: "Vue",
    ext: "vue",
    support: async () => (await import("@codemirror/lang-vue")).vue(),
  },
  {
    id: "go",
    label: "Go",
    ext: "go",
    support: async () => (await import("@codemirror/lang-go")).go(),
  },
  {
    id: "json",
    label: "JSON",
    ext: "json",
    support: async () => (await import("@codemirror/lang-json")).json(),
  },
  {
    id: "markdown",
    label: "Markdown",
    ext: "md",
    aliases: ["markdown"],
    support: async () => (await import("@codemirror/lang-markdown")).markdown(),
  },
  {
    id: "cpp",
    label: "C / C++",
    ext: "cpp",
    aliases: ["c", "cc", "h", "hpp"],
    support: async () => (await import("@codemirror/lang-cpp")).cpp(),
  },
  {
    id: "java",
    label: "Java",
    ext: "java",
    support: async () => (await import("@codemirror/lang-java")).java(),
  },
  {
    id: "rust",
    label: "Rust",
    ext: "rs",
    support: async () => (await import("@codemirror/lang-rust")).rust(),
  },
  {
    id: "sql",
    label: "SQL",
    ext: "sql",
    support: async () => (await import("@codemirror/lang-sql")).sql(),
  },
  {
    id: "php",
    label: "PHP",
    ext: "php",
    support: async () => (await import("@codemirror/lang-php")).php(),
  },
  {
    id: "xml",
    label: "XML",
    ext: "xml",
    support: async () => (await import("@codemirror/lang-xml")).xml(),
  },
  {
    id: "yaml",
    label: "YAML",
    ext: "yaml",
    aliases: ["yml"],
    support: async () => (await import("@codemirror/lang-yaml")).yaml(),
  },
];

export const PLAIN = LANGS[0];

export function langById(id: string): Lang {
  return LANGS.find((l) => l.id === id) ?? PLAIN;
}

function extensionOf(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function langForPath(path: string): Lang {
  const ext = extensionOf(path);
  return (
    LANGS.find((l) => l.ext === ext || l.aliases?.includes(ext)) ?? PLAIN
  );
}
