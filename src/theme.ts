import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";

export const theme = EditorView.theme(
  {
    "&": {
      color: "#d7d9db",
      backgroundColor: "#1b1c1e",
      height: "100%",
    },
    ".cm-content": {
      caretColor: "#9fb6cc",
      padding: "8px 0",
    },
    ".cm-scroller": {
      fontFamily:
        'ui-monospace, "SF Mono", "Cascadia Code", Menlo, Consolas, monospace',
      lineHeight: "1.6",
    },
    "&.cm-focused .cm-cursor": { borderLeftColor: "#9fb6cc" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
      { backgroundColor: "#2f3944" },
    ".cm-gutters": {
      backgroundColor: "#1b1c1e",
      color: "#5a5f64",
      border: "none",
    },
    ".cm-activeLineGutter": {
      backgroundColor: "#222427",
      color: "#9aa0a5",
    },
    ".cm-activeLine": { backgroundColor: "#202224" },
    ".cm-selectionMatch": { backgroundColor: "#2a2f35" },
    ".cm-searchMatch": { backgroundColor: "#3a3426" },
    ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "#4a4230" },
    ".cm-matchingBracket, &.cm-focused .cm-matchingBracket": {
      backgroundColor: "#30353a",
      outline: "1px solid #4a5056",
    },
    ".cm-tooltip": {
      backgroundColor: "#232527",
      border: "1px solid #333639",
      color: "#d7d9db",
    },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
      backgroundColor: "#2f3944",
      color: "#ffffff",
    },
    ".cm-foldPlaceholder": {
      backgroundColor: "#2c2e31",
      border: "1px solid #333639",
      color: "#8b9095",
    },
  },
  { dark: true },
);

export const highlight = HighlightStyle.define([
  { tag: t.comment, color: "#6b7075", fontStyle: "italic" },
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword], color: "#9fb6cc" },
  { tag: [t.operator, t.operatorKeyword], color: "#a9adb1" },
  { tag: [t.string, t.special(t.string)], color: "#b3c6a8" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "#c7b29a" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "#c9d3dc" },
  { tag: [t.typeName, t.className, t.namespace], color: "#a8c2b7" },
  { tag: [t.propertyName, t.attributeName], color: "#c3c8cd" },
  { tag: [t.variableName, t.labelName], color: "#d7d9db" },
  { tag: [t.definition(t.variableName), t.definition(t.propertyName)], color: "#d7d9db" },
  { tag: [t.tagName], color: "#9fb6cc" },
  { tag: [t.angleBracket, t.punctuation, t.bracket], color: "#7d8287" },
  { tag: [t.meta, t.annotation], color: "#8b9095" },
  { tag: [t.heading], color: "#c9d3dc", fontWeight: "600" },
  { tag: [t.link, t.url], color: "#9fb6cc", textDecoration: "underline" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strong, fontWeight: "600" },
  { tag: t.strikethrough, textDecoration: "line-through" },
  { tag: t.invalid, color: "#d99a9a" },
]);

export const darkTheme = [theme, syntaxHighlighting(highlight)];
