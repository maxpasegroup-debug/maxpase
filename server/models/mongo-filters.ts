import { Prisma } from "@prisma/client";

type Fields = Record<string, unknown>;
const models = new Map(Prisma.dmmf.datamodel.models.map(model => [model.name, new Map(model.fields.map(f => [f.name, f]))]));
const record = (v: unknown): v is Fields => !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date);

// A previously unset optional field has the same business meaning as explicit null.
// Apply this only to typed WhereInput values, never to documents being written.
function where(model: string, input: unknown): unknown {
  if (Array.isArray(input)) return input.map(v => where(model, v));
  if (!record(input)) return input;
  const result: Fields = {};
  const optional: Fields[] = [];
  for (const [key, value] of Object.entries(input)) {
    const field = models.get(model)?.get(key);
    if (["AND", "OR", "NOT"].includes(key)) result[key] = where(model, value);
    else if (field?.kind === "object" && record(value)) {
      const wrappers = ["is", "isNot", "every", "some", "none"];
      result[key] = Object.keys(value).some(k => wrappers.includes(k))
        ? Object.fromEntries(Object.entries(value).map(([op, v]) => [op, where(field.type, v)]))
        : where(field.type, value);
    } else if (field && field.kind !== "object" && !field.isRequired && (value === null || (record(value) && Object.keys(value).length === 1 && value.equals === null))) {
      optional.push({ OR: [{ [key]: null }, { [key]: { isSet: false } }] });
    } else result[key] = value;
  }
  if (optional.length) result.AND = [...(Array.isArray(result.AND) ? result.AND : result.AND ? [result.AND] : []), ...optional];
  return result;
}

export function mongoArgs(model: string, args: Fields): Fields {
  const next = { ...args };
  if (next.where) next.where = where(model, next.where);
  for (const key of ["include", "select"]) {
    const selection = next[key];
    if (!record(selection)) continue;
    next[key] = Object.fromEntries(Object.entries(selection).map(([name, value]) => {
      const field = models.get(model)?.get(name);
      return [name, field?.kind === "object" && record(value) ? mongoArgs(field.type, value) : value];
    }));
  }
  return next;
}
