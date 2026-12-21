import type { GatewayPayment } from "./asaas-gateway.ts";

export interface ReservedAutomaticCharge {
  id: string;
  organization_id: string;
  customer_id: string;
  amount_cents: number;
  due_on: string;
  external_reference: string;
}

export interface AutomaticChargePort {
  verify(charge: ReservedAutomaticCharge): Promise<void>;
  create(charge: ReservedAutomaticCharge): Promise<GatewayPayment>;
  finish(
    id: string,
    state: "issued" | "ambiguous",
    payment?: GatewayPayment,
  ): Promise<{ state: string }>;
}

/** A reserved charge is posted at most once; inconclusive results require review. */
export async function processReservedAutomaticCharge(
  charge: ReservedAutomaticCharge,
  port: AutomaticChargePort,
): Promise<"issued" | "review" | "ambiguous"> {
  let result: { state: string };
  try {
    await port.verify(charge);
    const payment = await port.create(charge);
    result = await port.finish(charge.id, "issued", payment);
  } catch {
    // The provider or database may have accepted the request before timing out.
    result = await port.finish(charge.id, "ambiguous");
  }
  return result.state === "issued"
    ? "issued"
    : result.state === "review"
    ? "review"
    : "ambiguous";
}
