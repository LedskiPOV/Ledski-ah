export type Trade = {
  seq: number; id: number; kind: "buy" | "sale" | "manual" | "remove";
  info?: { gross: number; listed?: number; sold?: number; mail?: number; method?: "notice" | "mail" };
  at: number; n: number; cost: number; proceeds: number;
};
export type Ledger = {
  open: { id: number; n: number; cost: number }[];
  realized: number; proceeds: number; soldCost: number;
  rows: Trade[]; more: boolean;
};
