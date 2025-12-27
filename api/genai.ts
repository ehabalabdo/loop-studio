import { GoogleGenAI, Type } from "@google/genai";
import type { AdConcept, BrandProfile, CampaignInput, PlanDay, PlanInput } from "../types";

const FALLBACK_LOGO = "https://placehold.co/500x500/EEE/31343C?text=Loop+Logo&font=montserrat";
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 20;
const rateBucket = new Map<string, { count: number; reset: number }>();

type CampaignPlanResult = {
  posts: { headline: string; body: string; visualPrompt: string }[];
  videoConcept: string;
};

type HandlerResponse = {
  data?: unknown;
  error?: string;
};

const extractJson = (text: string): any => {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {}

  const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (codeBlockMatch && codeBlockMatch[1]) {
    try {
      return JSON.parse(codeBlockMatch[1]);
    } catch {}
  }

  try {
    const startIndex = text.indexOf("{");
    const endIndex = text.lastIndexOf("}");
    if (startIndex !== -1 && endIndex !== -1 && endIndex > startIndex) {
      const jsonStr = text.substring(startIndex, endIndex + 1);
      const cleaned = jsonStr.replace(/,\s*}/g, "}").replace(/,\s*]/g, "]");
      return JSON.parse(cleaned);
    }
  } catch {}
  return null;
};

const parseDataUri = (dataUri: string) => {
  const matches = dataUri.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
  if (matches && matches.length === 3) {
    return { mimeType: matches[1], data: matches[2] };
  }
  return null;
};

const sanitizeText = (value: unknown, max = 500): string => {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  return trimmed.slice(0, max);
};

const sanitizeArray = (value: unknown, maxItems = 8, itemMax = 800): string[] => {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => typeof item === "string")
    .slice(0, maxItems)
    .map((item) => sanitizeText(item, itemMax))
    .filter(Boolean);
};

const getClientId = (req: any): string => {
  const header = (req.headers?.["x-forwarded-for"] as string) || "";
  const ipFromHeader = header.split(",")[0]?.trim();
  const fallback = req.socket?.remoteAddress || "unknown";
  return ipFromHeader || fallback;
};

const isRateLimited = (req: any): boolean => {
  const now = Date.now();
  const clientId = getClientId(req);
  const entry = rateBucket.get(clientId) || { count: 0, reset: now + RATE_LIMIT_WINDOW_MS };

  if (now > entry.reset) {
    entry.count = 0;
    entry.reset = now + RATE_LIMIT_WINDOW_MS;
  }

  entry.count += 1;
  rateBucket.set(clientId, entry);
  return entry.count > RATE_LIMIT_MAX;
};

const getApiKey = (): string => {
  return process.env.GEMINI_API_KEY || process.env.API_KEY || "";
};

const createGenAI = () => {
  const key = getApiKey();
  if (!key) throw new Error("API key missing");
  return new GoogleGenAI({ apiKey: key });
};

const safeCampaignInput = (input: any): CampaignInput => ({
  type: input?.type === "SERVICE" ? "SERVICE" : "PRODUCT",
  name: sanitizeText(input?.name, 120),
  logo: typeof input?.logo === "string" ? input.logo : null,
  description: sanitizeText(input?.description, 600),
  productImages: sanitizeArray(input?.productImages, 8, 5_000),
  serviceType: sanitizeText(input?.serviceType, 120) || undefined,
});

const safePlanInput = (input: any): PlanInput => ({
  niche: sanitizeText(input?.niche, 160),
  monthlyBudget: Number.isFinite(Number(input?.monthlyBudget))
    ? Math.max(50, Math.min(100000, Number(input?.monthlyBudget)))
    : 300,
  goals: sanitizeArray(input?.goals, 5, 80),
});

const safePlanDay = (input: any): PlanDay => ({
  day: Number(input?.day) || 1,
  type: input?.type || "IMAGE",
  title: sanitizeText(input?.title, 160) || "محتوى جديد",
  description: sanitizeText(input?.description, 320) || "...",
  budgetAllocation: Number.isFinite(Number(input?.budgetAllocation)) ? Number(input?.budgetAllocation) : 0,
  goal: sanitizeText(input?.goal, 60) || "AWARENESS",
});

const toDataUrl = (buffer: ArrayBuffer, contentType = "application/octet-stream"): string => {
  const base64 = Buffer.from(buffer).toString("base64");
  return `data:${contentType};base64,${base64}`;
};

const buildCampaignFallback = (input: CampaignInput): CampaignPlanResult => ({
  posts: Array(8)
    .fill(null)
    .map(() => ({
      headline: input.name || "حملة جديدة",
      body: `اكتشف التميز مع ${input.name || "منتجك"}. جودة لا تضاهى.`,
      visualPrompt: `Professional product shot of ${input.name || "the product"}, cinematic lighting, 8k resolution.`,
    })),
  videoConcept: `Cinematic showcase of ${input.name || "the product"}`,
});

const buildPlanFallback = (input: PlanInput, reason: string) => ({
  totalBudget: input.monthlyBudget,
  strategySummary: `تم إنشاء الخطة تلقائياً (${reason}).`,
  audience: {
    ageRange: "25-45",
    gender: "الجميع",
    locations: "الأردن",
    interests: [input.niche || "المجال"],
    behaviors: [],
    demographics: [],
    summary: "جمهور عام",
  },
  schedule: Array.from({ length: 30 }, (_, i) => ({
    day: i + 1,
    type: (i + 1) % 7 === 0 ? "REST" : "IMAGE",
    title: "منشور مقترح",
    description: "وصف للمحتوى...",
    budgetAllocation: 0,
    goal: "ENGAGEMENT",
  })),
});

const generateCampaignPlan = async (input: CampaignInput): Promise<CampaignPlanResult> => {
  try {
    const ai = createGenAI();
    const prompt = `
      Act as a Senior Creative Copywriter & Art Director. Create a premium campaign for:
      Name: ${input.name}
      Description: ${input.description}
      Type: ${input.type}
      **CRITICAL RULES**:
      1. WRITE ACTUAL CONTENT in Arabic.
      2. Visual prompts must be ENGLISH and detailed.
      Tasks:
      - 8 social posts with headline, body, visualPrompt.
      - 1 Video Reel Concept as videoConcept.
      Return JSON ONLY.
    `;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: { parts: [{ text: prompt }] },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            posts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  headline: { type: Type.STRING },
                  body: { type: Type.STRING },
                  visualPrompt: { type: Type.STRING },
                },
              },
            },
            videoConcept: { type: Type.STRING },
          },
        },
      },
    });

    if (response.text) {
      const data = extractJson(response.text);
      if (data && Array.isArray(data.posts)) return data as CampaignPlanResult;
    }
    throw new Error("Invalid AI response");
  } catch (error) {
    console.error("Campaign plan generation failed", error);
    return buildCampaignFallback(input);
  }
};

const generateVideoPrompt = async (profile: BrandProfile, userDescription: string): Promise<string> => {
  try {
    const ai = createGenAI();
    const prompt = `
       Act as an AI Video Prompt Engineer.
       Convert this Arabic description to a detailed ENGLISH prompt for 'Google Veo'.
       Input: "${userDescription}"
       Context: ${profile.businessName || "Brand"} (${profile.niche || "Niche"})
       Constraints: no text overlays, cinematic, 4k, Vertical 9:16.
       Output: English prompt only.
     `;
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: { parts: [{ text: prompt }] },
    });
    return response.text?.trim() || `Cinematic video of ${profile.niche || "product"}, no text`;
  } catch (error) {
    console.error("Video prompt generation failed", error);
    return `Cinematic video of ${profile.niche || "product"}, photorealistic, no text overlays, 4k`;
  }
};

const generateVideoAd = async (prompt: string, productImage?: string | null): Promise<string> => {
  const ai = createGenAI();
  const finalPrompt = `${prompt} --no text --no typography --no words --aspect-ratio 9:16`;
  const config: any = { numberOfVideos: 1, resolution: "720p", aspectRatio: "9:16" };

  const requestPayload: any = { model: "veo-3.1-fast-generate-preview", prompt: finalPrompt, config };

  if (productImage && typeof productImage === "string" && productImage.startsWith("data:")) {
    const parsed = parseDataUri(productImage);
    if (parsed) {
      requestPayload.image = { imageBytes: parsed.data, mimeType: parsed.mimeType };
    }
  }

  const apiKey = getApiKey();
  if (!apiKey) throw new Error("API key missing");

  let operation = await ai.models.generateVideos(requestPayload);
  while (!operation.done) {
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    operation = await ai.operations.getVideosOperation({ operation });
  }

  const videoUri = operation.response?.generatedVideos?.[0]?.video?.uri;
  if (!videoUri) throw new Error("Video generation failed");

  const response = await fetch(`${videoUri}&key=${apiKey}`);
  if (!response.ok) throw new Error("Video download failed");
  const buffer = await response.arrayBuffer();
  const contentType = response.headers.get("content-type") || "video/mp4";
  return toDataUrl(buffer, contentType);
};

const regenerateDayContent = async (niche: string, currentDay: PlanDay): Promise<{ title: string; description: string }> => {
  try {
    const ai = createGenAI();
    const prompt = `
      Act as a Social Media Expert.
      Generate a NEW, CREATIVE post idea for Day ${currentDay.day} (${currentDay.type}).
      Niche: ${niche}
      Instruction: Write the actual Arabic content (title + body).
      Output JSON: { "title": "Arabic Headline", "description": "Actual Body Text" }
    `;
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: { parts: [{ text: prompt }] },
      config: {
        responseMimeType: "application/json",
        responseSchema: { type: Type.OBJECT, properties: { title: { type: Type.STRING }, description: { type: Type.STRING } } },
      },
    });
    if (response.text) {
      const data = extractJson(response.text);
      if (data && data.title) return { title: data.title, description: data.description };
    }
    return { title: "محتوى جديد", description: "تابعونا لمعرفة المزيد..." };
  } catch (error) {
    console.error("Day regeneration failed", error);
    return { title: "خطأ", description: "حاول مرة أخرى." };
  }
};

const generateMarketingPlan = async (input: PlanInput) => {
  const isLowBudget = input.monthlyBudget <= 500;
  const carouselDays = isLowBudget ? "Day 15" : "Day 10 and Day 24";

  try {
    const ai = createGenAI();
    const prompt = `
      Act as an Expert Social Media Strategist & Copywriter.
      Create a 30-day plan for "${input.niche}". Budget: $${input.monthlyBudget}.
      CRITICAL CONTENT INSTRUCTIONS:
      1. BE CREATIVE: write the actual tip or question.
      2. CAROUSEL CONTENT: On ${carouselDays}, make content suitable for 4-slide carousel.
      3. Language: Arabic.
      Tasks: strategy summary, audience, 30 post concepts.
      Return JSON ONLY.
    `;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: { parts: [{ text: prompt }] },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            strategySummary: { type: Type.STRING },
            audience: {
              type: Type.OBJECT,
              properties: {
                ageRange: { type: Type.STRING },
                gender: { type: Type.STRING },
                locations: { type: Type.STRING },
                interests: { type: Type.ARRAY, items: { type: Type.STRING } },
                behaviors: { type: Type.ARRAY, items: { type: Type.STRING } },
                demographics: { type: Type.ARRAY, items: { type: Type.STRING } },
                summary: { type: Type.STRING },
              },
            },
            posts: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { title: { type: Type.STRING }, description: { type: Type.STRING }, goal: { type: Type.STRING } } } },
          },
        },
      },
    });

    if (response.text) {
      const rawData = extractJson(response.text);
      if (!rawData) return buildPlanFallback(input, "Parsing Error");

      const schedule: PlanDay[] = [];
      const aiPosts = rawData.posts || [];
      let remainingBudget = input.monthlyBudget;

      for (let day = 1; day <= 30; day++) {
        const isVideoDay = day % 7 === 0;
        let dayType: any = "IMAGE";
        let isActiveDay = false;

        if (isLowBudget) {
          if (day === 15) {
            isActiveDay = true;
            dayType = "CAROUSEL";
          } else if (isVideoDay) {
            isActiveDay = true;
            dayType = "VIDEO";
          } else if (day % 2 !== 0) {
            isActiveDay = true;
            dayType = "IMAGE";
          }
        } else {
          if (day === 10 || day === 24) {
            isActiveDay = true;
            dayType = "CAROUSEL";
          } else if (isVideoDay) {
            isActiveDay = true;
            dayType = "VIDEO";
          } else {
            isActiveDay = true;
            dayType = "IMAGE";
          }
        }

        const postContent = aiPosts[day - 1] || { title: "محتوى إضافي", description: "...", goal: "AWARENESS" };

        if (!isActiveDay) {
          schedule.push({
            day,
            type: "REST",
            title: "استراحة",
            description: "يوم للراحة.",
            budgetAllocation: 0,
            goal: "NONE",
          });
        } else {
          schedule.push({
            day,
            type: dayType,
            title: postContent.title || "فكرة",
            description: postContent.description || "...",
            budgetAllocation: 0,
            goal: postContent.goal || "ENGAGEMENT",
          });
        }
      }

      const activeIndices = schedule.map((d, i) => (d.type !== "REST" ? i : -1)).filter((i) => i !== -1);
      const videoIndices = activeIndices.filter((i) => schedule[i].type === "VIDEO");
      const otherIndices = activeIndices.filter((i) => schedule[i].type !== "VIDEO");

      videoIndices.forEach((idx) => {
        if (remainingBudget >= 70) {
          schedule[idx].budgetAllocation = 70;
          remainingBudget -= 70;
        } else if (remainingBudget >= 30) {
          schedule[idx].budgetAllocation = 30;
          remainingBudget -= 30;
        }
      });

      otherIndices.forEach((idx) => {
        if (remainingBudget >= 30) {
          schedule[idx].budgetAllocation = 30;
          remainingBudget -= 30;
        } else if (remainingBudget >= 20) {
          schedule[idx].budgetAllocation = 20;
          remainingBudget -= 20;
        }
      });

      if (remainingBudget > 0 && activeIndices.length > 0) {
        schedule[activeIndices[0]].budgetAllocation += remainingBudget;
      }

      return {
        totalBudget: input.monthlyBudget,
        strategySummary: rawData.strategySummary || `استراتيجية مبنية على تحقيق ${input.goals.join(" و ")}.`,
        audience: rawData.audience,
        schedule,
      };
    }

    return buildPlanFallback(input, "Empty Response");
  } catch (error) {
    console.error("Marketing plan generation failed", error);
    return buildPlanFallback(input, "خطأ في الاتصال");
  }
};

const generateBusinessNames = async (niche: string) => {
  try {
    const ai = createGenAI();
    const prompt = `Suggest 5 modern business names for "${niche}". Provide names in either Arabic OR English. Return only names separated by commas.`;
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: { parts: [{ text: prompt }] },
    });
    const text = response.text || "";
    return text
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .slice(0, 5);
  } catch (error) {
    console.error("Business names generation failed", error);
    return ["Loop", "Apex", "Nova", "Prime", "Core"];
  }
};

const generateLogo = async (businessName: string, niche: string): Promise<string> => {
  try {
    const ai = createGenAI();
    const response = await ai.models.generateContent({
      model: "gemini-3-pro-image-preview",
      contents: { parts: [{ text: `Logo for ${businessName} (${niche}). Minimalist, modern, vector style, white background. High quality.` }] },
      config: { imageConfig: { aspectRatio: "1:1" } },
    });
    const part = response.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData);
    if (part?.inlineData) return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
    return FALLBACK_LOGO;
  } catch (error) {
    console.error("Logo generation failed", error);
    return FALLBACK_LOGO;
  }
};

const generateAdVisual = async (
  product: string | null,
  logo: string | null,
  concept: AdConcept,
  pos?: { x: number; y: number },
  _instr?: string,
  ratio: "3:4" | "1:1" = "3:4",
) => {
  const ai = createGenAI();
  const parts: any[] = [];
  let textPrompt = "Act as a Professional Graphic Designer. Create a social media image. ";

  if (product) {
    textPrompt += `Subject: Use the provided product image as the core subject. Keep the physical appearance accurate. Place it in a ${concept.visualDescription} setting. `;
    if (product.startsWith("data:")) {
      const parsed = parseDataUri(product);
      if (parsed) parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
    }
  } else {
    textPrompt += `Subject: ${concept.visualDescription}. `;
  }

  if (logo && logo.startsWith("data:")) {
    textPrompt += "Branding: A logo image is provided. Blend it naturally in the scene. ";
    const parsed = parseDataUri(logo);
    if (parsed) parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
  }

  textPrompt += `
    **DESIGN INSTRUCTIONS**:
    1. Composition: Professional, high-end commercial photography.
    2. Text Integration: Include the headline text: "${concept.headline}" artistically.
    3. Style: ${concept.designVibe}. Photorealistic, 4k.
    4. Safety: Strictly follow Islamic values. Modest clothing, no alcohol, no gambling.
  `;

  parts.push({ text: textPrompt });

  const response = await ai.models.generateContent({
    model: "gemini-3-pro-image-preview",
    contents: { parts },
    config: { imageConfig: { aspectRatio: ratio } },
  });

  const part = response.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData);
  if (part?.inlineData) return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
  throw new Error("No image data returned");
};

const respond = (res: any, status: number, body: HandlerResponse) => {
  res.status(status).json(body);
};

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return respond(res, 405, { error: "Method not allowed" });
  }

  if (!getApiKey()) {
    return respond(res, 500, { error: "Server configuration missing" });
  }

  if (isRateLimited(req)) {
    return respond(res, 429, { error: "Too many requests" });
  }

  let body: any = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return respond(res, 400, { error: "Invalid JSON" });
    }
  }

  const action = body?.action;
  const payload = body?.payload || {};

  try {
    switch (action) {
      case "campaignPlan": {
        const input = safeCampaignInput(payload.input);
        const data = await generateCampaignPlan(input);
        return respond(res, 200, { data });
      }
      case "videoPrompt": {
        const profile = {
          businessName: sanitizeText(payload.profile?.businessName, 120),
          productImage: typeof payload.profile?.productImage === "string" ? payload.profile.productImage : null,
          logoImage: typeof payload.profile?.logoImage === "string" ? payload.profile.logoImage : null,
          description: sanitizeText(payload.profile?.description, 400),
          niche: sanitizeText(payload.profile?.niche, 160),
          targetAudience: sanitizeText(payload.profile?.targetAudience, 160),
        } as BrandProfile;
        const desc = sanitizeText(payload.userDescription, 600);
        const data = await generateVideoPrompt(profile, desc);
        return respond(res, 200, { data });
      }
      case "videoAd": {
        const prompt = sanitizeText(payload.prompt, 1500);
        if (!prompt) return respond(res, 400, { error: "Prompt required" });
        const productImage = typeof payload.productImage === "string" ? payload.productImage : null;
        const data = await generateVideoAd(prompt, productImage);
        return respond(res, 200, { data });
      }
      case "regenDay": {
        const niche = sanitizeText(payload.niche, 200);
        const currentDay = safePlanDay(payload.currentDay);
        const data = await regenerateDayContent(niche, currentDay);
        return respond(res, 200, { data });
      }
      case "marketingPlan": {
        const data = await generateMarketingPlan(safePlanInput(payload.input));
        return respond(res, 200, { data });
      }
      case "businessNames": {
        const niche = sanitizeText(payload.niche, 120);
        const data = await generateBusinessNames(niche);
        return respond(res, 200, { data });
      }
      case "logo": {
        const data = await generateLogo(sanitizeText(payload.businessName, 120), sanitizeText(payload.niche, 120));
        return respond(res, 200, { data });
      }
      case "adVisual": {
        const concept = payload.concept as AdConcept;
        const data = await generateAdVisual(
          typeof payload.product === "string" ? payload.product : null,
          typeof payload.logo === "string" ? payload.logo : null,
          {
            id: concept?.id || "concept",
            headline: sanitizeText(concept?.headline, 120),
            primaryText: sanitizeText(concept?.primaryText, 400),
            cta: sanitizeText(concept?.cta, 60),
            visualDescription: sanitizeText(concept?.visualDescription, 400),
            designVibe: sanitizeText(concept?.designVibe, 120),
            colorHex: sanitizeText(concept?.colorHex, 16),
          },
          payload.pos,
          payload.instr,
          payload.ratio,
        );
        return respond(res, 200, { data });
      }
      default:
        return respond(res, 400, { error: "Unknown action" });
    }
  } catch (error) {
    console.error("GenAI handler error", error);
    return respond(res, 500, { error: "Service is currently unavailable" });
  }
}
