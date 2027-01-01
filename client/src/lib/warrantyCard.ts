// Warranty cards are stored as data URLs (image or PDF). Browsers will not open a
// data: URL in a new tab, so it goes through a blob URL first.
export async function openWarrantyCard(fileData: string, print = false) {
  const blob = await (await fetch(fileData)).blob();
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank");
  // An image prints by itself; a PDF opens in the browser's viewer, which has its own print button.
  if (print && win && blob.type.startsWith("image/")) win.addEventListener("load", () => win.print());
  // Keep the blob alive: the new tab needs it until it has loaded.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
