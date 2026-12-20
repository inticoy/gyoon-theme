import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import yaml from "js-yaml";
import { ThemeVariant } from "../types.js";
import { flattenOver } from "../color.js";

/** Order of colors= in Raycast theme links (ray.so lib/url.ts, Raycast theme parser) */
const COLOR_ORDER = [
  "background",
  "backgroundSecondary",
  "text",
  "selection",
  "loader",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "magenta",
] as const;

type ColorKey = (typeof COLOR_ORDER)[number];

interface RaycastMapping {
  theme: { author: string; version: string };
  colors: Record<ColorKey, string>;
}

interface RaycastTheme {
  author: string;
  version: string;
  name: string;
  appearance: "dark" | "light";
  colors: Record<ColorKey, string>;
}

function resolveColors(mapping: RaycastMapping, variant: ThemeVariant): Record<ColorKey, string> {
  const raw = (key: ColorKey): string => {
    const ref = mapping.colors[key];
    const value = ref?.startsWith("#") ? ref : variant.tokens[ref];
    if (!value || !value.startsWith("#")) {
      throw new Error(`Raycast ${variant.slug} ${key}: token "${ref}" did not resolve to a color`);
    }
    return value;
  };
  const background = raw("background");
  if (background.length !== 7) throw new Error(`Raycast ${variant.slug} background must be opaque`);
  const colors = {} as Record<ColorKey, string>;
  for (const key of COLOR_ORDER) {
    const value = raw(key);
    colors[key] = (value.length === 9 ? flattenOver(value, background) : value).toUpperCase();
  }
  return colors;
}

/** Same encoding as ray.so makeRaycastImportUrl: theme fields in order, then colors joined by "," */
function installUrl(theme: RaycastTheme, scheme: "raycast" | "raycast-x"): string {
  const { colors, ...rest } = theme;
  const params = Object.entries(rest).map(
    ([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`
  );
  params.push(`colors=${COLOR_ORDER.map((k) => encodeURIComponent(colors[k])).join(",")}`);
  return `${scheme}://theme?${params.join("&")}`;
}

/** Same as Raycast Theme Studio "Copy as URL": themes.ray.so link that opens Raycast */
function shareUrl(theme: RaycastTheme): string {
  const url = new URL("https://themes.ray.so");
  url.searchParams.set("version", theme.version);
  url.searchParams.set("name", theme.name);
  url.searchParams.set("author", theme.author);
  url.searchParams.set("colors", COLOR_ORDER.map((k) => theme.colors[k]).join(","));
  url.searchParams.set("appearance", theme.appearance);
  url.searchParams.set("addToRaycast", "");
  return url.toString();
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function generateRaycastThemes(
  variants: ThemeVariant[],
  mappingsDir: string,
  distDir: string
): void {
  const mapping = yaml.load(readFileSync(join(mappingsDir, "raycast.yaml"), "utf-8")) as RaycastMapping;
  const outDir = join(distDir, "raycast");
  mkdirSync(join(outDir, "themes"), { recursive: true });

  const entries = variants.map((v) => {
    const theme: RaycastTheme = {
      author: mapping.theme.author,
      version: String(mapping.theme.version),
      name: v.displayName,
      appearance: v.isDark ? "dark" : "light",
      colors: resolveColors(mapping, v),
    };
    writeFileSync(join(outDir, "themes", `${v.slug}.json`), JSON.stringify(theme, null, 2) + "\n");
    return {
      slug: v.slug,
      name: theme.name,
      appearance: theme.appearance,
      colors: theme.colors,
      install: installUrl(theme, "raycast"),
      installRaycastX: installUrl(theme, "raycast-x"),
      share: shareUrl(theme),
    };
  });

  writeFileSync(join(outDir, "links.json"), JSON.stringify(entries, null, 2) + "\n");
  writeFileSync(
    join(outDir, "links.txt"),
    entries.map((e) => `# ${e.name}\n${e.install}\n`).join("\n")
  );

  const rows = entries
    .map((e) => {
      const swatches = COLOR_ORDER.map(
        (k) => `<span class="sw" title="${k} ${e.colors[k]}" style="background:${e.colors[k]}"></span>`
      ).join("");
      return `<section>
  <h2>${escapeHtml(e.name)} <small>${e.appearance}</small></h2>
  <div class="sws">${swatches}</div>
  <p><a href="${escapeHtml(e.install)}">Raycast에 추가 (raycast://)</a>
   · <a href="${escapeHtml(e.installRaycastX)}">raycast-x://</a>
   · <a href="${escapeHtml(e.share)}">themes.ray.so 공유 링크</a></p>
  <code>${escapeHtml(e.install)}</code>
</section>`;
    })
    .join("\n");
  const legend = COLOR_ORDER.join(", ");
  writeFileSync(
    join(outDir, "index.html"),
    `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>Gyoon Raycast Themes</title><style>
body{font-family:-apple-system,"Apple SD Gothic Neo",system-ui,sans-serif;max-width:880px;margin:24px auto;padding:0 16px;color:#1d1d1f}
h1{font-size:20px}h2{font-size:16px;margin:20px 0 6px}h2 small{font-weight:400;color:#777}
.sws{display:flex;gap:4px}.sw{width:28px;height:28px;border-radius:6px;border:1px solid #0002}
code{display:block;font-size:11px;word-break:break-all;background:#f5f5f5;padding:6px 8px;border-radius:6px;color:#444}
p.note{color:#666;font-size:13px}
</style></head><body>
<h1>Gyoon Themes for Raycast</h1>
<p class="note">링크를 누르면 Raycast가 설치 확인 창을 띄웁니다. 사용자 테마는 Raycast Pro 기능입니다. 색 순서: ${legend}</p>
${rows}
</body></html>
`
  );
}
