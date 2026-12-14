import { describe, test, expect, vi } from "vitest";
import { useState } from "preact/hooks";
import { act, render, screen, fireEvent } from "@testing-library/preact";
import { EvidenceMapGrid } from "@/components/visualise/EvidenceMapGrid";
import {
  buildAxisBands,
  buildConceptTree,
  CELL_SIZES,
  type AxisBands,
  type AxisCategory,
  type AxisConcept,
} from "@/services/evidenceMap";
import type { ConceptScheme } from "@/services/vocabulary/vocabularyService";

const rows: AxisCategory[] = [
  { key: "lvl:primary", label: "Primary" },
  { key: "lvl:secondary", label: "Secondary" },
];
const columns: AxisCategory[] = [
  { key: "thm:literacy", label: "Literacy" },
  { key: "thm:numeracy", label: "Numeracy" },
];

// Primary×Numeracy is intentionally absent — an empty intersection.
const COUNTS = new Map<string, number>([
  ["lvl:primary|thm:literacy", 12],
  ["lvl:secondary|thm:literacy", 4],
  ["lvl:secondary|thm:numeracy", 8],
]);
const getCount = (r: string, c: string) => COUNTS.get(`${r}|${c}`);

function renderGrid(
  view: "bubble" | "table",
  onCellClick?: (row: AxisCategory, column: AxisCategory) => void,
) {
  return render(
    <EvidenceMapGrid
      rows={rows}
      columns={columns}
      getCount={getCount}
      maxCount={12}
      view={view}
      countNoun="investigations"
      rowAxisLabel="Education level"
      columnAxisLabel="Education theme"
      onCellClick={onCellClick}
    />,
  );
}

describe("EvidenceMapGrid", () => {
  test("labels the axes, columns and rows from the supplied categories", () => {
    renderGrid("table");
    expect(screen.getByText("Education level")).toBeInTheDocument();
    expect(screen.getByText("Education theme")).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Literacy" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("rowheader", { name: "Primary" }),
    ).toBeInTheDocument();
  });

  test("table view shows counts as text; empty intersections are blank and marked", () => {
    const { container } = renderGrid("table");
    expect(screen.getByText("12")).toBeInTheDocument();
    // Empty intersection: no number rendered, is-empty set, exactly one.
    const empties = container.querySelectorAll<HTMLElement>(
      ".evidence-map__cell.is-empty",
    );
    expect(empties.length).toBe(1);
    expect(empties[0].querySelector(".evidence-map__count")?.textContent).toBe(
      "",
    );
  });

  function firstCellTooltip(container: Element): string | null | undefined {
    return container
      .querySelector(".evidence-map__cell:not(.is-empty) [data-tooltip]")
      ?.getAttribute("data-tooltip");
  }

  test("without a click handler: table cells carry no tooltip, bubble cells show just the count", () => {
    const table = renderGrid("table");
    expect(table.container.querySelectorAll("[data-tooltip]").length).toBe(0);

    const bubble = renderGrid("bubble");
    expect(firstCellTooltip(bubble.container)).toBe("12 investigations");
  });

  test("with a handler: the bubble tooltip leads with the count then the action; the table tooltip is the action only", () => {
    const bubble = renderGrid("bubble", vi.fn());
    expect(firstCellTooltip(bubble.container)).toBe(
      "12 investigations\nClick to view matching investigations",
    );

    const table = renderGrid("table", vi.fn());
    expect(firstCellTooltip(table.container)).toBe(
      "Click to view matching investigations",
    );
    // Empty cells stay inert in both views — no action tooltip.
    expect(
      table.container.querySelector(".evidence-map__cell.is-empty [data-tooltip]"),
    ).toBeNull();
  });

  test("bubble view draws a sized bubble per filled cell, a dashed marker for empties, plus a legend", () => {
    const { container } = renderGrid("bubble");
    const filled = container.querySelectorAll(
      ".evidence-map__table .evidence-map__cell .evidence-map__bubble:not(.evidence-map__bubble--empty)",
    );
    const empties = container.querySelectorAll(
      ".evidence-map__table .evidence-map__cell .evidence-map__bubble--empty",
    );
    expect(filled.length).toBe(3); // 4 cells, 1 empty
    expect(empties.length).toBe(1);
    expect(container.querySelector(".evidence-map__legend")).not.toBeNull();
  });

  function firstBubble(container: Element): HTMLElement {
    return container.querySelector<HTMLElement>(
      ".evidence-map__table .evidence-map__bubble",
    )!;
  }

  test("the cell size steps the grid geometry and the bubble scale together", () => {
    const steps = ["small", "medium", "large", "xlarge"] as const;
    const diameters = steps.map(
      (cellSize) => {
        const { container } = render(
          <EvidenceMapGrid
            rows={rows}
            columns={columns}
            getCount={getCount}
            maxCount={12}
            view="bubble"
            cellSize={cellSize}
            countNoun="investigations"
            rowAxisLabel="Education level"
            columnAxisLabel="Education theme"
          />,
        );
        const map = container.querySelector<HTMLElement>(".evidence-map")!;
        return {
          height: map.style.getPropertyValue("--evidence-map-cell-height"),
          width: map.style.getPropertyValue("--evidence-map-col-min-width"),
          bubble: firstBubble(container).style.getPropertyValue(
            "--bubble-diameter",
          ),
        };
      },
    );

    // The step's geometry reaches the grid; CELL_SIZES owns the numbers.
    expect(diameters.map((step) => step.height)).toEqual(
      steps.map((step) => `${CELL_SIZES[step].cellHeight}px`),
    );
    expect(diameters.map((step) => step.width)).toEqual(
      steps.map((step) => `${CELL_SIZES[step].minColumnWidth}px`),
    );
    const bubbles = diameters.map((step) => parseFloat(step.bubble));
    expect(bubbles).toEqual([...bubbles].sort((a, b) => a - b));
  });

  test("every filled bubble carries its count, at every step", () => {
    // A realistic spread — three powers of ten, one to four label characters.
    const spread = new Map([
      ["lvl:primary|thm:literacy", 7],
      ["lvl:primary|thm:numeracy", 93],
      ["lvl:secondary|thm:literacy", 458],
      ["lvl:secondary|thm:numeracy", 1474],
    ]);

    for (const cellSize of ["small", "medium", "large", "xlarge"] as const) {
      const { container } = render(
        <EvidenceMapGrid
          rows={rows}
          columns={columns}
          getCount={(row, column) => spread.get(`${row}|${column}`)}
          maxCount={1474}
          view="bubble"
          cellSize={cellSize}
          countNoun="investigations"
          rowAxisLabel="Education level"
          columnAxisLabel="Education theme"
        />,
      );
      const labels = [
        ...container.querySelectorAll(
          ".evidence-map__table .evidence-map__bubble-count",
        ),
      ].map((label) => label.textContent);
      expect(labels).toEqual(["7", "93", "458", "1.5K"]);
    }
  });

  test("shows the total in the corner when supplied", () => {
    render(
      <EvidenceMapGrid
        rows={rows}
        columns={columns}
        getCount={getCount}
        maxCount={12}
        view="table"
        countNoun="investigations"
        rowAxisLabel="Education level"
        columnAxisLabel="Education theme"
        total="247"
      />,
    );
    expect(screen.getByText("247")).toBeInTheDocument();
  });

  test("cells are non-interactive without a click handler", () => {
    renderGrid("table");
    expect(
      screen.queryByRole("button", { name: /Literacy/ }),
    ).not.toBeInTheDocument();
  });

  test("with a handler, filled cells invoke onCellClick and empty cells stay inert", () => {
    const onCellClick = vi.fn();
    const { container } = renderGrid("table", onCellClick);

    const button = screen.getByText("8").closest("button");
    expect(button).not.toBeNull();
    fireEvent.click(button!);
    expect(onCellClick).toHaveBeenCalledWith(
      { key: "lvl:secondary", label: "Secondary" },
      { key: "thm:numeracy", label: "Numeracy" },
    );

    // The empty intersection stays inert.
    const empty = container.querySelector(".evidence-map__cell.is-empty");
    expect(empty?.querySelector("button")).toBeNull();
  });

  test("headers are plain text without header click handlers", () => {
    renderGrid("table");
    expect(
      screen.queryByRole("button", { name: /view matching/ }),
    ).not.toBeInTheDocument();
  });

  test("with header handlers, clicking a column or row header deep-links by that axis", () => {
    const onRowClick = vi.fn();
    const onColumnClick = vi.fn();
    render(
      <EvidenceMapGrid
        rows={rows}
        columns={columns}
        getCount={getCount}
        maxCount={12}
        view="table"
        countNoun="investigations"
        rowAxisLabel="Education level"
        columnAxisLabel="Education theme"
        onRowClick={onRowClick}
        onColumnClick={onColumnClick}
      />,
    );

    const columnButton = screen.getByRole("button", {
      name: "Literacy: view matching investigations.",
    });
    fireEvent.click(columnButton);
    expect(onColumnClick).toHaveBeenCalledWith({
      key: "thm:literacy",
      label: "Literacy",
    });

    // Hovering shows the action tooltip for sighted users; leaving hides it.
    // The tooltip's hover handlers live on the .tooltip wrapper around the button.
    const columnTip = columnButton.closest(".tooltip")!;
    fireEvent.mouseEnter(columnTip);
    expect(
      screen.getByText("Click to view matching investigations"),
    ).toBeInTheDocument();
    fireEvent.mouseLeave(columnTip);
    expect(
      screen.queryByText("Click to view matching investigations"),
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Secondary: view matching investigations.",
      }),
    );
    expect(onRowClick).toHaveBeenCalledWith({
      key: "lvl:secondary",
      label: "Secondary",
    });
  });

  const definedColumns: AxisCategory[] = [
    { key: "thm:literacy", label: "Literacy", definition: "Reading and writing" },
    { key: "thm:numeracy", label: "Numeracy" },
  ];

  function headerTooltipFor(container: Element, label: string): string | null {
    const labelSpan = Array.from(
      container.querySelectorAll(".evidence-map__col-head-label"),
    ).find((el) => el.textContent === label);
    return labelSpan?.closest(".tooltip")?.getAttribute("data-tooltip") ?? null;
  }

  test("a clickable header leads its tooltip with the concept definition, then the action", () => {
    const { container } = render(
      <EvidenceMapGrid
        rows={rows}
        columns={definedColumns}
        getCount={getCount}
        maxCount={12}
        view="table"
        countNoun="investigations"
        rowAxisLabel="Education level"
        columnAxisLabel="Education theme"
        onColumnClick={vi.fn()}
      />,
    );
    expect(headerTooltipFor(container, "Literacy")).toBe(
      "Reading and writing\n\nClick to view matching investigations",
    );
    // No definition ⇒ just the action line.
    expect(headerTooltipFor(container, "Numeracy")).toBe(
      "Click to view matching investigations",
    );
  });

  test("a non-clickable header still shows the definition alone", () => {
    const { container } = render(
      <EvidenceMapGrid
        rows={rows}
        columns={definedColumns}
        getCount={getCount}
        maxCount={12}
        view="table"
        countNoun="investigations"
        rowAxisLabel="Education level"
        columnAxisLabel="Education theme"
      />,
    );
    expect(headerTooltipFor(container, "Literacy")).toBe("Reading and writing");
    expect(headerTooltipFor(container, "Numeracy")).toBeNull();
  });
});

describe("EvidenceMapGrid nested axis bands", () => {
  const rowScheme: ConceptScheme = {
    uri: "scheme:rows",
    label: "Rows Scheme",
    topConcepts: [
      {
        uri: "row:responses",
        label: "Interventions / responses / solutions",
        narrower: [
          { uri: "row:policy", label: "Policy" },
          { uri: "row:technology", label: "Technology / infrastructure" },
        ],
      },
      { uri: "row:other", label: "Other response" },
    ],
  };
  const columnScheme: ConceptScheme = {
    uri: "scheme:columns",
    label: "Columns Scheme",
    topConcepts: [
      {
        uri: "column:health",
        label: "Communicable, maternal, neonatal, and nutritional diseases",
        narrower: [
          {
            uri: "column:mortality",
            label: "Mortality",
            definition: "Deaths in the population",
          },
          { uri: "column:morbidity", label: "Morbidity" },
        ],
      },
      { uri: "column:wellbeing", label: "Wellbeing" },
    ],
  };
  const rowTree = buildConceptTree(rowScheme);
  const columnTree = buildConceptTree(columnScheme);
  const nestedCount = () => 1;

  function nestedGrid({
    rowBands = buildAxisBands(rowTree, new Set(["row:responses"])),
    columnBands = buildAxisBands(columnTree, new Set(["column:health"])),
    view = "table",
    onToggleRow,
    onToggleColumn,
    onRowClick,
    onColumnClick,
  }: {
    rowBands?: AxisBands;
    columnBands?: AxisBands;
    view?: "bubble" | "table";
    onToggleRow?: (key: string) => void;
    onToggleColumn?: (key: string) => void;
    onRowClick?: (row: AxisCategory) => void;
    onColumnClick?: (column: AxisCategory) => void;
  } = {}) {
    return (
      <EvidenceMapGrid
        rows={rowBands.leaves}
        columns={columnBands.leaves}
        rowBands={rowBands}
        columnBands={columnBands}
        getCount={nestedCount}
        maxCount={1}
        view={view}
        countNoun="investigations"
        rowAxisLabel="Rows"
        columnAxisLabel="Columns"
        onToggleRow={onToggleRow}
        onToggleColumn={onToggleColumn}
        onRowClick={onRowClick}
        onColumnClick={onColumnClick}
      />
    );
  }

  test("column bands use colSpan, tier span, and column-group semantics", () => {
    const { container } = render(nestedGrid());
    expect(container.querySelectorAll("thead tr")).toHaveLength(2);

    const band = screen
      .getByText(
        "Communicable, maternal, neonatal, and nutritional diseases",
      )
      .closest("th")!;
    expect(band).toHaveAttribute("scope", "colgroup");
    expect(band).toHaveAttribute("colspan", "2");
    expect(band).not.toHaveAttribute("rowspan");

    const terminal = screen.getByText("Wellbeing").closest("th")!;
    expect(terminal).toHaveAttribute("scope", "col");
    expect(terminal).toHaveAttribute("rowspan", "2");
    expect(container.querySelector(".evidence-map__corner")).toHaveAttribute(
      "rowspan",
      "2",
    );
    expect(container.querySelector(".evidence-map__corner")).not.toHaveAttribute(
      "scope",
    );
  });

  test("row bands use rowSpan, tier span, and row-group semantics", () => {
    const { container } = render(nestedGrid());
    const band = screen
      .getByText("Interventions / responses / solutions")
      .closest("th")!;
    expect(band).toHaveAttribute("scope", "rowgroup");
    expect(band).toHaveAttribute("rowspan", "2");
    expect(band).not.toHaveAttribute("colspan");

    const terminal = screen.getByText("Other response").closest("th")!;
    expect(terminal).toHaveAttribute("scope", "row");
    expect(terminal).toHaveAttribute("colspan", "2");
    expect(container.querySelector(".evidence-map__corner")).toHaveAttribute(
      "colspan",
      "2",
    );
  });

  test("a collapsed branch has independent expand and Search actions", () => {
    const onToggleColumn = vi.fn();
    const onColumnClick = vi.fn();
    const columnBands = buildAxisBands(columnTree, new Set());
    render(
      nestedGrid({ columnBands, onToggleColumn, onColumnClick }),
    );

    const expand = screen.getByRole("button", {
      name: "Expand Communicable, maternal, neonatal, and nutritional diseases",
    });
    expect(expand).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(expand);
    expect(onToggleColumn).toHaveBeenCalledWith("column:health");
    expect(onColumnClick).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", {
        name: /Communicable.*view matching investigations/,
      }),
    );
    expect(onColumnClick).toHaveBeenCalledWith({
      key: "column:health",
      label: "Communicable, maternal, neonatal, and nutritional diseases",
    });
  });

  test("an expanded band only collapses while its visible children open Search", () => {
    const onToggleRow = vi.fn();
    const onToggleColumn = vi.fn();
    const onRowClick = vi.fn();
    const onColumnClick = vi.fn();
    render(
      nestedGrid({
        onToggleRow,
        onToggleColumn,
        onRowClick,
        onColumnClick,
      }),
    );

    const columnCollapse = screen.getByRole("button", {
      name: "Collapse Communicable, maternal, neonatal, and nutritional diseases",
    });
    expect(columnCollapse).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(columnCollapse);
    expect(onToggleColumn).toHaveBeenCalledWith("column:health");
    expect(
      screen.queryByRole("button", {
        name: /Communicable.*view matching investigations/,
      }),
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Mortality: view matching investigations.",
      }),
    );
    expect(onColumnClick).toHaveBeenCalledWith({
      key: "column:mortality",
      label: "Mortality",
      definition: "Deaths in the population",
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Policy: view matching investigations.",
      }),
    );
    expect(onRowClick).toHaveBeenCalledWith({
      key: "row:policy",
      label: "Policy",
    });
    expect(onToggleRow).not.toHaveBeenCalled();
  });

  // EvidenceMapGrid holds no expansion state itself, so a real expand/collapse
  // round trip needs a wrapper that feeds the toggle back into new bands.
  function ExpandableGrid({
    axis,
    tree,
    initialExpanded = [],
  }: {
    axis: "row" | "column";
    tree: readonly AxisConcept[];
    initialExpanded?: string[];
  }) {
    const [expandedKeys, setExpandedKeys] = useState<Set<string>>(
      () => new Set(initialExpanded),
    );
    const bands = buildAxisBands(tree, expandedKeys);
    const toggle = (key: string) =>
      setExpandedKeys((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
    const flatOther: AxisCategory[] = [{ key: "other:1", label: "Other axis" }];
    return (
      <EvidenceMapGrid
        rows={axis === "row" ? bands.leaves : flatOther}
        columns={axis === "column" ? bands.leaves : flatOther}
        rowBands={axis === "row" ? bands : undefined}
        columnBands={axis === "column" ? bands : undefined}
        getCount={() => 1}
        maxCount={1}
        view="table"
        countNoun="investigations"
        rowAxisLabel="Rows"
        columnAxisLabel="Columns"
        onToggleRow={axis === "row" ? toggle : undefined}
        onToggleColumn={axis === "column" ? toggle : undefined}
        onRowClick={vi.fn()}
        onColumnClick={vi.fn()}
        onCellClick={vi.fn()}
      />
    );
  }

  const deepRowScheme: ConceptScheme = {
    uri: "scheme:deep-rows",
    label: "Deep Rows Scheme",
    topConcepts: [
      {
        uri: "row:top",
        label: "Top",
        narrower: [
          {
            uri: "row:branch",
            label: "Branch",
            narrower: [{ uri: "row:leaf", label: "Leaf" }],
          },
          { uri: "row:sibling", label: "Sibling" },
        ],
      },
      { uri: "row:last", label: "Last" },
    ],
  };
  const deepRowTree = buildConceptTree(deepRowScheme);
  const searchLink = (label: string) =>
    screen.getByRole("button", {
      name: `${label}: view matching investigations.`,
    });

  test("expanding a column band keeps focus on its toggle", () => {
    render(<ExpandableGrid axis="column" tree={columnTree} />);
    const expand = screen.getByRole("button", {
      name: "Expand Communicable, maternal, neonatal, and nutritional diseases",
    });
    expand.focus();
    fireEvent.click(expand);
    expect(document.activeElement).toBe(
      screen.getByRole("button", {
        name: "Collapse Communicable, maternal, neonatal, and nutritional diseases",
      }),
    );
  });

  test("expanding a row band keeps focus on its toggle although its table row is replaced", () => {
    render(<ExpandableGrid axis="row" tree={deepRowTree} />);
    const expand = screen.getByRole("button", { name: "Expand Top" });
    expand.focus();
    fireEvent.click(expand);
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Collapse Top" }),
    );
  });

  test("arrows along the column axis visit a parent's children before its siblings", () => {
    render(
      <ExpandableGrid
        axis="column"
        tree={columnTree}
        initialExpanded={["column:health"]}
      />,
    );
    const collapseHealth = screen.getByRole("button", {
      name: "Collapse Communicable, maternal, neonatal, and nutritional diseases",
    });
    collapseHealth.focus();

    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(searchLink("Mortality"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(searchLink("Morbidity"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(searchLink("Wellbeing"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(searchLink("Morbidity"));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(collapseHealth);
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(searchLink("Wellbeing"));
  });

  test("arrows across the column axis move between a parent and its first child", () => {
    render(
      <ExpandableGrid
        axis="column"
        tree={columnTree}
        initialExpanded={["column:health"]}
      />,
    );
    const collapseHealth = screen.getByRole("button", {
      name: "Collapse Communicable, maternal, neonatal, and nutritional diseases",
    });
    collapseHealth.focus();
    fireEvent.keyDown(collapseHealth, { key: "ArrowDown" });
    expect(document.activeElement).toBe(searchLink("Mortality"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(collapseHealth);
  });

  test("arrows on the row axis follow the nested order and reach expand toggles without passing Search links", () => {
    render(
      <ExpandableGrid
        axis="row"
        tree={deepRowTree}
        initialExpanded={["row:top", "row:branch"]}
      />,
    );
    const collapseTop = screen.getByRole("button", { name: "Collapse Top" });
    const collapseBranch = screen.getByRole("button", {
      name: "Collapse Branch",
    });
    collapseTop.focus();

    fireEvent.keyDown(collapseTop, { key: "ArrowDown" });
    expect(document.activeElement).toBe(collapseBranch);
    fireEvent.keyDown(collapseBranch, { key: "ArrowDown" });
    expect(document.activeElement).toBe(searchLink("Leaf"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(searchLink("Sibling"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(searchLink("Last"));

    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(collapseTop);
    fireEvent.keyDown(collapseTop, { key: "End" });
    expect(document.activeElement).toBe(searchLink("Last"));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    fireEvent.keyDown(collapseTop, { key: "ArrowRight" });
    expect(document.activeElement).toBe(collapseBranch);
    fireEvent.keyDown(collapseBranch, { key: "ArrowRight" });
    expect(document.activeElement).toBe(searchLink("Leaf"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(collapseBranch);
  });

  test("a collapsed parent's Search link is reached with Tab from its toggle, not with the arrows", () => {
    render(<ExpandableGrid axis="column" tree={columnTree} />);
    const expand = screen.getByRole("button", {
      name: "Expand Communicable, maternal, neonatal, and nutritional diseases",
    });
    const healthSearch = screen.getByRole("button", {
      name: /Communicable.*view matching investigations/,
    });
    expand.focus();
    fireEvent.keyDown(expand, { key: "ArrowRight" });
    expect(document.activeElement).toBe(searchLink("Wellbeing"));

    // Only the active heading's controls are in the Tab order.
    expect(expand).toHaveAttribute("tabindex", "-1");
    expect(healthSearch).toHaveAttribute("tabindex", "-1");
    expect(searchLink("Wellbeing")).toHaveAttribute("tabindex", "0");

    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(expand).toHaveAttribute("tabindex", "0");
    expect(healthSearch).toHaveAttribute("tabindex", "0");
    expect(searchLink("Wellbeing")).toHaveAttribute("tabindex", "-1");
  });

  test("leaving the map moves each axis's Tab stop back to its first heading", () => {
    render(
      <>
        <ExpandableGrid
          axis="row"
          tree={deepRowTree}
          initialExpanded={["row:top", "row:branch"]}
        />
        <button type="button">Outside</button>
      </>,
    );
    const collapseTop = screen.getByRole("button", { name: "Collapse Top" });
    collapseTop.focus();
    fireEvent.keyDown(collapseTop, { key: "End" });
    const last = searchLink("Last");
    expect(last).toHaveAttribute("tabindex", "0");

    // Moving into a cell keeps the row's place, so Shift+Tab returns to it.
    const lastCell = screen.getByRole("button", {
      name: /^Last, Other axis/,
    });
    act(() => lastCell.focus());
    expect(last).toHaveAttribute("tabindex", "0");

    act(() => screen.getByRole("button", { name: "Outside" }).focus());
    expect(last).toHaveAttribute("tabindex", "-1");
    expect(collapseTop).toHaveAttribute("tabindex", "0");
  });

  test("each axis starts with its first heading as the Tab stop", () => {
    render(
      nestedGrid({
        onToggleRow: vi.fn(),
        onToggleColumn: vi.fn(),
        onRowClick: vi.fn(),
        onColumnClick: vi.fn(),
      }),
    );
    const tabbable = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".evidence-map__tiered-head-content button",
      ),
    ).filter((el) => el.tabIndex === 0);
    expect(tabbable.map((el) => el.getAttribute("aria-label"))).toEqual([
      "Collapse Communicable, maternal, neonatal, and nutritional diseases",
      "Collapse Interventions / responses / solutions",
    ]);
  });

  test("arrow keys at the end of an axis stay put and don't scroll the map", () => {
    render(<ExpandableGrid axis="column" tree={columnTree} />);
    const wellbeing = searchLink("Wellbeing");
    wellbeing.focus();
    expect(fireEvent.keyDown(wellbeing, { key: "ArrowRight" })).toBe(false);
    expect(document.activeElement).toBe(wellbeing);
  });

  test("arrow keys held with a modifier are left to the browser", () => {
    render(<ExpandableGrid axis="column" tree={columnTree} />);
    const expand = screen.getByRole("button", {
      name: "Expand Communicable, maternal, neonatal, and nutritional diseases",
    });
    expand.focus();
    for (const modifier of ["metaKey", "ctrlKey", "altKey"]) {
      expect(
        fireEvent.keyDown(expand, { key: "ArrowRight", [modifier]: true }),
      ).toBe(true);
      expect(document.activeElement).toBe(expand);
    }
  });

  test("heading controls describe their level and parent", () => {
    render(
      <ExpandableGrid
        axis="row"
        tree={deepRowTree}
        initialExpanded={["row:top", "row:branch"]}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Collapse Top" }),
    ).toHaveAccessibleDescription("Level 1");
    expect(
      screen.getByRole("button", { name: "Collapse Branch" }),
    ).toHaveAccessibleDescription("Level 2, in Top");
    expect(searchLink("Leaf")).toHaveAccessibleDescription("Level 3, in Branch");
  });

  test("a nested map's table explains the arrow keys; a flat one doesn't", () => {
    const { container, unmount } = render(nestedGrid());
    expect(container.querySelector("table")).toHaveAccessibleDescription(
      /arrow keys/,
    );
    unmount();
    const flat = renderGrid("table");
    expect(flat.container.querySelector("table")).not.toHaveAttribute(
      "aria-describedby",
    );
  });

  test("collapsing a band leaves focus on the toggle that was clicked", () => {
    render(<ExpandableGrid axis="column" tree={columnTree} />);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Expand Communicable, maternal, neonatal, and nutritional diseases",
      }),
    );
    const collapse = screen.getByRole("button", {
      name: "Collapse Communicable, maternal, neonatal, and nutritional diseases",
    });
    collapse.focus();
    fireEvent.click(collapse);
    expect(document.activeElement).toBe(
      screen.getByRole("button", {
        name: "Expand Communicable, maternal, neonatal, and nutritional diseases",
      }),
    );
  });

  test("column-band and row-rail labels retain their full text in tooltips", () => {
    const { container } = render(nestedGrid());
    const columnLabel = Array.from(
      container.querySelectorAll(".evidence-map__col-head-label"),
    ).find((element) => element.textContent?.startsWith("Communicable"))!;
    expect(columnLabel.closest(".tooltip")).toHaveAttribute(
      "data-tooltip",
      "Communicable, maternal, neonatal, and nutritional diseases",
    );
    const rowLabel = Array.from(
      container.querySelectorAll(".evidence-map__row-head-label"),
    ).find((element) => element.textContent?.startsWith("Interventions"))!;
    expect(rowLabel.closest(".tooltip")).toHaveAttribute(
      "data-tooltip",
      "Interventions / responses / solutions",
    );
  });

  test("Bubble and Table change cells without changing nested headers or callbacks", () => {
    const onToggleColumn = vi.fn();
    const onColumnClick = vi.fn();
    const { container, rerender } = render(
      nestedGrid({ view: "bubble", onToggleColumn, onColumnClick }),
    );
    const signature = () =>
      Array.from(
        container.querySelectorAll<HTMLElement>(
          ".evidence-map__col-head--tiered, .evidence-map__row-head--tiered",
        ),
      ).map((header) => ({
        text: header.textContent,
        scope: header.getAttribute("scope"),
        rowSpan: header.getAttribute("rowspan"),
        colSpan: header.getAttribute("colspan"),
      }));
    const bubbleSignature = signature();
    expect(container.querySelector(".evidence-map__bubble")).not.toBeNull();

    rerender(nestedGrid({ view: "table", onToggleColumn, onColumnClick }));
    expect(signature()).toEqual(bubbleSignature);
    expect(container.querySelector(".evidence-map__count")).not.toBeNull();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Collapse Communicable, maternal, neonatal, and nutritional diseases",
      }),
    );
    expect(onToggleColumn).toHaveBeenCalledWith("column:health");
  });

  test("omitting nested layouts preserves the flat header structure", () => {
    const { container } = renderGrid("table");
    expect(container.querySelectorAll("thead tr")).toHaveLength(1);
    expect(
      container.querySelector(".evidence-map__col-head--tiered"),
    ).toBeNull();
    expect(
      container.querySelector(".evidence-map__row-head--tiered"),
    ).toBeNull();
    expect(container.querySelector(".evidence-map__expand-toggle")).toBeNull();
    expect(container.querySelector(".evidence-map__corner")).not.toHaveAttribute(
      "scope",
    );
  });

  test("one hierarchical axis aligns with one flat country-like axis", () => {
    const flatCountries: AxisCategory[] = [
      { key: "AU", label: "Australia" },
      { key: "NZ", label: "New Zealand" },
    ];
    const columnBands = buildAxisBands(
      columnTree,
      new Set(["column:health"]),
    );
    const rowBands = buildAxisBands(rowTree, new Set(["row:responses"]));
    const common = {
      getCount: nestedCount,
      maxCount: 1,
      view: "table" as const,
      countNoun: "investigations",
    };
    const { container, rerender } = render(
      <EvidenceMapGrid
        {...common}
        rows={flatCountries}
        columns={columnBands.leaves}
        columnBands={columnBands}
        rowAxisLabel="Countries"
        columnAxisLabel="Outcomes"
      />,
    );

    expect(container.querySelectorAll("thead tr")).toHaveLength(2);
    expect(container.querySelectorAll(".evidence-map__row-head--tiered"))
      .toHaveLength(0);
    expect(container.querySelector(".evidence-map__corner")).toHaveAttribute(
      "rowspan",
      "2",
    );
    expect(screen.getByText("Australia").closest("th")).toHaveAttribute(
      "scope",
      "row",
    );

    rerender(
      <EvidenceMapGrid
        {...common}
        rows={rowBands.leaves}
        columns={flatCountries}
        rowBands={rowBands}
        rowAxisLabel="Responses"
        columnAxisLabel="Countries"
      />,
    );

    expect(container.querySelectorAll("thead tr")).toHaveLength(1);
    expect(container.querySelectorAll(".evidence-map__col-head--tiered"))
      .toHaveLength(0);
    expect(container.querySelector(".evidence-map__corner")).toHaveAttribute(
      "colspan",
      "2",
    );
    expect(screen.getByText("Australia").closest("th")).toHaveAttribute(
      "scope",
      "col",
    );
  });
});
