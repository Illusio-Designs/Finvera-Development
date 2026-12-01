const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Op } = require("sequelize");
const { SocialPost } = require("../src/models");
const { listPosts } = require("../src/controllers/social.controller");

test("the calendar projection includes searchable text and keeps the brand scope", async (t) => {
  const findPosts = t.mock.method(SocialPost, "findAll", async () => []);
  const res = { json() {} };
  const next = (error) => { throw error; };
  const socialScope = new Set(["Demo"]);
  const list = listPosts();

  await list({ query: { fields: "calendar" }, socialScope }, res, next);
  const calendar = findPosts.mock.calls[0].arguments[0];
  assert.deepEqual(calendar.where[Op.and], [{ client: ["Demo"] }]);
  for (const field of ["caption", "keywords", "remarks"]) {
    assert.equal(calendar.attributes.exclude.includes(field), false);
  }
  assert.ok(calendar.attributes.exclude.includes("timeLog"));

  await list({ query: { fields: "card" }, socialScope }, res, next);
  const card = findPosts.mock.calls[1].arguments[0];
  assert.ok(card.attributes.exclude.includes("caption"));
});
