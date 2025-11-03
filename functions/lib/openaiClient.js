// functions/lib/openaiClient.js
import { OpenAI } from "openai";

export function getOpenAI() {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    console.warn("OPENAI_API_KEY not set; enrichment will be skipped.");
    return null;
  }
  return new OpenAI({ apiKey: key });
}
