import { expect, test } from "vitest";
import { parseName } from "../src/domains/report/rules.ts";

test.each([
  ["Avatar--hisui-light-1280.png", "Avatar", "", "hisui-light-1280"],
  ["Dialog.請求書を削除--kohaku-dark-390.png", "Dialog", "請求書を削除", "kohaku-dark-390"],
  ["Dialog.確認.v2--dark.webp", "Dialog", "確認.v2", "dark"],
  ["pages/Top--390.png", "pages/Top", "", "390"],
  ["A--b--c.png", "A", "", "b--c"],
])("%s を、コンポーネント・状態・条件に分ける", (name, component, state, condition) => {
  expect(parseName(name)).toMatchObject({ component, state, condition });
});

test.each([
  ["login-page.png", "login-page"],
  ["Dialog.開いた状態.png", "Dialog.開いた状態"],
  ["--dark.png", "--dark"],
])("-- で条件を分けていない %s は、拡張子を除いた名前をそのまま使う", (name, id) => {
  expect(parseName(name)).toEqual({ id, component: id, state: "", condition: "" });
});
