export const isObjectUrl = (url: string | undefined): boolean =>
  Boolean(url?.startsWith("blob:"));

export const revokeObjectUrl = (url: string | undefined): void => {
  if (!url || !url.startsWith("blob:")) return;
  if (typeof URL === "undefined" || typeof URL.revokeObjectURL !== "function") {
    return;
  }
  URL.revokeObjectURL(url);
};
