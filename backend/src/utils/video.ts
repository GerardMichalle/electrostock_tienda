/**
 * Convierte un enlace normal de YouTube o Vimeo (el que se copia del navegador
 * o del botón "Compartir") al formato que se puede mostrar dentro de la tienda.
 * Devuelve null si no es de esos sitios.
 */
export function toEmbedUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, "");
  const path = url.pathname;

  let youtubeId: string | null | undefined;
  if (host === "youtu.be") {
    youtubeId = path.split("/")[1];
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    youtubeId =
      path === "/watch"
        ? url.searchParams.get("v")
        : /^\/(?:embed|shorts|live)\/([^/]+)/.exec(path)?.[1];
  }
  if (youtubeId && /^[\w-]{5,20}$/.test(youtubeId)) {
    return `https://www.youtube.com/embed/${youtubeId}`;
  }

  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const match = /^\/(?:video\/)?(\d+)(?:\/([\da-f]+))?\/?$/i.exec(path);
    if (match) {
      const hash = match[2] ?? url.searchParams.get("h"); // videos no listados
      const query = hash && /^[\da-f]+$/i.test(hash) ? `?h=${hash}` : "";
      return `https://player.vimeo.com/video/${match[1]}${query}`;
    }
  }
  return null;
}
