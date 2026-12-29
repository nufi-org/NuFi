export type BodyFatSiteKey = "neck" | "waist" | "hip";

export interface BodyFatSiteInfo {
  key: BodyFatSiteKey;
  label: string;
  avg: number | null;
  visible: boolean;
}
