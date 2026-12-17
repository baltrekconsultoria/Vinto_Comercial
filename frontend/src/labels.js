// Dos entidades distintas pueden llamarse igual: se distinguen por identificador, nunca se unen.
export const shortId = id => String(id).replace(/^nombre:/, '').slice(0, 6);
export function labelsFor(entries, hint = () => '') {
  const list = [...entries];
  const count = values => values.reduce((map, v) => map.set(v, (map.get(v) ?? 0) + 1), new Map());
  const names = count(list.map(e => e.name));
  const first = list.map(e => names.get(e.name) > 1 && hint(e) ? `${e.name} · ${hint(e)}` : e.name);
  const hinted = count(first);
  return new Map(list.map((e, i) => [e.id, hinted.get(first[i]) > 1 ? `${first[i]} · ID ${shortId(e.id)}` : first[i]]));
}
