import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import matter from "gray-matter";
import { parse as parseYaml } from "yaml";

export function loadContent(root) {
  const content = emptyContent(root);

  const contribDir = join(root, "contributions");
  if (existsSync(contribDir)) {
    for (const name of readdirSync(contribDir)) {
      const dir = join(contribDir, name);
      if (!statSync(dir).isDirectory()) continue;
      loadFolder(content, dir, name);
    }
  }

  loadYamlDir(content, join(root, "watchlist"), "watchlist");
  loadYamlDir(content, join(root, "benchmarks"), "benchmarks");
  return content;
}

// Just one contribution folder, wherever it is. The folder is the content root, so the link and
// secret rules stay inside it. The id comes from the frontmatter; the folder name need not match.
// `partial` tells the cross-reference rule that there is no registry to resolve against.
export function loadContribution(dir) {
  const content = { ...emptyContent(dir), partial: true };
  loadFolder(content, dir, basename(dir));
  const only = content.contributions[0];
  if (only && typeof only.frontmatter?.id === "string") only.dirName = only.frontmatter.id;
  return content;
}

function emptyContent(root) {
  return { root, contributions: [], benchmarks: [], watchlist: [], errors: [] };
}

function loadFolder(content, dir, name) {
  const file = join(dir, "index.md");
  if (!existsSync(file)) {
    content.errors.push({
      file: dir,
      rule: "structure",
      message: "contribution directory has no index.md",
      fix: "add an index.md with the contribution's frontmatter and body, or delete the folder"
    });
    return;
  }
  try {
    const raw = readFileSync(file, "utf8");
    const { data, content: body } = matter(raw);
    content.contributions.push({ dirName: name, dir, file, frontmatter: normalizeDates(data), body, raw });
  } catch (err) {
    content.errors.push({
      file,
      rule: "parse",
      message: `frontmatter parse failed: ${err.message}`,
      fix: "correct the YAML between the two --- lines at the top of index.md"
    });
  }
}

function loadYamlDir(content, dir, key) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".yaml") && !name.endsWith(".yml")) continue;
    const file = join(dir, name);
    try {
      content[key].push({ file, data: parseYaml(readFileSync(file, "utf8")) });
    } catch (err) {
      content.errors.push({
        file,
        rule: "parse",
        message: `YAML parse failed: ${err.message}`,
        fix: "correct the YAML syntax in this file"
      });
    }
  }
}

// gray-matter (js-yaml, YAML 1.1) turns unquoted dates into Date objects;
// the schemas expect "YYYY-MM-DD" strings.
function normalizeDates(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (Array.isArray(value)) return value.map(normalizeDates);
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) value[k] = normalizeDates(v);
  }
  return value;
}
