import {
  deepStrictEqual,
  doesNotMatch,
  match,
  ok,
  strictEqual,
} from "node:assert/strict";
import { test } from "node:test";
import { setupMessage } from "../src/setup.ts";

for (const zh of [true, false]) {
  const locale = zh ? "zh" : "en";

  test(`${locale}: enabled backups need no instructions`, () => {
    strictEqual(setupMessage(true, zh), null);
  });

  for (const enabled of [false, null]) {
    test(`${locale}: ${enabled === false ? "disabled" : "unknown"} backup setting`, () => {
      const text = setupMessage(enabled, zh);
      ok(text);
      if (enabled === null) {
        match(text, /\/Applications\/Skim\.app/);
        match(
          text,
          zh ? /无法确认.*检查.*安装/ : /Could not verify.*Check.*install/,
        );
        doesNotMatch(text, /尚未开启|turned off/);
      } else {
        match(text, zh ? /尚未开启/ : /turned off/);
        doesNotMatch(text, /\/Applications\/Skim\.app/);
      }
      if (zh) {
        match(
          text,
          /Skim → 设置….*偏好设置….*→ 一般.*自动保存 Skim 笔记的备份/,
        );
        match(text, /照常保存.*自动检测 \.skim/);
        match(text, /不会代你修改设置.*关闭此提示/);
      } else {
        match(
          text,
          /Skim → Settings….*Preferences….*→ General.*Automatically save Skim notes backups/,
        );
        match(text, /Save as usual.*automatically detect the \.skim/);
        match(text, /settings unchanged.*Dismissing/);
      }
    });
  }
}

for (const [index, enabled] of [false, null].entries()) {
  test(`startup ${index}: show once across reentrant and later calls`, async () => {
    // A distinct module instance simulates a fresh plugin startup.
    const { promptSetup }: typeof import("../src/setup.ts") = await import(
      `../src/setup.ts?startup=${index}`
    );
    const zh = index === 0;
    const messages: string[] = [];
    const record = (msg: string) => {
      messages.push(msg);
    };
    promptSetup(true, zh, record);
    deepStrictEqual(messages, []);

    promptSetup(enabled, zh, (msg) => {
      record(msg);
      promptSetup(enabled, zh, record);
    });
    promptSetup(enabled === false ? null : false, !zh, record);
    deepStrictEqual(messages, [setupMessage(enabled, zh)]);
  });
}
