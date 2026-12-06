// Reading a run record (spec 5.4). A live record keeps what the wrapper observed under `observed`; an
// after-the-fact record keeps the author's statements under `supplied`. Every reader asks for a
// field through runField, so it never has to know which kind of record it holds.

const RUN_FIELDS = ["command", "code", "runtime", "started", "ended", "exit_code", "outputs"];

// The observed value of `name`, else the supplied one, else undefined.
export function runField(record, name) {
  if (!RUN_FIELDS.includes(name)) {
    throw new Error(`"${name}" is not a run field; use one of ${RUN_FIELDS.join(", ")}`);
  }
  const observed = record?.observed?.[name];
  if (observed !== undefined) return observed;
  return record?.supplied?.[name];
}
