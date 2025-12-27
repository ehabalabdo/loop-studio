import React from 'react';

declare global {
  interface ImportMeta {
    env: Record<string, string>;
  }
}

export interface UserProfile {
  name: string;
  avatar: string;
}

// --- APP FLOW TYPES ---

export enum AppStep {
  API_CHECK,          // Step -1: Check for Veo Key
  LANDING,            // Step 0: Welcome Screen (Create Plan)
  STORE,              // Buy Credits
  
  // CAMPAIGN FLOW
  CAMPAIGN_TYPE_SELECT, // Product or Service
  CAMPAIGN_INPUT,       // Uploads & Details
  CAMPAIGN_RESULT,      // Grid of 8 images + Video option

  // SINGLE CONTENT FLOW
  BRAND_INPUT,        // Logo, Product, Description
  PLAN_EXECUTION,     // Execute a specific day (Generate Image)
  
  // MARKETING PLAN STEPS
  MARKETING_PLAN_INPUT, // Input niche, budget, goals
  MARKETING_PLAN_RESULT // View calendar & Audience
}

export interface LogoPosition {
  x: number; // percentage 0-100
  y: number; // percentage 0-100
}

export interface BrandProfile {
  businessName?: string;
  productImage: string | null;
  logoImage: string | null;
  description: string;
  niche: string;
  targetAudience: string;
}

// CAMPAIGN INTERFACES
export interface CampaignInput {
  type: 'PRODUCT' | 'SERVICE';
  name: string; // Company or Product Name
  logo: string | null;
  description: string;
  productImages: string[]; // Array of base64 strings (up to 8)
  serviceType?: string; // For Service mode
}

export interface CampaignPost {
  headline: string;
  body: string;
  visualPrompt: string; // English prompt for AI
  imageUrl: string;
}

export interface CampaignResult {
  posts: CampaignPost[]; // Array of 8 posts (Text + Image)
  videoConcept: string;  // Text description for the video
  videoUrl: string | null;
}

export interface AdConcept {
  id: string;
  headline: string;
  primaryText: string;
  cta: string;
  visualDescription: string;
  designVibe: string;
  colorHex: string;
}

// --- MARKETING PLAN TYPES ---

export interface PlanDay {
  day: number;
  type: 'IMAGE' | 'VIDEO' | 'CAROUSEL' | 'STORY' | 'REEL' | 'REST' | 'COMMUNITY' | 'IDEA';
  title: string;
  description: string;
  budgetAllocation: number; // 0 if organic, >=5 if paid
  goal: string; // Sales, Engagement, Awareness
  generatedImage?: string; // URL of the generated image for this day (Single)
  generatedImages?: string[]; // URLs for Carousel (Atomic Unit)
  generatedVideo?: string; // URL of the generated video for this day
}

export interface AudiencePersona {
  ageRange: string;
  gender: string;
  locations: string;
  interests: string[];
  behaviors: string[];
  demographics: string[];
  summary: string;
}

export interface MarketingPlan {
  totalBudget: number;
  strategySummary: string;
  audience: AudiencePersona;
  schedule: PlanDay[];
}

export interface PlanInput {
  niche: string;
  monthlyBudget: number;
  goals: string[];
}

// --- META / FACEBOOK TYPES ---

export interface BusinessPortfolio {
  id: string;
  name: string;
  verificationStatus: 'verified' | 'unverified';
}

export interface MetaAsset {
  id: string;
  name: string;
  type: 'page' | 'instagram' | 'ad_account';
  accessToken?: string;
}

export interface CampaignSettings {
  objective: 'TRAFFIC' | 'ENGAGEMENT' | 'AWARENESS' | 'SALES';
  budgetType: 'DAILY' | 'LIFETIME';
  budgetAmount: number;
  startDate: string; // ISO String
}

export interface AdCampaign {
  objective: string;
  audience: string;
  location: string;
  budget: number;
  duration: number;
}

export interface GeneratedContent {
  facebookCaption: string;
  imageUrl?: string;
}