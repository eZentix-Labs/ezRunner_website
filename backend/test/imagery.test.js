import test from "node:test";
import assert from "node:assert/strict";
import { serve, mockEntries } from "./helpers.js";
import { createAdapterFor } from "../src/adapters/index.js";

// Pictures on cards / category tiles must come from the restaurant's own menu data — never invented.
const withPhotos = (r, o) => {
  const a = createAdapterFor(r, { ...o, stepSeconds: 0 });
  const menu = a.getMenu.bind(a);
  a.getMenu = async (...args) => (await menu(...args)).map((i) => ({ ...i, image: `https://photos.test/${r.slug}/${i._id}.jpg` }));
  return a;
};

test("no menu photos -> no card images and no category image (nothing is made up)", async (t) => {
  const s = await serve(); t.after(s.close);
  const { restaurants, categories } = (await s.call("/api/home")).body;
  assert.ok(restaurants.every((r) => Array.isArray(r.images) && r.images.length === 0));
  assert.ok(categories.length > 0 && categories.every((c) => c.image === null));
});

test("with menu photos: cards carry up to 4 of the restaurant's own dish photos; categories use a dish photo from that category", async (t) => {
  const s = await serve({ adapterFactory: withPhotos }); t.after(s.close);
  const { restaurants, categories, dishes } = (await s.call("/api/home")).body;
  for (const r of restaurants) {
    assert.ok(r.images.length > 0 && r.images.length <= 4);
    assert.ok(r.images.every((u) => u.startsWith(`https://photos.test/${r.slug}/`)), "photos belong to that restaurant");
  }
  for (const c of categories) {
    assert.match(c.image, /^https:\/\/photos\.test\//);
    const dish = dishes.concat((await Promise.all(mockEntries().map(async (e) => (await s.call(`/api/r/${e.slug}/menu`)).body))).flat());
    assert.ok(dish.some((d) => d.category === c.name && d.image === c.image), `category ${c.name} image is one of its own dishes`);
  }
  const one = (await s.call("/api/restaurants/demo-spice")).body.restaurant;
  assert.ok(one.images.length > 0);
});
