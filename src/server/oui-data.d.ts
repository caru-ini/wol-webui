// Declared by hand, as inferring a type from its 5 MB of JSON slows down every type check.
declare module "oui-data" {
  const registry: Record<string, string>;
  export default registry;
}
