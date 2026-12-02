import { useState } from "react";
import { Tabs, Tab } from "../../../skills/vanilla-tabs/Tabs.tsx";

const max = 100;

type Colors = { background?: string; lines?: string };

/**
 * Two color inputs with "unset" buttons. A value which is not set is not written to the css at all
 */
function ColorControls(props: { label: string; value: Colors; onChange: (value: Colors) => void }) {
  const { label, value, onChange } = props;

  const defaults: Required<Colors> = { background: "#ffffff", lines: "#565656" };

  return (
    <p>
      {label}:{" "}
      {(["background", "lines"] as const).map((name) => (
        <span key={name}>
          <label>
            {name}{" "}
            <input
              type="color"
              aria-label={`${label} ${name}`}
              value={value[name] ?? defaults[name]}
              onChange={(e) => onChange({ ...value, [name]: e.target.value })}
            />
          </label>{" "}
          <button onClick={() => onChange({ ...value, [name]: undefined })}>
            unset {label} {name}
          </button>{" "}
        </span>
      ))}
    </p>
  );
}

function rule(selector: string, declarations: [string, string | undefined][]): string {
  const lines = declarations.filter(([, value]) => value).map(([property, value]) => `  ${property}: ${value};`);

  return lines.length ? `${selector} {\n${lines.join("\n")}\n}` : "";
}

function variables(selector: string, colors: Colors = {}): string {
  return rule(selector, [
    ["--vanilla-tabs-background-color", colors.background],
    ["--vanilla-tabs-lines-color", colors.lines],
  ]);
}

/**
 * Tabs from a list (give every <Tab> a stable key), added and removed at runtime: the slider under the tabs
 * decides how many there are. When buttons don't fit, prev/next arrows show up. Tabs nested in a tab.
 *
 * Colors: nothing is set at the start - tabs have no color of their own and show what is behind them.
 * The controls build a stylesheet (the page shows it next to this example) which is rendered in <style> below:
 * background of the page, variables for all tabs, for these tabs (#dynamic) and for tabs nested in the open tab.
 * (single instance can also get its colors from props: <Tabs backgroundColor="white" linesColor="navy">)
 */
export default function Dynamic() {
  const [ids, setIds] = useState(() => Array.from({ length: 10 }, (_, i) => i + 1));

  const [next, setNext] = useState(11);

  const [index, setIndex] = useState(0);

  const [page, setPage] = useState<string>();

  const [all, setAll] = useState<Colors>({});

  const [main, setMain] = useState<Colors>({});

  const [nested, setNested] = useState<Record<number, Colors>>({});

  const css = [
    rule("body", [["background-color", page]]),
    variables("[data-vanilla-tabs]", all),
    variables("#dynamic", main),
    ...ids.map((id) => variables(`#dynamic-nested-${id}`, nested[id])),
  ]
    .filter(Boolean)
    .join("\n\n");

  /**
   * Less: tabs are removed from the end. More: new ones (with new ids) are added at the end
   */
  function resize(count: number) {
    if (count < ids.length) {
      setIds(ids.slice(0, count));

      setIndex(Math.max(0, Math.min(index, count - 1)));

      return;
    }

    const extra = count - ids.length;

    setIds([...ids, ...Array.from({ length: extra }, (_, i) => next + i)]);

    setNext(next + extra);
  }

  function add() {
    setIds([...ids, next]);

    setIndex(ids.length);

    setNext(next + 1);
  }

  function remove(id: number) {
    setIds(ids.filter((i) => i !== id));

    setIndex(Math.max(0, Math.min(index, ids.length - 2)));
  }

  return (
    <>
      <style data-live-css>{css}</style>
      <p>
        <label>
          background of the page{" "}
          <input
            type="color"
            value={page === "antiquewhite" ? "#faebd7" : (page ?? "#ffffff")}
            onChange={(e) => setPage(e.target.value)}
          />
        </label>{" "}
        <button onClick={() => setPage(undefined)}>reset background of the page</button>{" "}
        <button onClick={() => setPage("antiquewhite")}>set antiquewhite</button>
      </p>
      <ColorControls label="all tabs" value={all} onChange={setAll} />
      <ColorControls label="these tabs" value={main} onChange={setMain} />
      <p>
        <button onClick={add} disabled={ids.length >= max}>
          add tab
        </button>
      </p>
      <Tabs id="dynamic" index={index} onChange={setIndex}>
        {ids.map((id) => (
          <Tab key={id} label={`tab number ${id}`}>
            <p>
              content {id} <button onClick={() => remove(id)}>remove this tab</button>
            </p>
            <ColorControls
              label={`nested tabs of tab ${id}`}
              value={nested[id] ?? {}}
              onChange={(value) => setNested({ ...nested, [id]: value })}
            />
            <Tabs id={`dynamic-nested-${id}`}>
              <Tab label="nested">nested tabs of tab {id} keep their own state</Tab>
              <Tab label="second">second</Tab>
            </Tabs>
          </Tab>
        ))}
      </Tabs>
      <p>
        <label>
          number of tabs{" "}
          <input
            type="range"
            min={0}
            max={max}
            value={ids.length}
            onChange={(e) => resize(Number(e.target.value))}
            style={{ width: "60%", verticalAlign: "middle" }}
          />
        </label>{" "}
        <output>{ids.length}</output>
      </p>
    </>
  );
}
