const MAX_PLACES = 12;
const MAX_RECIPES = 8;

const listOf = (group) => (Array.isArray(group) ? group : group?.results) || [];

const thumbOf = (t) =>
  t?.src || t?.original ? { src: t.src, original: t.original } : null;

export const shapePlaces = (group) => {
  const results = listOf(group)
    .slice(0, MAX_PLACES)
    .map((r) => ({
      title: r.title,
      url: r.url || r.provider_url || "",
      kind: r.description || r.category || "",
      address: r.postal_address?.displayAddress || "",
      phone: r.contact?.telephone || "",
      rating: r.rating?.ratingValue
        ? {
            value: r.rating.ratingValue,
            best: r.rating.bestRating || 5,
            count: r.rating.reviewCount || 0,
          }
        : null,
      hours: (r.opening_hours?.current_day || []).map((h) => [
        h.opens,
        h.closes,
      ]),
      thumbnail: thumbOf(r.thumbnail),
      lat: r.coordinates?.lat ?? r.coordinates?.[0] ?? null,
      lng: r.coordinates?.lng ?? r.coordinates?.[1] ?? null,
    }))
    .filter((r) => r.title);
  return results.length ? { results } : null;
};

export const shapeRecipes = (group) => {
  const results = listOf(group)
    .slice(0, MAX_RECIPES)
    .map((r) => ({
      title: r.title,
      url: r.url,
      domain: r.domain || "",
      favicon: r.favicon || "",
      time: r.time || "",
      servings: r.servings || null,
      rating: r.rating?.ratingValue
        ? {
            value: r.rating.ratingValue,
            best: r.rating.bestRating || 5,
            count: r.rating.reviewCount || 0,
          }
        : null,
      thumbnail: thumbOf(r.thumbnail),
    }))
    .filter((r) => r.title && r.url);
  return results.length ? { results } : null;
};
