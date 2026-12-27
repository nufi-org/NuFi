export const saveNutritionReplayArchive = async (
  bytes: Uint8Array,
  fileName: string,
): Promise<string> => {
  const archiveBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(archiveBuffer).set(bytes);
  const url = URL.createObjectURL(
    new Blob([archiveBuffer], { type: "application/zip" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  return fileName;
};
