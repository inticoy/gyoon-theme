import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import yaml from "js-yaml";
import { ThemeVariant } from "../types.js";
import { flattenOver } from "../color.js";
import { loadVscodeMapping, buildTokenColors } from "./vscode.js";

type TokenRef = string | { color: string; over?: string };

interface OrcaMapping {
  manifest: {
    id: string;
    publisher: string;
    name: string;
    description: string;
    license: string;
    engines: Record<string, string>;
  };
  tokens: Record<string, TokenRef>;
  terminal: Record<string, string>;
}

function loadOrcaMapping(mappingsDir: string): OrcaMapping {
  return yaml.load(readFileSync(join(mappingsDir, "orca.yaml"), "utf-8")) as OrcaMapping;
}

function lookup(ref: string, variant: ThemeVariant, field: string): string {
  const value = ref.startsWith("#") ? ref : variant.tokens[ref];
  if (!value || !value.startsWith("#")) {
    throw new Error(`Orca ${variant.slug} ${field}: token "${ref}" did not resolve to a color`);
  }
  return value.toLowerCase();
}

/** Resolve Orca UI tokens; colors with alpha are flattened over another Orca token. */
function resolveUiTokens(mapping: OrcaMapping, variant: ThemeVariant): Record<string, string> {
  const resolved: Record<string, string> = {};
  const resolving = new Set<string>();

  const resolveKey = (key: string): string => {
    if (resolved[key]) return resolved[key];
    const ref = mapping.tokens[key];
    if (ref === undefined) throw new Error(`Orca mapping has no "${key}"`);
    if (resolving.has(key)) throw new Error(`Orca mapping loops at "${key}"`);
    resolving.add(key);
    const { color, over } = typeof ref === "string" ? { color: ref, over: undefined } : ref;
    let value = lookup(color, variant, key);
    if (value.length === 9) {
      value = flattenOver(value, resolveKey(over ?? "--background"));
    }
    resolving.delete(key);
    resolved[key] = value;
    return value;
  };

  // Keep the mapping's key order in the output
  const out: Record<string, string> = {};
  for (const key of Object.keys(mapping.tokens)) out[key] = resolveKey(key);
  return out;
}

function resolveTerminal(mapping: OrcaMapping, variant: ThemeVariant): Record<string, string> {
  const background = lookup(mapping.terminal.background, variant, "terminal.background");
  if (background.length === 9) {
    throw new Error(`Orca ${variant.slug} terminal background must be opaque`);
  }
  const out: Record<string, string> = {};
  for (const [key, ref] of Object.entries(mapping.terminal)) {
    const value = lookup(ref, variant, `terminal.${key}`);
    out[key] = value.length === 9 ? flattenOver(value, background) : value;
  }
  return out;
}

export function generateOrcaPlugin(
  variants: ThemeVariant[],
  mappingsDir: string,
  distDir: string,
  version: string
): void {
  const mapping = loadOrcaMapping(mappingsDir);
  const vscodeMapping = loadVscodeMapping(mappingsDir);
  const orcaDir = join(distDir, "orca");
  mkdirSync(join(orcaDir, "themes"), { recursive: true });
  mkdirSync(join(orcaDir, "terminal"), { recursive: true });

  for (const v of variants) {
    const base = v.isDark ? "dark" : "light";
    const theme = {
      schemaVersion: 1,
      base,
      tokens: resolveUiTokens(mapping, v),
      tokenColors: buildTokenColors(vscodeMapping, v.tokens, { opaqueSuffix: false }),
    };
    writeFileSync(join(orcaDir, "themes", `${v.slug}.json`), JSON.stringify(theme, null, 2) + "\n");

    const terminal = { schemaVersion: 1, mode: base, terminal: resolveTerminal(mapping, v) };
    writeFileSync(join(orcaDir, "terminal", `${v.slug}.json`), JSON.stringify(terminal, null, 2) + "\n");
  }

  const entries = (dir: string) =>
    variants.map((v) => ({ id: v.slug, title: v.displayName, path: `${dir}/${v.slug}.json` }));
  const m = mapping.manifest;
  const manifest = {
    manifestVersion: 2,
    id: m.id,
    publisher: m.publisher,
    name: m.name,
    version,
    execution: "data",
    description: m.description,
    license: m.license,
    engines: m.engines,
    contributes: {
      themes: entries("themes"),
      terminalThemes: entries("terminal"),
    },
    capabilities: [],
  };
  writeFileSync(join(orcaDir, "orca-plugin.json"), JSON.stringify(manifest, null, 2) + "\n");
}
