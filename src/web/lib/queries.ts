import { queryOptions } from "@tanstack/react-query";
import { parseResponse } from "hono/client";

import { api } from "./api.ts";

export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: () => parseResponse(api.session.$get()),
  select: ({ user }) => user,
  staleTime: Infinity,
});

export const devicesQuery = queryOptions({
  queryKey: ["devices"],
  queryFn: () => parseResponse(api.devices.$get()),
  select: ({ devices }) => devices,
  refetchInterval: ({ state }) =>
    state.data?.devices.some(({ status }) => status === "waking") ? 2000 : 10_000,
});

export const neighboursQuery = queryOptions({
  queryKey: ["neighbours"],
  queryFn: () => parseResponse(api.neighbours.$get()),
  refetchInterval: ({ state }) => (state.data?.looking ? 1000 : false),
  // Each opening of the dialog reads the list again.
  gcTime: 0,
});
