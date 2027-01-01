export function required(selector: string, parent: ParentNode = document) {
  const element = parent.querySelector<HTMLElement>(selector);
  if (!element) throw new Error("Missing studio element " + selector);
  return element;
}
