import { readFile } from "node:fs/promises";
import path from "node:path";
import { LEGAL_TOKENS, LEGAL_UPDATED, LEGAL_VERSIONS, type LegalDocument } from "@campus/shared/legal";
import { SUPPORT_EMAIL } from "./site";

const DOC_TITLES: Record<LegalDocument, string> = {
  privacy: "Privacy Policy",
  terms: "Terms of Service",
  guidelines: "Community Guidelines",
};

/** Reads the shared legal markdown from apps/student/content/legal so there is one source of truth. */
export async function loadLegalDocument(doc: LegalDocument) {
  const file = path.resolve(process.cwd(), "..", "student", "content", "legal", `${doc}.md`);
  const raw = await readFile(file, "utf8");
  const tokens: Record<string, string> = {
    OPERATOR: LEGAL_TOKENS.OPERATOR.startsWith("[") ? "Kupeed" : LEGAL_TOKENS.OPERATOR,
    SUPPORT_EMAIL: SUPPORT_EMAIL || LEGAL_TOKENS.SUPPORT_EMAIL,
  };
  const source = raw
    .replace(/\{\{(\w+)\}\}/g, (whole, key: string) => (key in tokens ? tokens[key] : whole))
    .replaceAll("](/chat-privacy)", "](/safety#chat-privacy)");
  const date = new Date(`${LEGAL_UPDATED[doc]}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return {
    title: DOC_TITLES[doc],
    version: LEGAL_VERSIONS[doc],
    updated: date,
    source,
  };
}
