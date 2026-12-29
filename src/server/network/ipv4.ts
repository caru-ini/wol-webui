import type { NetworkInterfaceInfo, networkInterfaces } from "node:os";

export type Interfaces = ReturnType<typeof networkInterfaces>;

/** For sorting and arithmetic. */
export const toNumber = (address: string) =>
  address.split(".").reduce((sum, octet) => sum * 256 + Number(octet), 0);

const toAddress = (value: number) =>
  [24, 16, 8, 0].map((shift) => Math.floor(value / 2 ** shift) % 256).join(".");

const subnet = ({ address, netmask }: NetworkInterfaceInfo) => {
  const size = 2 ** 32 - toNumber(netmask);
  const network = Math.floor(toNumber(address) / size) * size;
  return { size, network, broadcast: network + size - 1 };
};

const external = (interfaces: Interfaces) =>
  Object.entries(interfaces).flatMap(([name, infos = []]) =>
    infos
      .filter((info) => info.family === "IPv4" && !info.internal)
      .map((info) => ({ name, info, ...subnet(info) })),
  );

/** The broadcast address of each interface's subnet, without loopback and point-to-point ones. */
export const broadcastAddresses = (interfaces: Interfaces) =>
  external(interfaces)
    .filter(({ size }) => size > 2)
    .map(({ broadcast }) => toAddress(broadcast));

const VIRTUAL = /^(docker|veth|br-|virbr|vnet|cni|flannel|cali|tailscale|zt|wg|tun|tap)/;
/** Whether an interface leads to containers, VMs, or a VPN instead of the LAN. */
export const isVirtual = (name: string) => VIRTUAL.test(name);

/** This machine's address in the LAN. */
export const lanAddress = (interfaces: Interfaces) =>
  external(interfaces).find(({ name, size }) => !isVirtual(name) && size > 2)?.info.address;

const LARGEST_SUBNET = 2 ** (32 - 22);

/** The other hosts of the local subnets that are small enough to ask one by one. */
export const neighbourAddresses = (interfaces: Interfaces) =>
  external(interfaces)
    .filter(({ name, size }) => !isVirtual(name) && size > 2 && size <= LARGEST_SUBNET)
    .flatMap(({ info, size, network }) =>
      Array.from({ length: size - 2 }, (_, index) => toAddress(network + index + 1)).filter(
        (address) => address !== info.address,
      ),
    );
