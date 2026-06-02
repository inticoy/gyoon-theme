import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import yaml from "js-yaml";
import { ThemeVariant } from "../types.js";

const CODEX_THEME_PREFIX = "codex-theme-v1:";

type MappingValue = string | number | boolean | null | MappingObject;

interface MappingObject {
  [key: string]: MappingValue;
}

interface CodexMapping {
  codeThemeId: string | Record<string, string>;
  theme: Record<string, MappingValue>;
}

interface CodexThemeShare {
  codeThemeId: string;
  theme: {
    accent: string;
    contrast: number;
    fonts: {
      code: string | null;
      ui: string | null;
    };
    ink: string;
    opaqueWindows: boolean;
    semanticColors: {
      diffAdded: string;
      diffRemoved: string;
      skill: string;
    };
    surface: string;
  };
  variant: "light" | "dark";
}

function isModeMap(
  value: Record<string, MappingValue>
): value is Record<"dark" | "light", MappingValue> {
  const keys = Object.keys(value);
  return keys.length > 0 && keys.every((key) => key === "dark" || key === "light");
}

function normalizeHex(value: string, fieldName: string): string {
  if (/^#[0-9a-fA-F]{6}$/.test(value)) return value;
  if (/^#[0-9a-fA-F]{8}$/.test(value)) return value.slice(0, 7);
  throw new Error(`Codex theme field "${fieldName}" must resolve to #RRGGBB, got "${value}"`);
}

function resolveValue(
  value: MappingValue,
  variant: ThemeVariant,
  fieldPath: string
): unknown {
  if (value === null) return null;
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") {
    if (value.startsWith("#")) return normalizeHex(value, fieldPath);
    const resolved = variant.tokens[value] ?? value;
    return resolved.startsWith("#") ? normalizeHex(resolved, fieldPath) : resolved;
  }
  if (isModeMap(value)) {
    const modeKey = variant.isDark ? "dark" : "light";
    return resolveValue(value[modeKey], variant, fieldPath);
  }

  const result: Record<string, unknown> = {};
  for (const [key, childValue] of Object.entries(value)) {
    result[key] = resolveValue(childValue, variant, `${fieldPath}.${key}`);
  }
  return result;
}

function asObject(value: unknown, fieldName: string): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  throw new Error(`Codex theme field "${fieldName}" must resolve to an object`);
}

function asString(value: unknown, fieldName: string): string {
  if (typeof value === "string") return value;
  throw new Error(`Codex theme field "${fieldName}" must resolve to a string`);
}

function asNullableString(value: unknown, fieldName: string): string | null {
  if (value === null || typeof value === "string") return value;
  throw new Error(`Codex theme field "${fieldName}" must resolve to a string or null`);
}

function asBoolean(value: unknown, fieldName: string): boolean {
  if (typeof value === "boolean") return value;
  throw new Error(`Codex theme field "${fieldName}" must resolve to a boolean`);
}

function asContrast(value: unknown): number {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100) {
    return value;
  }
  throw new Error(`Codex theme field "theme.contrast" must resolve to an integer from 0 to 100`);
}

function resolveCodeThemeId(mapping: CodexMapping, variant: ThemeVariant): string {
  if (typeof mapping.codeThemeId === "string") {
    if (mapping.codeThemeId === "__variant.slug") return variant.slug;
    return mapping.codeThemeId;
  }
  return mapping.codeThemeId[variant.isDark ? "dark" : "light"];
}

function buildThemeShare(mapping: CodexMapping, variant: ThemeVariant): CodexThemeShare {
  const theme = asObject(resolveValue(mapping.theme, variant, "theme"), "theme");
  const fonts = asObject(theme.fonts, "theme.fonts");
  const semanticColors = asObject(theme.semanticColors, "theme.semanticColors");

  return {
    codeThemeId: resolveCodeThemeId(mapping, variant),
    theme: {
      accent: normalizeHex(asString(theme.accent, "theme.accent"), "theme.accent"),
      contrast: asContrast(theme.contrast),
      fonts: {
        code: asNullableString(fonts.code, "theme.fonts.code"),
        ui: asNullableString(fonts.ui, "theme.fonts.ui"),
      },
      ink: normalizeHex(asString(theme.ink, "theme.ink"), "theme.ink"),
      opaqueWindows: asBoolean(theme.opaqueWindows, "theme.opaqueWindows"),
      semanticColors: {
        diffAdded: normalizeHex(
          asString(semanticColors.diffAdded, "theme.semanticColors.diffAdded"),
          "theme.semanticColors.diffAdded"
        ),
        diffRemoved: normalizeHex(
          asString(semanticColors.diffRemoved, "theme.semanticColors.diffRemoved"),
          "theme.semanticColors.diffRemoved"
        ),
        skill: normalizeHex(
          asString(semanticColors.skill, "theme.semanticColors.skill"),
          "theme.semanticColors.skill"
        ),
      },
      surface: normalizeHex(asString(theme.surface, "theme.surface"), "theme.surface"),
    },
    variant: variant.isDark ? "dark" : "light",
  };
}

export function generateCodexTheme(
  variant: ThemeVariant,
  mappingsDir: string,
  distDir: string
): void {
  const mappingContent = readFileSync(join(mappingsDir, "codex.yaml"), "utf-8");
  const mapping = yaml.load(mappingContent) as CodexMapping;
  const share = buildThemeShare(mapping, variant);

  const themesDir = join(distDir, "codex");
  mkdirSync(themesDir, { recursive: true });

  writeFileSync(
    join(themesDir, `${variant.slug}.codex-theme.json`),
    JSON.stringify(share, null, 2) + "\n"
  );
  writeFileSync(
    join(themesDir, `${variant.slug}.codex-theme.txt`),
    `${CODEX_THEME_PREFIX}${JSON.stringify(share)}\n`
  );
}
