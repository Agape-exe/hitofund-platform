/**
 * Utilidad compartida para escapar texto antes de insertarlo en plantillas HTML.
 * Escapa: &, <, >, " y '.
 *
 * @param {unknown} texto
 * @returns {string}
 */
export function escapeHtml(texto) {
    return String(texto ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
