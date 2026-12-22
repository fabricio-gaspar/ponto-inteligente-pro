import { authorizeDevice } from "./access.ts";
import { HttpError } from "./http.ts";

Deno.test("device cookie from a different browser origin is rejected before database access", async () => {
  const request = new Request("https://kiosk.example.test/", {
    method: "POST",
    headers: {
      cookie: `__Host-ponto-terminal=${"a".repeat(36)}.${"b".repeat(64)}`,
      "sec-fetch-site": "same-site",
    },
  });
  try {
    await authorizeDevice(request);
  } catch (error) {
    if (
      error instanceof HttpError && error.status === 403 &&
      error.code === "DEVICE_ORIGIN_MISMATCH"
    ) return;
    throw error;
  }
  throw new Error("The cross-origin request was not rejected.");
});
