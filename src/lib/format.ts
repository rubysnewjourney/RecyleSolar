export const fmtUSD = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

export const fmtInt = (n: number) => new Intl.NumberFormat("en-US").format(n);
