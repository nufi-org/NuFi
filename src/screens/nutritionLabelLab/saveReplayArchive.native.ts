import { File, Paths } from "expo-file-system";

export const saveNutritionReplayArchive = async (
  bytes: Uint8Array,
  fileName: string,
): Promise<string> => {
  const file = new File(Paths.document, fileName);
  await file.write(bytes);
  return file.uri;
};
