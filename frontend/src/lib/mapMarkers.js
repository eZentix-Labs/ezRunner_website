// Marker artwork as inline SVG (no external assets, nothing fabricated: marker positions are always real data).
const svg = (body, w = 40, h = 48) => ({ url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`, w, h });
export const ICONS = {
  restaurant: svg('<path d="M20 46C20 46 4 28 4 18a16 16 0 0 1 32 0c0 10-16 28-16 28z" fill="#E8472A" stroke="#fff" stroke-width="2.5"/><text x="20" y="25" font-size="15" text-anchor="middle">🍽️</text>'),
  customer: svg('<path d="M20 46C20 46 4 28 4 18a16 16 0 0 1 32 0c0 10-16 28-16 28z" fill="#14804A" stroke="#fff" stroke-width="2.5"/><text x="20" y="25" font-size="15" text-anchor="middle">🏠</text>'),
  rider: svg('<circle cx="22" cy="22" r="19" fill="#1B4FD8" stroke="#fff" stroke-width="3"/><text x="22" y="29" font-size="20" text-anchor="middle">🛵</text>', 44, 44),
};
export const toMapIcon = (maps, key) => { const i = ICONS[key]; return { url: i.url, scaledSize: new maps.Size(i.w, i.h), anchor: new maps.Point(i.w / 2, key === "rider" ? i.h / 2 : i.h) }; };
