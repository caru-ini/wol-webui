/** The company that the IEEE assigned this MAC address to. */
export const makerOf = async (mac: string) => {
  const hex = mac.replaceAll(":", "");
  // Locally administered: made up by a phone or a hypervisor, so it says nothing about the maker.
  if ((Number.parseInt(hex.slice(0, 2), 16) & 0b10) !== 0) {
    return null;
  }
  // Loaded on first use, as reading its 5 MB would slow down every start.
  const { default: registry } = await import("oui-data", { with: { type: "json" } });
  const entry = registry[hex.slice(0, 9)] ?? registry[hex.slice(0, 7)] ?? registry[hex.slice(0, 6)];
  const company = entry?.split("\n")[0]?.replace(/,?\s*co\.?,?\s*ltd\.?$/i, "");
  return !company || company === "Private" || company === "IEEE Registration Authority"
    ? null
    : company;
};
