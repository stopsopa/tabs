/**
 * Browser tests of the vanilla library on the real demo page (index.html) and on pages from e2e/fixtures/:
 * interaction through the UI (mouse, keyboard) and through the api (window.vanillaTabs).
 *
 *   npm run e2e       (or: xx e2e)
 */
import { expect, test, type Locator, type Page } from "@playwright/test";

import { expectActive, parts, watchErrors } from "./helpers.ts";

let errors: string[];

test.beforeEach(({ page }) => {
  errors = watchErrors(page);
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function open(page: Page, url = "/index.html") {
  await page.goto(url);

  await page.waitForFunction(() => typeof window.vanillaTabs?.autoenableUnbind === "function");
}

test.describe("index.html - mouse", () => {
  test("initial tabs: first one, or the one with class active", async ({ page }) => {
    await open(page);

    const main = page.locator("body > [data-vanilla-tabs]").first();

    await expectActive(main, 0);

    await parts(main).buttons.nth(3).click();

    await expectActive(main, 3);

    // nested tabs with <span class="active">javascript</span>
    await expectActive(parts(main).panels.nth(3).locator("[data-vanilla-tabs]"), 1);
  });

  test("click switches tabs, nested tabs don't switch the outer ones", async ({ page }) => {
    await open(page);

    const main = page.locator("body > [data-vanilla-tabs]").first();

    await parts(main).buttons.nth(3).click();

    const nested = parts(main).panels.nth(3).locator("[data-vanilla-tabs]");

    await parts(nested).buttons.nth(2).click();

    await expectActive(nested, 2);

    await expectActive(main, 3);

    await expect(parts(nested).panels.nth(2)).toContainText("my stuff for tab 3");
  });

  test("click on an element nested in a button, and on a <button> used as a tab", async ({ page }) => {
    await open(page);

    const root = page.locator("#guard-demo");

    await parts(root).buttons.nth(2).locator("b").click();

    await expectActive(root, 2);
  });

  test("<a>, <span> and <button> all work as tab buttons and look the same; <a> doesn't navigate", async ({ page }) => {
    await open(page);

    const url = page.url();

    const root = page.locator("[data-vanilla-tabs]").first();

    const { buttons } = parts(root);

    const link = root.locator(':scope > [data-buttons] > a[href="javascript:;"]');

    await expect(link).toHaveAttribute("role", "tab");

    await link.click();

    await expect(link).toHaveClass(/active/);

    expect(page.url()).toBe(url);

    // keyboard on a link: Enter opens the focused one
    await buttons.nth(0).click();

    await link.focus();

    await page.keyboard.press("Enter");

    await expect(link).toHaveClass(/active/);

    expect(page.url()).toBe(url);

    // the same look whatever the tag is (inactive ones compared)
    await buttons.nth(0).click();

    const look = (locator: Locator) =>
      locator.evaluate((el) => {
        const s = getComputedStyle(el);

        return [s.color, s.textDecorationLine, s.fontSize, s.fontFamily, s.padding, s.borderBottomWidth, s.height].join(
          "|",
        );
      });

    const guard = parts(page.locator("#guard-demo")).buttons;

    await page.mouse.move(0, 0);

    expect(await look(link)).toBe(await look(guard.nth(1)));

    expect(await look(guard.nth(2))).toBe(await look(guard.nth(1)));
  });

  test("events: every time, only once, previousIndex", async ({ page }) => {
    await open(page);

    const root = page.locator("#events-demo");

    const log = page.locator("#events-log");

    // the listener was registered before the library was loaded: initial tab is reported
    await expect(log).toHaveText(/^vanilla-tabs:change index: 0, previousIndex: -1, button: "first"\s*$/);

    await parts(root).buttons.nth(1).click();

    await parts(root).buttons.nth(2).click();

    const lazy = await page.locator("#lazy").textContent();

    expect(lazy).toContain("loaded only once at");

    await parts(root).buttons.nth(1).click();

    await parts(root).buttons.nth(1).click(); // already active: no event

    await parts(root).buttons.nth(2).click();

    await expect(page.locator("#stats b")).toHaveText("2");

    await expect(page.locator("#lazy")).toHaveText(lazy!);

    expect((await log.textContent())!.trim().split("\n")).toHaveLength(5);

    await expect(log).toContainText('index: 2, previousIndex: 1, button: "lazy (only once)"');
  });

  test("tabs created later work without any call, tabs added to existing ones too", async ({ page }) => {
    await open(page);

    await page.locator("#created > button.create").click();

    const created = page.locator("#created > .spacer > [data-vanilla-tabs]").last();

    await expectActive(created, 1);

    await parts(created).buttons.nth(2).click();

    await expectActive(created, 2);

    await created.locator(".add_tab").click();

    await expect(parts(created).buttons).toHaveCount(4);

    await expect(parts(created).buttons.nth(3)).toHaveAttribute("role", "tab");

    await parts(created).buttons.nth(3).click();

    await expectActive(created, 3);

    await expect(parts(created).panels.nth(3)).toHaveText("content 1");
  });
});

test.describe("index.html - keyboard", () => {
  test("arrows, Home, End, Enter, Space; focus follows", async ({ page }) => {
    await open(page);

    const root = page.locator("#guard-demo");

    const { buttons } = parts(root);

    await buttons.nth(0).focus();

    const steps: [string, number][] = [
      ["ArrowRight", 1],
      ["ArrowRight", 2],
      ["ArrowRight", 0],
      ["ArrowLeft", 2],
      ["Home", 0],
      ["End", 2],
    ];

    for (const [key, index] of steps) {
      await page.keyboard.press(key);

      await expectActive(root, index);

      await expect(buttons.nth(index)).toBeFocused();
    }

    await page.evaluate(() => (document.querySelector("#guard-demo > [data-buttons] > *") as HTMLElement).focus());

    await page.keyboard.press("Enter");

    await expectActive(root, 0);

    await buttons.nth(1).focus();

    await page.keyboard.press("Space");

    await expectActive(root, 1);
  });

  test("Tab key enters the row on active button only and leaves it with the next press", async ({ page }) => {
    await open(page);

    const root = page.locator("#guard-demo");

    await page.locator(".go").last().focus();

    await page.keyboard.press("Tab");

    await expect(parts(root).buttons.nth(0)).toBeFocused();

    await page.keyboard.press("Tab");

    // not another button, not an arrow
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest("#guard-demo")))).toBe(false);
  });

  test("keyboard focus is visible, focus after a mouse click is not", async ({ page }) => {
    await open(page);

    const { buttons } = parts(page.locator("#guard-demo"));

    const outline = (index: number) => buttons.nth(index).evaluate((el) => getComputedStyle(el).outlineStyle);

    await buttons.nth(1).click();

    expect(await outline(1)).toBe("none");

    await page.keyboard.press("ArrowLeft");

    await expect(buttons.nth(0)).toBeFocused();

    expect(await outline(0)).toBe("solid");
  });
});

test.describe("index.html - vanilla-tabs:before-change", () => {
  test("stops changes made by the user (mouse and keyboard), not the ones made from code", async ({ page }) => {
    await open(page);

    const root = page.locator("#guard-demo");

    const { buttons } = parts(root);

    await page.locator("#guard").check();

    await buttons.nth(1).click();

    await expectActive(root, 0);

    await buttons.nth(0).focus();

    await page.keyboard.press("ArrowRight");

    await expectActive(root, 0);

    await expect(buttons.nth(0)).toBeFocused();

    await page.locator('.go[data-index="2"]').click();

    await expectActive(root, 2);

    await page.locator("#guard").uncheck();

    await buttons.nth(1).click();

    await expectActive(root, 1);
  });
});

test.describe("index.html - api (window.vanillaTabs)", () => {
  test("activeByIndex(), activeByButtonElement(), on(), errors", async ({ page }) => {
    await open(page);

    const root = page.locator("#guard-demo");

    const result = await page.evaluate(() => {
      const element = document.querySelector<HTMLElement>("#guard-demo")!;

      const calls: string[] = [];

      const unbind = window.vanillaTabs.on(element, ({ index, previousIndex, tab }) => {
        calls.push(`${previousIndex}>${index}:${getComputedStyle(tab).display}`);
      });

      window.vanillaTabs.activeByIndex(element, 2);

      window.vanillaTabs.activeByIndex(element, 2);

      window.vanillaTabs.activeByButtonElement(element, element.querySelector(":scope > [data-buttons] > *")!);

      unbind();

      window.vanillaTabs.activeByIndex(element, 1);

      const errors: string[] = [];

      [
        () => window.vanillaTabs.activeByIndex(element, 3),
        () => window.vanillaTabs.activeByButtonElement(element, document.body),
      ].forEach((fn) => {
        try {
          fn();
        } catch (e) {
          errors.push(String(e));
        }
      });

      return { calls, errors, id: element.getAttribute("data-vanilla-tab-id") };
    });

    expect(result.calls).toEqual(["0>2:block", "2>0:block"]);

    expect(result.errors).toHaveLength(2);

    expect(result.errors[0]).toContain("zeroIndex 3 is not an integer from 0 to 2");

    expect(result.errors[1]).toContain("target is not a button");

    expect(result.id).toMatch(/^vanilla-tabs-\d+$/);

    // wrong calls changed nothing
    await expectActive(root, 1);
  });

  test("bind() / unbind / bind() again, destroy(), manual mode with active({ root })", async ({ page }) => {
    await open(page);

    const root = page.locator("#guard-demo");

    const { buttons } = parts(root);

    await page.evaluate(() => window.vanillaTabs.destroy());

    await buttons.nth(1).click();

    await expectActive(root, 0);

    // tabs created now are not picked up: nothing watches the page
    await page.evaluate(() => {
      const wrapper = document.createElement("section");

      wrapper.id = "manual";

      wrapper.innerHTML = `
        <div data-vanilla-tabs>
          <div data-buttons><span>a</span><span class="active">b</span></div>
          <div data-tabs><div>A</div><div>B</div></div>
        </div>`;

      document.body.appendChild(wrapper);
    });

    const manual = page.locator("#manual > [data-vanilla-tabs]");

    await expect(parts(manual).panels.nth(1)).toBeHidden();

    const ids = await page.evaluate(() => window.vanillaTabs.active({ root: document.querySelector("#manual")! }));

    expect(ids).toHaveLength(1);

    await expectActive(manual, 1);

    const same = await page.evaluate(() => {
      const unbind = window.vanillaTabs.bind();

      const again = window.vanillaTabs.bind();

      unbind();

      (window as unknown as { rebound: () => void }).rebound = window.vanillaTabs.bind();

      return unbind === again;
    });

    expect(same).toBe(true);

    await parts(manual).buttons.nth(0).click();

    await expectActive(manual, 0);

    await buttons.nth(1).click();

    await expectActive(root, 1);

    await page.evaluate(() => (window as unknown as { rebound: () => void }).rebound());

    await buttons.nth(2).click();

    await expectActive(root, 1);
  });
});

test.describe("index.html - overflow arrows", () => {
  test("show up when buttons don't fit, scroll the row, follow active tab, hide when there is room", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 800, height: 700 });

    await open(page);

    const root = page.locator("#overflow-demo");

    const { buttons, prev, next } = parts(root);

    const scrollLeft = () => root.locator(":scope > [data-buttons]").evaluate((el) => el.scrollLeft);

    await expect(root).toHaveAttribute("data-overflow", "");

    await expect(prev).toBeVisible();

    await expect(prev).toBeDisabled();

    await expect(next).toBeEnabled();

    // tabs which fit don't have arrows
    await expect(parts(page.locator("#guard-demo")).next).toBeHidden();

    await next.click();

    await expect.poll(scrollLeft).toBeGreaterThan(100);

    await expect(prev).toBeEnabled();

    await expectActive(root, 0);

    await prev.click();

    await expect.poll(scrollLeft).toBe(0);

    await expect(prev).toBeDisabled();

    // from code: the row is scrolled to show active button
    await page.evaluate(() => window.vanillaTabs.activeByIndex(document.querySelector("#overflow-demo")!, 9));

    await expectActive(root, 9);

    await expect(buttons.nth(9)).toBeInViewport({ ratio: 0.98 });

    await expect(next).toBeDisabled();

    // keyboard: the row follows
    await buttons.nth(9).focus();

    await page.keyboard.press("Home");

    await expectActive(root, 0);

    await expect(buttons.nth(0)).toBeInViewport({ ratio: 0.98 });

    await expect.poll(scrollLeft).toBe(0);

    await page.setViewportSize({ width: 4500, height: 700 });

    await expect(root).not.toHaveAttribute("data-overflow", "");

    await expect(next).toBeHidden();
  });

  test("slider of the demo adds and removes tabs, arrows come and go", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 700 });

    await open(page);

    const root = page.locator("#overflow-demo");

    const { buttons, panels, next } = parts(root);

    const range = page.locator("#overflow-count");

    await expect(buttons).toHaveCount(10);

    await expect(root).toHaveAttribute("data-overflow", "");

    await range.fill("3");

    await expect(buttons).toHaveCount(3);

    await expect(panels).toHaveCount(3);

    await expect(page.locator("#overflow-count-value")).toHaveText("3");

    await expect(root).not.toHaveAttribute("data-overflow", "");

    await expect(next).toBeHidden();

    await range.fill("45");

    await expect(buttons).toHaveCount(45);

    await expect(root).toHaveAttribute("data-overflow", "");

    await expect(next).toBeEnabled();

    // tabs made by the slider are ordinary tabs
    await buttons.nth(44).click();

    await expectActive(root, 44);

    await expect(panels.nth(44)).toHaveText("content 45");

    // active tab removed: the first one takes over
    await range.fill("2");

    await expectActive(root, 0);

    await expect(root).not.toHaveAttribute("data-overflow", "");

    // down to nothing and back
    await expect(range).toHaveAttribute("min", "0");

    await range.fill("0");

    await expect(buttons).toHaveCount(0);

    await expect(panels).toHaveCount(0);

    await range.fill("4");

    await expect(buttons).toHaveCount(4);

    await expectActive(root, 0);
  });

  test("the row of buttons moves with animation: arrows, keyboard, api; can be switched off", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 700 });

    await open(page);

    /**
     * Runs given action in the page and returns every different scroll position seen in the following frames
     */
    const positions = (action: "next" | "prev" | "api" | "key") =>
      page.evaluate(
        (action) =>
          new Promise<number[]>((resolve) => {
            const root = document.querySelector<HTMLElement>("#overflow-demo")!;

            const row = root.querySelector<HTMLElement>(":scope > [data-buttons]")!;

            const seen = [Math.round(row.scrollLeft)];

            if (action === "api") {
              window.vanillaTabs.activeByIndex(root, 9);
            } else if (action === "key") {
              const active = row.querySelector<HTMLElement>(":scope > .active")!;

              active.focus();

              active.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true }));
            } else {
              root.querySelector<HTMLElement>(`:scope > [data-vanilla-tabs-nav="${action}"]`)!.click();
            }

            const start = performance.now();

            (function frame() {
              const value = Math.round(row.scrollLeft);

              if (value !== seen[seen.length - 1]) {
                seen.push(value);
              }

              if (performance.now() - start < 700) {
                requestAnimationFrame(frame);
              } else {
                resolve(seen);
              }
            })();
          }),
        action,
      );

    const expectAnimated = (seen: number[], direction: 1 | -1) => {
      // many steps, all in one direction
      expect(seen.length).toBeGreaterThan(5);

      seen.slice(1).forEach((value, i) => expect(Math.sign(value - seen[i]), seen.join(" ")).toBe(direction));
    };

    const next = await positions("next");

    expect(next[0]).toBe(0);

    expectAnimated(next, 1);

    expectAnimated(await positions("prev"), -1);

    expectAnimated(await positions("api"), 1);

    await expectActive(page.locator("#overflow-demo"), 9);

    expectAnimated(await positions("key"), -1);

    await expectActive(page.locator("#overflow-demo"), 0);

    // switched off: one step
    await page.addStyleTag({ content: "[data-vanilla-tabs] { --vanilla-tabs-scroll-duration: 0ms; }" });

    expect((await positions("next")).length).toBe(2);
  });

  test("removing buttons hides the arrows (watch mode)", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 700 });

    await open(page);

    const root = page.locator("#overflow-demo");

    await expect(root).toHaveAttribute("data-overflow", "");

    await page.evaluate(() => {
      const element = document.querySelector("#overflow-demo")!;

      [":scope > [data-buttons] > *", ":scope > [data-tabs] > *"].forEach((selector) => {
        Array.from(element.querySelectorAll(selector))
          .slice(3)
          .forEach((el) => el.remove());
      });
    });

    await expect(parts(root).buttons).toHaveCount(3);

    await expect(root).not.toHaveAttribute("data-overflow", "");

    await expectActive(root, 0);
  });
});

test.describe("index.html - colors", () => {
  test("no instance has a color of its own after load", async ({ page }) => {
    await open(page);

    const found = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("[data-vanilla-tabs]")).map((el) => {
        const panel = getComputedStyle(el.querySelector(":scope > [data-tabs] > .active")!);

        const button = getComputedStyle(el.querySelector(":scope > [data-buttons] > .active")!);

        return [
          el.style.getPropertyValue("--vanilla-tabs-background-color"),
          el.style.getPropertyValue("--vanilla-tabs-lines-color"),
          el.hasAttribute("data-background-color") || el.hasAttribute("data-lines-color"),
          panel.backgroundColor,
          button.backgroundColor,
          panel.borderBottomColor,
          button.color,
        ].join("|");
      }),
    );

    expect(found.length).toBeGreaterThan(10);

    expect(Array.from(new Set(found))).toEqual([
      "||false|rgba(0, 0, 0, 0)|rgba(0, 0, 0, 0)|rgb(86, 86, 86)|rgb(86, 86, 86)",
    ]);
  });

  test("attributes set css variables, also when added, changed and removed later", async ({ page }) => {
    await open(page);

    const root = page.locator("#guard-demo");

    const panel = parts(root).panels.nth(0);

    const css = (property: string) => panel.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property);

    await root.evaluate((el) => {
      el.setAttribute("data-background-color", "white");

      el.setAttribute("data-lines-color", "navy");
    });

    await expect.poll(() => css("background-color")).toBe("rgb(255, 255, 255)");

    await expect.poll(() => css("border-bottom-color")).toBe("rgb(0, 0, 128)");

    await root.evaluate((el) => el.setAttribute("data-background-color", "rgb(1, 2, 3)"));

    await expect.poll(() => css("background-color")).toBe("rgb(1, 2, 3)");

    await root.evaluate((el) => {
      el.removeAttribute("data-background-color");

      el.removeAttribute("data-lines-color");
    });

    await expect.poll(() => css("background-color")).toBe("rgba(0, 0, 0, 0)");

    await expect.poll(() => css("border-bottom-color")).toBe("rgb(86, 86, 86)");
  });
});

test.describe("index.html - colors demo", () => {
  test("page, all tabs, these tabs, nested tabs: independent, the editor on the right always has the css", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 800 });

    await open(page);

    const section = page.locator("#colors");

    const tabs = page.locator("#color-demo");

    const nested = page.locator("#color-demo-nested-1");

    const other = page.locator("#events-demo");

    const editor = page.locator("#color-css");

    const css = () => editor.evaluate((el) => String((el as HTMLElement & { value?: string }).value ?? "").trim());

    const colors = (root: Locator) =>
      parts(root)
        .panels.nth(0)
        .evaluate((el) => {
          const style = getComputedStyle(el);

          return `${style.backgroundColor} ${style.borderBottomColor}`;
        });

    const body = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

    const none = "rgba(0, 0, 0, 0) rgb(86, 86, 86)";

    const pick = (name: string, value: string) => section.getByLabel(name, { exact: true }).fill(value);

    const press = (name: string) => section.getByRole("button", { name, exact: true }).click();

    // flexbox: the tabs take most of the space on the left, the editor is on the right
    const left = (await page.locator("#color-left").boundingBox())!;

    const right = (await section.locator(".live > aside").boundingBox())!;

    expect(left.x + left.width).toBeLessThanOrEqual(right.x);

    expect(left.width).toBeGreaterThan(right.width * 1.5);

    // nothing is set at the start, also the page has no background of its own
    await expect(parts(tabs).buttons).toHaveCount(10);

    expect(await body()).toBe("rgba(0, 0, 0, 0)");

    await expect.poll(css).toBe("");

    for (const root of [tabs, nested, other]) {
      expect(await colors(root)).toBe(none);
    }

    await press("set antiquewhite");

    await expect.poll(css).toBe("body {\n  background-color: antiquewhite;\n}");

    await expect.poll(body).toBe("rgb(250, 235, 215)");

    await pick("background of the page", "#0a141e");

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
          "#color-demo {\n  --vanilla-tabs-lines-color: #0000ff;\n}",
          "#color-demo-nested-1 {\n  --vanilla-tabs-background-color: #00ff00;\n  --vanilla-tabs-lines-color: #ffff00;\n}",
        ].join("\n\n"),
      );

    // ... and the css is what the page really uses
    await expect.poll(() => colors(other)).toBe("rgb(255, 0, 0) rgb(86, 86, 86)");

    expect(await colors(tabs)).toBe("rgb(255, 0, 0) rgb(0, 0, 255)");

    expect(await colors(nested)).toBe("rgb(0, 255, 0) rgb(255, 255, 0)");

    // reset one by one: the css shrinks the same way
    await press("unset nested tabs of tab 1 lines");

    await press("unset all tabs background");

    await expect
      .poll(css)
      .toBe(
        [
          "body {\n  background-color: #0a141e;\n}",
          "#color-demo {\n  --vanilla-tabs-lines-color: #0000ff;\n}",
          "#color-demo-nested-1 {\n  --vanilla-tabs-background-color: #00ff00;\n}",
        ].join("\n\n"),
      );

    await expect.poll(() => colors(other)).toBe(none);

    // nested tabs without own lines color follow the tabs they are in
    expect(await colors(nested)).toBe("rgb(0, 255, 0) rgb(0, 0, 255)");

    await press("reset background of the page");

    await press("unset these tabs lines");

    await expect.poll(css).toBe("#color-demo-nested-1 {\n  --vanilla-tabs-background-color: #00ff00;\n}");

    await expect.poll(body).toBe("rgba(0, 0, 0, 0)");

    // the slider: tabs made by it work, a removed tab takes its rule away
    await page.locator("#color-count").fill("25");

    await expect(parts(tabs).buttons).toHaveCount(25);

    await expect(tabs).toHaveAttribute("data-overflow", "");

    await parts(tabs).buttons.nth(1).click();

    await expectActive(tabs, 1);

    await expectActive(page.locator("#color-demo-nested-2"), 0);

    await page.locator("#color-count").fill("0");

    await expect(parts(tabs).buttons).toHaveCount(0);

    await expect.poll(css).toBe("");

    await page.locator("#color-count").fill("3");

    await expectActive(tabs, 0);

    for (const root of [tabs, nested, other]) {
      expect(await colors(root)).toBe(none);
    }
  });
});

test.describe("ways of loading", () => {
  test("classic script in <head> with ?vanilla-tabs-autoenable", async ({ page }) => {
    await open(page, "/e2e/fixtures/head.html");

    const root = page.locator("#tabs");

    await expectActive(root, 1);

    await parts(root).buttons.nth(2).click();

    await expectActive(root, 2);
  });

  test("classic script in <head> + <body class='vanilla-tabs-autoenable'>", async ({ page }) => {
    await open(page, "/e2e/fixtures/body-class.html");

    const root = page.locator("#tabs");

    await expectActive(root, 0);

    await parts(root).buttons.nth(1).click();

    await expectActive(root, 1);
  });

  test("ES module imported with ?vanilla-tabs-autoenable", async ({ page }) => {
    await open(page, "/e2e/fixtures/esm.html");

    const root = page.locator("#tabs");

    await expectActive(root, 1);

    expect(await page.evaluate(() => (window as unknown as { sameObject: boolean }).sameObject)).toBe(true);

    await parts(root).buttons.nth(0).click();

    await page.keyboard.press("End");

    await expectActive(root, 2);

    // on() was bound after autoenable, so it doesn't see the initial tab
    await expect(page.locator("#log")).toHaveText("1>0 0>2");
  });
});
