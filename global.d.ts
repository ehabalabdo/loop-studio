/// <reference types="node" />

declare module "@google/genai" {
  export class GoogleGenAI {
    constructor(options: { apiKey: string });
    models: any;
    operations: any;
  }
  export const Type: any;
}

declare global {
  interface Window {
    aistudio?: {
      hasSelectedApiKey?: () => Promise<boolean>;
      openSelectKey?: () => Promise<void>;
    };
  }
}

export {};
