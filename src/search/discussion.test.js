import { expect, test } from "bun:test";
import {
  avatarUrl,
  pickReply,
  threadStats,
} from "../../public/assets/discussion.js";

test("keeps a real reply", () => {
  expect(pickReply("which pizza?", "Forno d'Oro")).toBe("Forno d'Oro");
  expect(pickReply("", "Forno d'Oro")).toBe("Forno d'Oro");
});

test("drops replies that repeat the post or come from a bot", () => {
  const post = `Lisbon might not be the first city that comes to mind when you think about pizza, but ${"x".repeat(50)}`;
  expect(pickReply(post, `${post.slice(0, 90)}…`)).toBe("");
  expect(pickReply("best switch?", "I am a bot, beep boop")).toBe("");
  expect(
    pickReply("", "products MUST use the Promotional flair, with disclosure"),
  ).toBe("");
  expect(pickReply("hi", "")).toBe("");
});

test("formats votes and replies", () => {
  expect(
    threadStats({ num_votes: 1, num_answers: 1 }).map((s) => s.label),
  ).toEqual(["1 vote", "1 reply"]);
  expect(threadStats({ num_votes: 12400, num_answers: 0 })).toEqual([
    { kind: "votes", text: "12.4K", label: "12.4K votes" },
  ]);
  expect(threadStats()).toEqual([]);
});

test("gives both people in a thread stable, different avatars", () => {
  for (let i = 0; i < 200; i++) {
    const url = `https://www.reddit.com/r/rust/comments/${i}/x/`;
    const asker = decodeURIComponent(avatarUrl(url, "asker"));
    expect(asker).toMatch(/avatar_default_[0-7]\.png/);
    expect(avatarUrl(url, "asker")).toBe(avatarUrl(url, "asker"));
    expect(avatarUrl(url, "answerer")).not.toBe(avatarUrl(url, "asker"));
  }
  expect(avatarUrl("https://stackoverflow.com/q/1", "asker")).toContain(
    "gravatar.com",
  );
});
