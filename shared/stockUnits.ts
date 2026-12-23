// Units a product's stock can be counted in. "Nos" is the default (matches purchase bills).
export const STOCK_UNITS = ["Pcs", "Set", "Rolls", "Sq Ft", "Sq Meter", "Box", "Nos", "Kit"] as const;
export type StockUnit = (typeof STOCK_UNITS)[number];
