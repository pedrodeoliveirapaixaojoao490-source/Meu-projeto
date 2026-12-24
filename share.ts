/** Copia um texto, com plano B para navegadores que bloqueiam a área de transferência. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const t = document.createElement("textarea");
    t.value = text;
    t.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(t);
    t.select();
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  }
}

/** Abre o compartilhamento do Android (WhatsApp e afins); sem ele, copia o link. */
export async function shareLink(title: string, text: string, url: string): Promise<"enviado" | "copiado" | "nada"> {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return "enviado";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "nada";
    }
  }
  return (await copyText(`${text}\n${url}`)) ? "copiado" : "nada";
}
