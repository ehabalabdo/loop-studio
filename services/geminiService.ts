import { BrandProfile, AdConcept, LogoPosition, MarketingPlan, PlanDay, CampaignInput, PlanInput } from "../types";
import * as fflate from "fflate";

type CampaignPlanResult = {
    posts: { headline: string; body: string; visualPrompt: string }[];
    videoConcept: string;
};

const FALLBACK_LOGO = "https://placehold.co/500x500/EEE/31343C?text=Loop+Logo&font=montserrat";
const API_BASE = typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL ? import.meta.env.VITE_API_BASE_URL : "";

const buildApiUrl = (path: string) => {
    const base = API_BASE ? API_BASE.replace(/\/$/, "") : "";
    return `${base}${path}`;
};

const callGenAI = async <T>(action: string, payload: Record<string, unknown>): Promise<T> => {
    const url = buildApiUrl("/api/genai");
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, payload }),
    });

    let data: any = {};
    try {
        data = await response.json();
    } catch {
        data = {};
    }

    if (!response.ok || data.error) {
        throw new Error(data.error || "GENAI_REQUEST_FAILED");
    }

    return data.data as T;
};

const buildCampaignFallback = (input: CampaignInput): CampaignPlanResult => ({
    posts: Array(8)
        .fill(null)
        .map(() => ({
            headline: input.name,
            body: `اكتشف التميز مع ${input.name}. جودة لا تضاهى.`,
            visualPrompt: `Professional product shot of ${input.name}, cinematic lighting, 8k resolution.`,
        })),
    videoConcept: `Cinematic showcase of ${input.name}`,
});

const buildPlanFallback = (input: PlanInput, reason: string): MarketingPlan => ({
    totalBudget: input.monthlyBudget,
    strategySummary: `تم إنشاء الخطة تلقائياً (${reason}).`,
    audience: {
        ageRange: "25-45",
        gender: "الجميع",
        locations: "الأردن",
        interests: [input.niche],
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

// --- UTILITIES ---

export const downloadAsZip = (images: string[], filename: string) => {
    const data: fflate.AsyncZippable = {};

    images.forEach((img, index) => {
        const matches = img.match(/^data:image\/([a-z]+);base64,(.+)$/);
        if (matches) {
            const ext = matches[1];
            const content = matches[2];
            const binary = Uint8Array.from(atob(content), (c) => c.charCodeAt(0));
            data[`slide-${index + 1}.${ext}`] = binary;
        }
    });

    fflate.zip(data, (err, dat) => {
        if (err) {
            console.error(err);
            return;
        }
        const zipped = dat instanceof Uint8Array ? dat : new Uint8Array(dat);
        const blob = new Blob([zipped.buffer as ArrayBuffer], { type: "application/zip" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
        URL.revokeObjectURL(url);
    });
};

// --- AI OPERATIONS (proxied via backend) ---

export const generateCampaignPlan = async (input: CampaignInput): Promise<CampaignPlanResult> => {
    try {
        return await callGenAI<CampaignPlanResult>("campaignPlan", { input });
    } catch (error) {
        console.error("Plan Gen Error", error);
        return buildCampaignFallback(input);
    }
};

export const generateVideoPrompt = async (profile: BrandProfile, userDescription: string): Promise<string> => {
    try {
        return await callGenAI<string>("videoPrompt", { profile, userDescription });
    } catch (error) {
        console.error("Video prompt failed", error);
        return `Cinematic video of ${profile.niche}, photorealistic, no text overlays, 4k`;
    }
};

export const generateVideoAd = async (prompt: string, productImage?: string | null): Promise<string> => {
    try {
        return await callGenAI<string>("videoAd", { prompt, productImage });
    } catch (error) {
        console.error("Video generation failed", error);
        throw error;
    }
};

export const regenerateDayContent = async (
    niche: string,
    currentDay: PlanDay,
): Promise<{ title: string; description: string }> => {
    try {
        return await callGenAI("regenDay", { niche, currentDay });
    } catch (error) {
        console.error("Day regen failed", error);
        return { title: "خطأ", description: "حاول مرة أخرى." };
    }
};

export const generateMarketingPlan = async (input: PlanInput): Promise<MarketingPlan> => {
    try {
        return await callGenAI<MarketingPlan>("marketingPlan", { input });
    } catch (error) {
        console.error("Plan Error", error);
        return buildPlanFallback(input, "خطأ في الاتصال");
    }
};

export const generateBusinessNames = async (niche: string) => {
    try {
        return await callGenAI<string[]>("businessNames", { niche });
    } catch (error) {
        console.error("Name generation failed", error);
        return ["Loop", "Apex", "Nova", "Prime", "Core"];
    }
};

export const generateLogo = async (businessName: string, niche: string): Promise<string> => {
    try {
        return await callGenAI<string>("logo", { businessName, niche });
    } catch (error) {
        console.error("Logo generation failed", error);
        return FALLBACK_LOGO;
    }
};

export const generateAdVisual = async (
    product: string | null,
    logo: string | null,
    concept: AdConcept,
    pos?: LogoPosition,
    instr?: string,
    ratio: "3:4" | "1:1" = "3:4",
) => {
    try {
        return await callGenAI<string>("adVisual", { product, logo, concept, pos, instr, ratio });
    } catch (error) {
        console.error("Ad Visual Gen Error", error);
        throw error;
    }
};