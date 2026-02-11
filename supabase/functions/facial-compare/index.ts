import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY is not configured");
    }

    const { captured_image, registered_image, mode } = await req.json();

    if (!captured_image) {
      return new Response(
        JSON.stringify({ error: "captured_image is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Build multimodal content
    const userContent: any[] = [];

    if (mode === "compare" && registered_image) {
      userContent.push({
        type: "text",
        text: `You are a facial biometric security system. Compare the two face images below and determine if they are the SAME person.

Analyze:
1. face_detected: Is there a clearly visible human face in the captured image?
2. liveness_check: Does the captured image appear to be a real live person (not a photo of a photo, screen, or mask)?
3. same_person: Are both images of the same person? Consider facial structure, proportions, and key features.
4. confidence: A score from 0.0 to 1.0 indicating your confidence in the match.
5. face_quality: Rate as LOW, MEDIUM, or HIGH based on lighting, angle, and clarity.
6. message: A brief Portuguese (BR) message explaining your conclusion.

Image 1 is the CAPTURED image (from camera). Image 2 is the REGISTERED image (from database).`,
      });
      userContent.push({
        type: "image_url",
        image_url: { url: captured_image },
      });
      userContent.push({
        type: "image_url",
        image_url: { url: registered_image },
      });
    } else {
      // Analyze mode - single image
      userContent.push({
        type: "text",
        text: `You are a facial biometric security system. Analyze the image below for face detection and liveness.

Analyze:
1. face_detected: Is there a clearly visible human face?
2. face_count: How many faces are in the image?
3. liveness_check: Does this appear to be a real live person (not a photo of a photo, screen, or mask)?
4. face_quality: Rate as LOW, MEDIUM, or HIGH.
5. lighting_quality: Rate as POOR, ADEQUATE, or GOOD.
6. confidence: Liveness confidence score from 0.0 to 1.0.
7. message: A brief Portuguese (BR) message about the analysis.`,
      });
      userContent.push({
        type: "image_url",
        image_url: { url: captured_image },
      });
    }

    const tools = mode === "compare"
      ? [
          {
            type: "function",
            function: {
              name: "facial_comparison_result",
              description: "Return the result of facial comparison",
              parameters: {
                type: "object",
                properties: {
                  face_detected: { type: "boolean" },
                  liveness_check: { type: "boolean" },
                  same_person: { type: "boolean" },
                  confidence: { type: "number" },
                  face_quality: { type: "string", enum: ["LOW", "MEDIUM", "HIGH"] },
                  message: { type: "string" },
                },
                required: ["face_detected", "liveness_check", "same_person", "confidence", "face_quality", "message"],
                additionalProperties: false,
              },
            },
          },
        ]
      : [
          {
            type: "function",
            function: {
              name: "facial_analysis_result",
              description: "Return the result of facial analysis",
              parameters: {
                type: "object",
                properties: {
                  face_detected: { type: "boolean" },
                  face_count: { type: "number" },
                  liveness_check: { type: "boolean" },
                  face_quality: { type: "string", enum: ["LOW", "MEDIUM", "HIGH"] },
                  lighting_quality: { type: "string", enum: ["POOR", "ADEQUATE", "GOOD"] },
                  confidence: { type: "number" },
                  message: { type: "string" },
                },
                required: ["face_detected", "face_count", "liveness_check", "face_quality", "lighting_quality", "confidence", "message"],
                additionalProperties: false,
              },
            },
          },
        ];

    const toolChoice = mode === "compare"
      ? { type: "function", function: { name: "facial_comparison_result" } }
      : { type: "function", function: { name: "facial_analysis_result" } };

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [{ role: "user", content: userContent }],
        tools,
        tool_choice: toolChoice,
      }),
    });

    if (!response.ok) {
      const status = response.status;
      if (status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limit exceeded. Tente novamente em alguns segundos." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (status === 402) {
        return new Response(
          JSON.stringify({ error: "Créditos insuficientes. Adicione créditos ao workspace." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const errText = await response.text();
      console.error("AI gateway error:", status, errText);
      return new Response(
        JSON.stringify({ error: "Erro no serviço de IA" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const data = await response.json();
    
    // Check for error in response body (gateway may return 200 with error payload)
    if (data.error) {
      console.error("AI gateway body error:", JSON.stringify(data));
      return new Response(
        JSON.stringify({ error: "Erro no serviço de IA: " + (data.error.message || "unknown") }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];

    if (!toolCall) {
      console.error("No tool call in response:", JSON.stringify(data));
      return new Response(
        JSON.stringify({ error: "Resposta inesperada do modelo de IA" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const result = JSON.parse(toolCall.function.arguments);

    // Build unified response
    if (mode === "compare") {
      return new Response(
        JSON.stringify({
          success: result.same_person && result.liveness_check && result.confidence > 0.65,
          confidence: result.confidence,
          message: result.message,
          liveness_check: result.liveness_check,
          face_detected: result.face_detected,
          match_score: result.confidence,
          face_quality: result.face_quality,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    } else {
      return new Response(
        JSON.stringify({
          has_face: result.face_detected,
          face_count: result.face_count,
          face_quality: result.face_quality,
          lighting_quality: result.lighting_quality,
          occlusion_detected: !result.face_detected,
          liveness_score: result.confidence,
          message: result.message,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
  } catch (e) {
    console.error("facial-compare error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
