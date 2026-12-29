/** A machine found on the local network that is not saved as a device yet. */
export type Neighbour = {
  ip: string;
  mac: string;
  name: string | null;
  /** The company the MAC address belongs to. */
  maker: string | null;
};
