/**
 * Browser tests of the React component on its demo page (demo/react/index.html): every example is used the way
 * a user would use it - mouse, keyboard and the controls which drive the component through its props.
 *
 *   npm run e2e       (or: xx e2e)
 */
import { expect, test, type Locator, type Page } from "@playwright/test";

import { expectActive, parts, watchErrors } from "./helpers.ts";

let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = watchErrors(page);

  await page.goto("/demo/react/index.html");

  await expect(page.locator("#root section")).toHaveCount(5);
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

/**
 * Section of one example: "wrapper" are the tabs result/source of the page, "result" is the panel with the example
 */
function example(page: Page, title: string) {
  const section = page.locator("#root section").filter({ has: page.getByRole("heading", { name: title }) });

  // direct child of the section, or of the flex row when the example has an editor next to it
  const wrapper = section.locator(":scope > [data-vanilla-tabs], :scope > .live > [data-vanilla-tabs]");

  const result = parts(wrapper).panels.nth(0);

  return { section, wrapper, result, tabs: result.locator(":scope > [data-vanilla-tabs]") };
}

test.describe("Basic", () => {
  test("defaultIndex, click, onChange", async ({ page }) => {
    const { result, tabs } = example(page, "Basic");

    await expectActive(tabs, 1);

    await expect(result).toContainText("onChange: not called yet");

    await parts(tabs).buttons.nth(2).click();

    await expectActive(tabs, 2);

    await expect(parts(tabs).panels.nth(2)).toHaveText("label can be any node");

    await expect(result).toContainText("onChange: index 2");
  });

  test("keyboard: arrows with wrapping, Home, End, focus follows and is visible", async ({ page }) => {
    const { result, tabs } = example(page, "Basic");

    const { buttons } = parts(tabs);

    await buttons.nth(1).focus();

    const steps: [string, number][] = [
      ["ArrowRight", 2],
      ["ArrowRight", 0],
      ["ArrowLeft", 2],
      ["Home", 0],
      ["End", 2],
    ];

    for (const [key, index] of steps) {
      await page.keyboard.press(key);

      await expectActive(tabs, index);

      await expect(buttons.nth(index)).toBeFocused();
    }

    expect(await buttons.nth(2).evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");

    await expect(result).toContainText("onChange: index 2");
  });

  test("dispatches the same DOM event as the vanilla version", async ({ page }) => {
    const { tabs } = example(page, "Basic");

    await page.evaluate(() => {
      const store = ((window as unknown as { seen: string[] }).seen = [] as string[]);

      document.addEventListener("vanilla-tabs:change", (e) => {
        const { index, previousIndex, button } = (e as CustomEvent).detail;

        store.push(`${previousIndex}>${index}:${button.textContent}`);
      });
    });

    await parts(tabs).buttons.nth(0).click();

    expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(["1>0:first"]);
  });
});

test.describe("Controlled", () => {
  test("follows the state changed outside, clicks go through onChange", async ({ page }) => {
    const { result, tabs } = example(page, "Controlled - active tab");

    await expectActive(tabs, 0);

    await result.getByRole("button", { name: "next ›" }).click();

    await expectActive(tabs, 1);

    await result.getByRole("button", { name: "‹ previous" }).click();

    await result.getByRole("button", { name: "‹ previous" }).click();

    await expectActive(tabs, 3);

    await result.locator("select").selectOption("2");

    await expectActive(tabs, 2);

    await parts(tabs).buttons.nth(1).click();

    await expectActive(tabs, 1);

    await expect(result).toContainText("state: index = 1 (second)");
  });

  test("the parent can refuse the change: clicks and keys do nothing, the state still works", async ({ page }) => {
    const { result, tabs } = example(page, "Controlled - active tab");

    await result.getByRole("checkbox").check();

    await parts(tabs).buttons.nth(2).click();

    await expectActive(tabs, 0);

    await parts(tabs).buttons.nth(0).focus();

    await page.keyboard.press("ArrowRight");

    await expectActive(tabs, 0);

    await result.getByRole("button", { name: "next ›" }).click();

    await expectActive(tabs, 1);
  });
});

test.describe("onShow", () => {
  test("is called for the initial tab and for every change with measurable panel", async ({ page }) => {
    const { result, tabs } = example(page, "onShow");

    const log = result.locator("pre");

    await expect(log).toHaveText(/^<Tabs onShow> index: 0, button: "first", [1-9]\d*px$/);

    await parts(tabs).buttons.nth(1).click();

    const canvas = result.locator("canvas");

    await expect(canvas).toBeVisible();

    // drawn by <Tab onShow> with the width of visible panel
    expect(await canvas.evaluate((el: HTMLCanvasElement) => el.width)).toBeGreaterThan(100);

    const painted = await canvas.evaluate((el: HTMLCanvasElement) => {
      const { data } = el.getContext("2d")!.getImageData(0, 0, el.width, el.height);

      return data.some((value) => value !== 0);
    });

    expect(painted).toBe(true);

    await parts(tabs).buttons.nth(2).click();

    await expect(result.locator("input")).toBeFocused();

    await expect(log).toContainText('index: 2, button: "focus the input"');

    expect((await log.textContent())!.split("\n")).toHaveLength(3);
  });
});

test.describe("lazy", () => {
  test("lazy tab is rendered on the first visit, the other one from the beginning", async ({ page }) => {
    const { tabs } = example(page, "lazy");

    const { buttons, panels } = parts(tabs);

    await expect(panels.nth(1)).toBeEmpty();

    // not lazy: mounted (and "loaded") although it was never visible
    await expect(panels.nth(2)).toHaveText(/"not lazy" started loading at/);

    await buttons.nth(1).click();

    await expect(panels.nth(1)).toHaveText("loading...");

    await expect(panels.nth(1)).toHaveText(/"lazy" started loading at/);

    const text = await panels.nth(1).textContent();

    await buttons.nth(0).click();

    await buttons.nth(1).click();

    // stays mounted: not loaded again
    await expect(panels.nth(1)).toHaveText(text!);
  });

  test("unmountOnHide tab is rendered only while it is visible", async ({ page }) => {
    const { tabs } = example(page, "lazy");

    const { buttons, panels } = parts(tabs);

    await expect(panels.nth(3)).toBeEmpty();

    await buttons.nth(3).click();

    await expect(panels.nth(3)).toContainText("loading...");

    await expect(panels.nth(3)).toContainText('"unmountOnHide" started loading at');

    await buttons.nth(0).click();

    await expect(panels.nth(3)).toBeEmpty();

    // mounted from scratch
    await buttons.nth(3).click();

    await expect(panels.nth(3)).toContainText("loading...");
  });
});

test.describe("Dynamic", () => {
  async function overflowing(tabs: Locator): Promise<boolean> {
    return tabs.evaluate((el) => el.hasAttribute("data-overflow"));
  }

  test("add and remove tabs, nested tabs keep their own state", async ({ page }) => {
    const { result, tabs } = example(page, "Dynamic");

    const { buttons, panels } = parts(tabs);

    await expect(buttons).toHaveCount(10);

    await result.getByRole("button", { name: "add tab", exact: true }).click();

    await expect(buttons).toHaveCount(11);

    await expect(result.getByRole("slider")).toHaveValue("11");

    await expectActive(tabs, 10);

    const nested = panels.nth(10).locator("[data-vanilla-tabs]");

    await parts(nested).buttons.nth(1).click();

    await expectActive(nested, 1);

    await expectActive(tabs, 10);

    await buttons.nth(0).click();

    await buttons.nth(10).click();

    await expectActive(nested, 1);

    await panels.nth(10).getByRole("button", { name: "remove this tab" }).click();

    await expect(buttons).toHaveCount(10);

    await expectActive(tabs, 9);

    await expect(buttons.nth(9)).toHaveText("tab number 10");
  });

  test("colors: page, all tabs, these tabs, nested tabs - the editor on the right always has the css", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 800 });

    const { section, wrapper, result, tabs } = example(page, "Dynamic");

    const editor = section.locator(".live > aside ace-editor");

    const css = () => editor.evaluate((el) => String((el as HTMLElement & { value?: string }).value ?? "").trim());

    const colors = (root: Locator) =>
      parts(root)
        .panels.nth(0)
        .evaluate((el) => {
          const style = getComputedStyle(el);

          return `${style.backgroundColor} ${style.borderBottomColor}`;
        });

    const body = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

    const nested = tabs.locator("#dynamic-nested-1");

    const other = example(page, "Basic").tabs;

    const none = "rgba(0, 0, 0, 0) rgb(86, 86, 86)";

    const pick = (name: string, value: string) => result.getByLabel(name, { exact: true }).fill(value);

    const unset = (name: string) => result.getByRole("button", { name, exact: true }).click();

    // flexbox: the tabs take most of the space on the left, the editor is on the right
    const left = (await wrapper.boundingBox())!;

    const right = (await section.locator(".live > aside").boundingBox())!;

    expect(left.x + left.width).toBeLessThanOrEqual(right.x);

    expect(left.width).toBeGreaterThan(right.width * 1.5);

    // nothing is set at the start
    const initial = await body();

    // the page has no background of its own
    expect(initial).toBe("rgba(0, 0, 0, 0)");

    await expect.poll(css).toBe("");

    for (const root of [wrapper, tabs, nested, other]) {
      expect(await colors(root)).toBe(none);
    }

    await pick("background of the page", "#0a141e");

    await expect.poll(css).toBe("body {\n  background-color: #0a141e;\n}");

    await expect.poll(body).toBe("rgb(10, 20, 30)");

    expect(await colors(tabs)).toBe(none);

    await pick("all tabs background", "#ff0000");

    await pick("these tabs lines", "#0000ff");

    await pick("nested tabs of tab 1 background", "#00ff00");

    await pick("nested tabs of tab 1 lines", "#ffff00");

    await expect
      .poll(css)
      .toBe(
        [
          "body {\n  background-color: #0a141e;\n}",
          "[data-vanilla-tabs] {\n  --vanilla-tabs-background-color: #ff0000;\n}",
          "#dynamic {\n  --vanilla-tabs-lines-color: #0000ff;\n}",
          "#dynamic-nested-1 {\n  --vanilla-tabs-background-color: #00ff00;\n  --vanilla-tabs-lines-color: #ffff00;\n}",
        ].join("\n\n"),
      );

    // ... and the css is what the page really uses
    await expect.poll(() => colors(other)).toBe("rgb(255, 0, 0) rgb(86, 86, 86)");

    expect(await colors(wrapper)).toBe("rgb(255, 0, 0) rgb(86, 86, 86)");

    expect(await colors(tabs)).toBe("rgb(255, 0, 0) rgb(0, 0, 255)");

    expect(await colors(nested)).toBe("rgb(0, 255, 0) rgb(255, 255, 0)");

    // reset one by one: the css shrinks the same way
    await unset("unset nested tabs of tab 1 lines");

    await unset("unset all tabs background");

    await expect
      .poll(css)
      .toBe(
        [
          "body {\n  background-color: #0a141e;\n}",
          "#dynamic {\n  --vanilla-tabs-lines-color: #0000ff;\n}",
          "#dynamic-nested-1 {\n  --vanilla-tabs-background-color: #00ff00;\n}",
        ].join("\n\n"),
      );

    await expect.poll(() => colors(other)).toBe(none);

    // nested tabs without own lines color follow the tabs they are in
    expect(await colors(nested)).toBe("rgb(0, 255, 0) rgb(0, 0, 255)");

    await unset("reset background of the page");

    await unset("unset these tabs lines");

    // preset of the page background
    await result.getByRole("button", { name: "set antiquewhite" }).click();

    await expect.poll(css).toContain("body {\n  background-color: antiquewhite;\n}");

    await expect.poll(body).toBe("rgb(250, 235, 215)");

    await expect(result.getByLabel("background of the page")).toHaveValue("#faebd7");

    await unset("reset background of the page");

    await expect.poll(css).toBe("#dynamic-nested-1 {\n  --vanilla-tabs-background-color: #00ff00;\n}");

    await expect.poll(body).toBe(initial);

    await unset("unset nested tabs of tab 1 background");

    await expect.poll(css).toBe("");

    for (const root of [wrapper, tabs, nested, other]) {
      expect(await colors(root)).toBe(none);
    }
  });

  test("slider sets the number of tabs live: arrows come and go, 0 and 100 work", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 700 });

    const { result, tabs } = example(page, "Dynamic");

    const { buttons, panels, prev, next } = parts(tabs);

    const range = result.getByRole("slider");

    await expect(range).toHaveValue("10");

    await expect(range).toHaveAttribute("min", "0");

    await expect(range).toHaveAttribute("max", "100");

    await range.fill("3");

    await expect(buttons).toHaveCount(3);

    await expect(result.locator("output")).toHaveText("3");

    await expect.poll(() => overflowing(tabs)).toBe(false);

    await expect(next).toBeHidden();

    await range.fill("25");

    await expect(buttons).toHaveCount(25);

    await expect.poll(() => overflowing(tabs)).toBe(true);

    await expect(prev).toBeDisabled();

    await expect(next).toBeEnabled();

    await next.click();

    await expect(prev).toBeEnabled();

    await expectActive(tabs, 0);

    // new tab is opened by the state: the row scrolls to it
    await result.getByRole("button", { name: "add tab", exact: true }).click();

    await expectActive(tabs, 25);

    await expect(buttons.nth(25)).toBeInViewport({ ratio: 0.98 });

    // active tab removed by the slider: the last remaining one is open
    await range.fill("2");

    await expectActive(tabs, 1);

    await range.fill("0");

    await expect(buttons).toHaveCount(0);

    await expect(panels).toHaveCount(0);

    await range.fill("100");

    await expect(buttons).toHaveCount(100);

    await expectActive(tabs, 0);

    await expect(result.getByRole("button", { name: "add tab", exact: true })).toBeDisabled();
  });
});

test.describe("page", () => {
  test("source of every example is shown in its second tab, loaded on the first visit", async ({ page }) => {
    const { wrapper } = example(page, "Basic");

    await expectActive(wrapper, 0);

    await expect(parts(wrapper).panels.nth(1)).toBeEmpty();

    await parts(wrapper).buttons.nth(1).click();

    await expectActive(wrapper, 1);

    const editor = parts(wrapper).panels.nth(1).locator("ace-editor");

    await expect(editor).toHaveCount(1);

    const source = await editor.evaluate((el) => (el as HTMLInputElement).value ?? el.getAttribute("value"));

    expect(source).toContain('import { Tabs, Tab } from "./Tabs";');

    expect(source).toContain("export default function Basic()");
  });

  test("link to the vanilla demo and back", async ({ page }) => {
    await page.getByRole("link", { name: "vanilla version" }).click();

    await expect(page).toHaveURL(/\/index\.html$/);

    await page.getByRole("link", { name: /React component/ }).click();

    await expect(page).toHaveURL(/\/demo\/react\/index\.html$/);
  });
});
