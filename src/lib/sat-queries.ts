// Shared query option factories for CelesTrak-backed satellite data so the
// tracker, the object detail template, and compare mode all read from the
// same cache entries.
import { queryOptions } from "@tanstack/react-query";
import {
  getSatellite,
  getSatellites,
  getSatellitesSSO,
  getSatnogsSatellite,
  getSatnogsTransmitters,
} from "@/lib/stellun-data.functions";

export type SatGroup =
  | "stations"
  | "active"
  | "starlink"
  | "gps-ops"
  | "glo-ops"
  | "galileo"
  | "beidou"
  | "geo"
  | "iridium-NEXT"
  | "resource"
  | "weather"
  | "science"
  | "cosmos-2251-debris"
  | "iridium-33-debris"
  | "19820"
  | "sso";

export function satGroupQuery(group: SatGroup) {
  if (group === "sso") return satSSOQuery();
  const heavy = ["starlink", "active", "geo", "cosmos-2251-debris", "iridium-33-debris"].includes(
    group,
  );
  return queryOptions({
    queryKey: ["stellun", "sats", group],
    queryFn: () => getSatellites({ data: { group } }),
    // Heavy groups are multi‑MB. Refetching every few seconds forces the
    // page to re-parse and re-seed the globe and is a common crash trigger.
    staleTime: heavy ? 15 * 60_000 : 30 * 60_000,
    refetchInterval: heavy ? 20 * 60_000 : false,
    retry: 1,
  });
}

export function satSSOQuery() {
  return queryOptions({
    queryKey: ["stellun", "sats", "sso"],
    queryFn: () => getSatellitesSSO(),
    staleTime: 30 * 60_000,
    retry: 1,
  });
}

export function satByIdQuery(noradId: string) {
  return queryOptions({
    queryKey: ["stellun", "sat", noradId],
    queryFn: () => getSatellite({ data: { noradId } }),
    staleTime: 30 * 60_000,
    retry: 1,
  });
}

// SatNOGS community catalog: mission profile and radio transmitter records
// for a single catalog object. Long stale time; entries change rarely.
export function satnogsProfileQuery(noradId: string) {
  return queryOptions({
    queryKey: ["stellun", "satnogs", noradId],
    queryFn: () => getSatnogsSatellite({ data: { noradId } }),
    staleTime: 6 * 60 * 60_000,
    retry: 1,
  });
}

export function satnogsTransmittersQuery(noradId: string) {
  return queryOptions({
    queryKey: ["stellun", "satnogs-tx", noradId],
    queryFn: () => getSatnogsTransmitters({ data: { noradId } }),
    staleTime: 6 * 60 * 60_000,
    retry: 1,
  });
}
