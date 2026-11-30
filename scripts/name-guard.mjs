// The extension is named Setting Lens for Intune; the old names must not come back in what users see.
const OLD = /Intune RSO[AP]/;
// The only lines that may name the old names, each in its own file.
const ALLOWED = {
  'CHANGELOG.md': /^- Named Setting Lens for Intune \(was /,
  'src/collect/cache.ts': /keeps its first name/,
};

/** @param {{ path: string, text: string }[]} files paths relative to the repo root, with forward slashes */
export function findOldNames(files) {
  const problems = [];
  for (const { path, text } of files) {
    text.split(/\r?\n/).forEach((line, i) => {
      if (OLD.test(line) && !ALLOWED[path]?.test(line)) problems.push(`old name in ${path}:${i + 1}`);
    });
  }
  return problems;
}
