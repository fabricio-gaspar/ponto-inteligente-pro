import { serviceClient } from "../_shared/access.ts";
import {
  errorResponse,
  handlePreflight,
  HttpError,
  json,
  requirePost,
} from "../_shared/http.ts";

// Only public display information is returned. Membership is checked separately at login.
Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  try {
    requirePost(req);
    const { slug } = await req.json();
    if (
      typeof slug !== "string" ||
      !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug)
    ) {
      throw new HttpError(400, "Endereço inválido.");
    }
    const { data, error } = await serviceClient().from("organizations")
      .select("id,nome,slug,domain_slug,display_name").or(
        `slug.eq.${slug},domain_slug.eq.${slug}`,
      ).in("status", ["active", "ACTIVE", "ativa", "ATIVA"]).maybeSingle();
    if (error) throw error;
    if (!data) throw new HttpError(404, "Empresa indisponível.");
    const { data: companies, error: companyError } = await serviceClient()
      .from("companies").select("logotipo_base64").eq(
        "organization_id",
        data.id,
      ).limit(2);
    if (companyError) throw companyError;
    const candidate = companies?.length === 1
      ? companies[0].logotipo_base64
      : null;
    const logo =
      typeof candidate === "string" && candidate.length <= 1_400_000 &&
        /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(candidate)
        ? candidate
        : null;
    return json(req, {
      name: data.display_name || data.nome,
      slug: data.slug,
      domainSlug: data.domain_slug || data.slug,
      logo,
    });
  } catch (cause) {
    return errorResponse(req, cause);
  }
});
